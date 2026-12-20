// Opt-in, in-process semantic collections. No changes to Query v1 record shapes.
import { evaluateQuery, resolveAddress } from './index.js';
import { NamespaceFault } from './namespaces.js';
import { QUERY_ORIGINS } from './query-origins.js';

const freeze = Object.freeze;
const owners = new WeakMap();

function bindingValue(view, binding) {
  const { bindingId, canonicalAddress } = view.location(binding);
  const { namespaceId, snapshotId } = view.scope;
  const identity = freeze({ namespaceId, snapshotId, bindingId });
  return freeze({ binding, identity, canonicalAddress });
}

export function sameBinding(left, right) {
  const a = left.identity;
  const b = right.identity;
  return a.namespaceId === b.namespaceId && a.snapshotId === b.snapshotId && a.bindingId === b.bindingId;
}

function occurrence(value, evaluation, ordinal, child) {
  const origin = child === undefined ? { evaluation, ordinal } : { evaluation, ordinal, child };
  return freeze({ value, origins: freeze([freeze(origin)]) });
}

function rootLocation(view) {
  const root = view.namespace.root;
  return view.location(typeof root === 'function' ? root.call(view.namespace) : root);
}

function begin(view, operation, source, context, coverage) {
  if (typeof source !== 'string') throw new TypeError('Expected SANSA source text');
  if (!view.capabilities.includes(operation)) throw new NamespaceFault('unsupported');
  const root = rootLocation(view);
  const contextualRoot = context ?? view.namespace.contextualRoot;
  const complete = coverage === undefined ? true : coverage.complete;
  const reasons = coverage?.reasons ?? [];
  if (typeof complete !== 'boolean' || !Array.isArray(reasons) ||
      reasons.some(reason => typeof reason !== 'string' || !reason) || (complete && reasons.length)) {
    throw new TypeError('Invalid input coverage');
  }
  return {
    scope: view.scope, root, source, evaluation: Symbol(operation), status: 'completed',
    ...(contextualRoot === undefined ? {} : { context: view.location(contextualRoot) }),
    operations: freeze([operation]), complete,
    reasons: freeze(!complete && !reasons.length ? ['incomplete'] : [...new Set(reasons)]),
  };
}

function collection(view, type, envelope, occurrences) {
  const result = freeze({ type, envelope: freeze(envelope), occurrences: freeze(occurrences) });
  owners.set(result, view);
  return result;
}

function success(value, diagnostics) {
  return { ok: true, value, diagnostics };
}

// Read the declared fields once. Spreading caller objects loses inherited
// getters, and rereading a contextual root can detach provenance from the row.
function resolveOptions(input) {
  const { parse, contextualRoot, allowParentFromEffectiveRoot, parentTraversal,
    failOnParentFromEffectiveRoot, maxBindings, maxIdentityInspections, maxPropertyInspections } = input;
  return { parse, contextualRoot, allowParentFromEffectiveRoot, parentTraversal,
    failOnParentFromEffectiveRoot, maxBindings, maxIdentityInspections, maxPropertyInspections };
}

export function resolveValues(view, source, input = {}, coverage) {
  const options = resolveOptions(input);
  const envelope = begin(view, 'resolve', source, options.contextualRoot, coverage);
  const result = resolveAddress(source, view.namespace, options);
  if (!result.ok) return { ok: false, errors: result.errors };
  const occurrences = result.bindings.map((binding, ordinal) =>
    occurrence(bindingValue(view, binding), envelope.evaluation, ordinal));
  return success(collection(view, 'bindingSet', envelope, occurrences), result.diagnostics);
}

export function queryValues(view, source, input = {}, coverage) {
  const { parse, resolve, addressActivation, valueSemantics, policy, extensions, enabledExtensions, budget } = input;
  const options = resolve === undefined ? undefined : resolveOptions(resolve);
  const envelope = begin(view, 'query', source, options?.contextualRoot, coverage);
  const capture = {
    profile(id) {
      const pinned = view.scope.selection.profiles.valueSemantics;
      if (!id || (pinned !== undefined && id !== pinned)) throw new NamespaceFault('incompatible');
      envelope.valueProfile = id;
    },
  };
  const result = evaluateQuery(source, view.namespace, {
    parse, resolve: options, addressActivation, valueSemantics, policy, extensions,
    enabledExtensions, budget, [QUERY_ORIGINS]: capture,
  });
  if (!result.ok) return { ok: false, errors: result.errors };
  const records = result.results.map((record, index) => {
    const ordinal = capture.ordinals[index];
    const candidate = bindingValue(view, record.binding);
    let selected;
    if (record.value.type === 'bindingSet') {
      const children = record.value.bindings.map((binding, child) =>
        occurrence(bindingValue(view, binding), envelope.evaluation, ordinal, child));
      selected = collection(view, 'bindingSet', envelope, children);
    } else {
      selected = freeze(record.value);
    }
    const value = freeze({ candidate, selected,
      ...(record.valueAddress === undefined ? {} : { valueAddress: record.valueAddress }) });
    return occurrence(value, envelope.evaluation, ordinal);
  });
  return success(collection(view, 'resultSet', envelope, records), result.diagnostics);
}

function allowance(value) {
  if (!Number.isSafeInteger(value) || value < 0) throw new RangeError('Expected a nonnegative safe limit');
  return value;
}

function transformation(input, operation, maxInputs) {
  const view = owners.get(input);
  if (!view) throw new NamespaceFault('incompatible');
  rootLocation(view);
  if (input.occurrences.length > allowance(maxInputs)) throw new NamespaceFault('exhausted');
  const envelope = freeze({ ...input.envelope,
    operations: freeze([...input.envelope.operations, operation]) });
  return { view, envelope };
}

export function distinctBindings(input, { maxInputs, maxResults }) {
  if (input.type !== 'bindingSet') throw new NamespaceFault('incompatible');
  const { view, envelope } = transformation(input, 'distinctBindings', maxInputs);
  const limit = allowance(maxResults);
  // A collection has exactly one namespace and snapshot. IDs are local to that pair.
  const groups = new Map();
  for (const item of input.occurrences) {
    const id = item.value.identity.bindingId;
    if (!groups.has(id)) {
      if (groups.size === limit) throw new NamespaceFault('exhausted');
      groups.set(id, { value: item.value, origins: [] });
    }
    const group = groups.get(id);
    for (const origin of item.origins) group.origins.push(origin);
  }
  const occurrences = Array.from(groups.values(), group => {
    freeze(group.origins);
    return freeze(group);
  });
  return collection(view, 'bindingSet', envelope, occurrences);
}

export function countValues(input, { maxInputs }) {
  const { envelope } = transformation(input, 'count', maxInputs);
  return freeze({ type: 'count', value: input.occurrences.length, envelope });
}
