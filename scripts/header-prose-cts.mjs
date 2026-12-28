#!/usr/bin/env node
import { snapshotObservation } from './snapshot-observations.mjs';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { applyMutationPlan, createHeaderProseConsumer, evaluateQuery,
  parseInstruction, planInstruction, planMutation } from '../src/index.js';

function candidate(name) {
  const root = process.env.AEON_ROOT;
  return import(root ? pathToFileURL(resolve(root, 'implementations/typescript/packages', name, 'dist/index.js'))
    : '@altopelago/aeon-' + name);
}
const [core, aes] = await Promise.all([candidate('core'), candidate('aes')]);
const reader = createHeaderProseConsumer(core, aes);

function response(result, code, warnings = []) {
  return { ok: !code, result, errors: code ? [{ code }] : [], warnings };
}

function query(f, operation) {
  const original = JSON.stringify(f);
  const unchanged = () => original === JSON.stringify(f);
  const key = operation === 'select' ? 'selected' : 'values';
  let namespace;
  try {
    namespace = f.stream ? reader.fromStream(f.stream) : reader.fromSource(f.source);
  } catch (error) {
    if (!error.code) throw error;
    return response({ [key]: [], unchanged: unchanged() }, error.code);
  }
  const before = JSON.stringify(namespace.root);
  const evaluated = evaluateQuery(f.query, namespace);
  if (!evaluated.ok) return response(null, evaluated.errors[0].code);
  function project(binding) {
    return [namespace.record(binding), ...namespace.children(binding).flatMap(project)];
  }
  const values = operation === 'select'
    ? evaluated.results.flatMap(row => row.value.bindings.flatMap(project))
    : evaluated.results.map(({ value: { value } }) => ({ category: typeof value, value }));
  return response({ [key]: values, unchanged: unchanged() && before === JSON.stringify(namespace.root) });
}

function serialize({ parent, target, ...rest }) {
  if (parent) rest.parent = parent.canonicalAddress;
  if (target) rest.target = target.canonicalAddress;
  return rest;
}

function mutate(f) {
  const namespace = reader.fromSource(f.target);
  const before = JSON.stringify(namespace.root);
  const submitted = { ...f.operation };
  if (Object.hasOwn(f, 'construct_from')) submitted.value = aes.constructProse(f.construct_from).value;
  const result = planMutation(submitted, namespace);
  if (!result.ok) return response(null, result.errors[0].code);
  const [operation] = result.plan.operations;
  const planned = serialize(operation);
  let writes = 0;
  namespace.mutate = {
    replace(binding, value, { kind, datatype }) {
      if (!f.allow_retype || !f.allow_custom) return { ok: false };
      Object.assign(binding, { value, representationKind: kind === 'prose' || datatype === 'prose'
        ? 'ProseLiteral' : 'StringLiteral', datatype });
      writes++;
    },
  };
  const applied = applyMutationPlan(result.plan, namespace, { target: 'header-prose' });
  return response({ submitted, planned, writes, value_after: operation.target.binding.value,
    unchanged: before === JSON.stringify(namespace.root) }, applied.errors?.[0].code);
}

function instruction(f, operation) {
  const namespace = reader.fromSource(f.target);
  const before = JSON.stringify(namespace.root);
  const plans = [];
  let flatten_calls = 0, writes = 0, value, event;
  function rejected(error) {
    const code = error.code === 'SANSA_INSTRUCTION_NESTED_VALUE_INTENT_LOSS' ? 'lowering' : error.code;
    return response({ ...(operation === 'direct' ? {} : { path: error.path }),
      plans, flatten_calls, writes, unchanged: before === JSON.stringify(namespace.root) }, code);
  }
  const parsed = parseInstruction(f.source, reader.instruction);
  if (!parsed.ok) return rejected(parsed.errors[0]);
  const item = parsed.instruction.mutation.value;
  if (item.kind === 'list' || item.kind === 'object') {
    const flatten = Object.getOwnPropertyDescriptor(item.literal, 'value').get;
    Object.defineProperty(item.literal, 'value', { get() { flatten_calls++; return flatten.call(this); } });
  }
  const plan = planInstruction(parsed.instruction, namespace, { authorizeLoss: f.authorize_loss });
  if (!plan.ok) return rejected(plan.errors[0]);
  plans.push(...plan.plan.operations.map(serialize));
  namespace.mutate = {
    create(parent, name, payload, { kind, datatype }) {
      const address = parent.address + '.' + name;
      const binding = { name, address, value: payload, datatype, kind };
      if (operation === 'direct') {
        event = { path: address, kind: { string: 'StringLiteral', prose: 'ProseLiteral', symbol: 'SymbolicLiteral' }[kind],
          value: payload, ...(datatype ? { datatype, generics: [], clarifiers: [] } : {}) };
      }
      parent.children.push(binding);
      writes++;
      value = binding.value;
      return { binding };
    },
  };
  const applied = applyMutationPlan(plan.plan, namespace, { target: 'header-prose' });
  if (!applied.ok) return rejected(applied.errors[0]);
  return response(operation === 'direct' ? { plans, writes, event } : { writes, value }, undefined,
    plan.warnings.map(({ code, path, kind, datatype }) => ({ code, path, kind, datatype })));
}

const { protocol, case_id, capability, lane, fixture, operation } = JSON.parse(readFileSync(0, 'utf8'));
if (protocol !== 'cts.protocol.v2') throw new Error('Expected cts.protocol.v2');
const run = ['semantic', 'clauses', 'expression', 'evaluate', 'syntax', 'lowering', 'planning', 'validation', 'application'].includes(operation)
  ? (input, op) => snapshotObservation(lane, input, op)
  : { query, instruction, mutate }[lane];
// The combined value lane exercises both SANSA semantics and AEON emission.
let observed;
if (lane === 'value-semantics' && operation !== 'semantic') {
  if (!process.env.AEON_ROOT) throw new Error('AEON_ROOT is required for value emission');
  const url = pathToFileURL(resolve(process.env.AEON_ROOT,
    'implementations/typescript/tools/header-prose-consumers.mjs'));
  const aeon = await import(url);
  observed = aeon.run({lane, fixture, operation});
} else {
  observed = run(fixture, operation);
}
process.stdout.write(JSON.stringify({protocol, case_id, capability, ...observed}));
