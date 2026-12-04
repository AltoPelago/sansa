import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import * as candidate from '../../../src/index.js';

const [lean, baselineRoot] = process.argv.slice(2);
if (!lean || !baselineRoot || process.argv.length !== 4) {
  throw new Error('Usage: node verify.mjs <lean executable> <archived reference checkout>');
}
const baseline = await import(pathToFileURL(resolve(baselineRoot, 'src/index.js')).href);
const modelPath = fileURLToPath(new URL('./PositionalRank.lean', import.meta.url));
const ceiling = 1_000_000;

// The same object can occur twice. Address or value equality cannot substitute
// for returning the exact original binding.
const event = (id, matched, fault = null) => ({id, matched, fault,
  readsProperty: true, cancelledBefore: false, cancelledOnMatch: false});
const pass = event(1, true);
const alsoPass = event(2, true);
const miss = event(3, false);
const scopeFailure = event(4, true, 'SANSA_RESOLVE_PROPERTY_SCOPE_VIOLATION');
const adapterFailure = event(5, true, 'SANSA_RESOLVE_PROPERTY_ADAPTER_ERROR');

function candidatesOfLength(length) {
  if (!length) return [[]];
  return candidatesOfLength(length - 1).flatMap(list => [pass, alsoPass, miss, scopeFailure, adapterFailure]
    .map(item => [...list, item]));
}

const groups = [0, 1, 2, 3].flatMap(candidatesOfLength).map(items => [items, [], [alsoPass, pass, alsoPass]]);
groups.push([Array.from({length: 96}, (_, i) => i % 3 === 0 ? pass : alsoPass), [alsoPass]]);
const probes = [];
for (const candidates of groups) {
  const slots = candidates.flat().length;
  const count = candidates.length + slots;
  for (const fromLast of [false, true]) {
    for (const index of [0, 1, 2, 6, 999_999]) {
      for (const [candidateLimit, propertyLimit] of [[ceiling, ceiling], [count, 0], [count + 1, 0], [count + 1, ceiling], [ceiling, 2]]) {
        probes.push({fromLast, index, candidates, limits: {candidateLimit, propertyLimit, bindingLimit: ceiling},
          counts: {candidates: count, properties: 0, accepted: 0}});
      }
    }
  }
}

const run = spawnSync(lean, ['--run', modelPath], {
  input: JSON.stringify(probes) + '\n', encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, timeout: 60_000,
});
assert.equal(run.error, undefined, run.error?.message);
assert.equal(run.status, 0, run.stdout + run.stderr);
const provingResults = JSON.parse(run.stdout);
assert.equal(provingResults.length, probes.length);

function fixture(probe) {
  const witnesses = [];
  const byId = new Map();
  const root = {address: '$'};
  root.children = probe.candidates.map((items, group) => ({address: '$[' + group + ']', children: items.map(item => {
    if (!byId.has(item.id)) byId.set(item.id, {...item, address: '$.byId[' + item.id + ']'});
    return byId.get(item.id);
  })}));
  return {
    witnesses,
    byId,
    namespace: {
      root,
      semanticTypeMatches(binding) { witnesses.push(`type ${binding.address}`); return binding.matched; },
      representationKindMatches(binding) { witnesses.push(`representation ${binding.address}`); return binding.matched; },
      positionTraversal: {
        ordered: true,
        *children(binding) {
          witnesses.push(`open ${binding.address}`);
          try {
            for (const child of binding.children) {
              witnesses.push(`offer ${child.address}`);
              yield child;
            }
          } finally {
            witnesses.push(`close ${binding.address}`);
          }
        },
      },
      properties: {
        scope(binding, {scopeRoot}) {
          witnesses.push(`scope ${binding.address}`);
          if (binding.fault === scopeFailure.fault) return 'outside';
          if (binding.fault === adapterFailure.fault) throw new Error('adapter failure');
          return binding === scopeRoot ? 'root' : 'inside';
        },
        key(binding) { witnesses.push(`key ${binding.address}`); return 'keep'; },
        nodeKind(binding) { witnesses.push(`kind ${binding.address}`); return 'NodeLiteral'; },
        nodeTag(binding) {
          const tag = binding.matched ? 'keep' : 'miss';
          witnesses.push(`tag ${tag} ${binding.address}`);
          return tag;
        },
      },
    },
  };
}

function observe(api, probe, {asAst = false, earlierFilter = false, finalFilter = '&tag("keep")', cancel = undefined, limits = {}} = {}) {
  const {namespace, witnesses, byId} = fixture(probe);
  const {fromLast, index} = probe;
  const rank = `&from${fromLast ? 'Last' : 'First'}(${index + 1})`;
  const source = `$.*.*${earlierFilter ? '&key("keep")' : ''}${finalFilter}${rank}`;
  const parsed = asAst ? api.parsePositionalAddress(source) : null;
  if (parsed) assert.equal(parsed.ok, true, source);
  const options = {
    maxPositionCandidates: probe.limits.candidateLimit,
    maxPropertyInspections: probe.limits.propertyLimit,
    maxBindings: probe.limits.bindingLimit,
    maxPositionBufferedBindings: ceiling,
    ...limits,
  };
  if (cancel !== undefined) {
    let checks = 0;
    options.shouldCancel = () => {
      const shouldCancel = witnesses.length - checks >= cancel;
      witnesses.push(`cancel ${++checks}`);
      return shouldCancel;
    };
  }
  const resolve = api === candidate ? api.resolveAddress : api.resolvePositionalAddress;
  const result = resolve(parsed?.address ?? source, namespace, options);
  for (const binding of result.bindings) assert.equal(binding, byId.get(binding.id), source);
  return { result: {...result, bindings: result.bindings.map(binding => binding.id)}, witnesses };
}

let executions = 0;
for (const [index, probe] of probes.entries()) {
  const options = {asAst: index % 2 === 0};
  const actual = observe(candidate, probe, options);
  assert.deepEqual(actual, observe(baseline, probe, options), `staged/fused case ${index}`);
  const expected = provingResults[index];
  if (expected.error) {
    assert.equal(actual.result.ok, false, `Lean case ${index}`);
    const {code, limit = null, observed = null} = actual.result.errors[0];
    assert.deepEqual({code, limit, observed}, expected.error, `Lean case ${index}`);
  } else {
    assert.equal(actual.result.ok, true, `Lean case ${index}`);
    assert.deepEqual(actual.result.bindings, expected.winners, `Lean case ${index}`);
    const properties = actual.witnesses.filter(event => event.startsWith('scope ')).length;
    const offers = actual.witnesses.filter(event => event.startsWith('offer ')).length;
    const accepted = actual.witnesses.filter(event => event.startsWith('tag keep ')).length;
    assert.deepEqual({candidates: offers + properties, properties, accepted}, expected.counts, `Lean case ${index}`);
  }
  executions++;
}

// The Lean model receives the prior successful ledger or failure. Exercise
// the unchanged group and retained-buffer guards and the cancellation fallback
// separately through both full JS entry points.
for (const probe of probes.filter((_, index) => index % 151 === 0)) {
  for (const options of [
    {earlierFilter: true}, {cancel: 0}, {cancel: 9}, {cancel: 18}, {cancel: ceiling},
    {finalFilter: '#keep'}, {finalFilter: '%StringLiteral'},
    {limits: {maxPositionGroups: 2}}, {limits: {maxPositionBufferedBindings: 2}},
    {limits: {maxBindings: 1}},
  ]) {
    assert.deepEqual(observe(candidate, probe, options), observe(baseline, probe, options));
    executions++;
  }
}

console.log(`Checked ${probes.length} Lean cases and ${executions} full JavaScript differential cases.`);
