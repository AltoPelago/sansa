// Opt-in, in-process semantic collections. No changes to Query v1 record shapes.
import { evaluateQuery, resolveAddress } from './index.js';
import { NamespaceFault } from './namespaces.js';
import { QUERY_ORIGINS } from './query-origins.js';

const freeze = Object.freeze;
const owners = new WeakMap();
const scalarReaders = new WeakMap();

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
  const results = collection(view, 'resultSet', envelope, records);
  scalarReaders.set(results, capture.scalarInfo);
  return success(results, result.diagnostics);
}

function allowance(value) {
  if (!Number.isSafeInteger(value) || value < 0) throw new RangeError('Expected a nonnegative safe limit');
  return value;
}

const defaultLimits = freeze({ maxInputs: 10_000, maxResults: 10_000 });

function transformation(input, operation, maxInputs) {
  const view = owners.get(input);
  if (!view) throw new NamespaceFault('incompatible');
  rootLocation(view);
  const admitted = Math.min(input.occurrences.length, allowance(maxInputs));
  if (admitted < input.occurrences.length) {
    const error = new NamespaceFault('exhausted');
    if (operation === 'count') {
      error.used = admitted;
      error.refused = admitted + 1;
    }
    throw error;
  }
  const envelope = freeze({ ...input.envelope,
    operations: freeze([...input.envelope.operations, operation]) });
  return { view, envelope };
}

// Form a new sequence from singleton Query projections. Preserve the Query
// origin separately from each occurrence in the newly ordered input.
export function selectedBindings(input, indices, { maxInputs, maxResults } = defaultLimits) {
  if (input.type !== 'resultSet' || !Array.isArray(indices)) throw new NamespaceFault('incompatible');
  const { view, envelope } = transformation(input, 'selectedBindings', maxInputs);
  const size = indices.length;
  if (size > allowance(maxResults)) throw new NamespaceFault('exhausted');
  const evaluation = Symbol('selectedBindings');
  const items = [];
  for (let ordinal = 0; ordinal < size; ordinal++) {
    const index = indices[ordinal];
    if (!Number.isSafeInteger(index) || index < 0 || index >= input.occurrences.length) {
      throw new RangeError('Invalid result index');
    }
    const selected = input.occurrences[index].value.selected;
    if (selected.type !== 'bindingSet' || selected.occurrences.length !== 1) {
      throw new NamespaceFault('incompatible');
    }
    const [item] = selected.occurrences;
    const origin = freeze({ evaluation, ordinal, source: item.origins[0] });
    items.push(freeze({ value: item.value, origins: freeze([origin]) }));
  }
  rootLocation(view);
  return collection(view, 'bindingSet', { ...envelope, evaluation }, items);
}

export function distinctBindings(input, { maxInputs, maxResults } = defaultLimits) {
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

export function countValues(input, { maxInputs } = defaultLimits) {
  const { envelope } = transformation(input, 'count', maxInputs);
  return freeze({ type: 'count', value: input.occurrences.length, envelope });
}

// Keep the managed handle in a separate lexical scope from the live view.
function managedCapture(snapshot, authorize) {
  function access(action) {
    if (!snapshot) throw new NamespaceFault('unavailable');
    if (authorize(action, snapshot.envelope) !== true) throw new NamespaceFault('denied');
    if (!snapshot) throw new NamespaceFault('unavailable');
    return snapshot;
  }
  return freeze({
    read: () => access('read'),
    replay(source) {
      const captured = access('replay');
      if (captured.mode !== 'bindings' || source !== captured.envelope.source) {
        throw new NamespaceFault('unavailable');
      }
      return captured;
    },
    exportValues() {
      const { envelope, records } = access('export');
      return freeze({
        complete: envelope.complete, reasons: envelope.reasons,
        values: freeze(records.map(({ selected }) => selected.type === 'bindingSet'
          ? freeze(selected.items.map(item => item.value)) : copyProjection(selected.value))),
      });
    },
    dispose() { snapshot = undefined; },
  });
}

function permitCapture(authorize, envelope) {
  if (typeof authorize !== 'function' || authorize('capture', envelope) !== true) {
    throw new NamespaceFault('denied');
  }
}

// Retain only primitive Query descriptors. Never carry provider objects into a snapshot.
function descriptor(info) {
  const entries = [];
  for (const key of ['kind', 'category', 'semanticType', 'containerKind', 'nullReason',
    'numericLexeme', 'radixBase', 'radixScale']) {
    const field = Object.getOwnPropertyDescriptor(info, key);
    if (!field) continue;
    if (!('value' in field)) throw new NamespaceFault('unsupported');
    if (field.value === undefined) continue;
    if (key === 'radixBase' || key === 'radixScale'
      ? !Number.isInteger(field.value) : typeof field.value !== 'string') throw new NamespaceFault('unsupported');
    entries.push([key, field.value]);
  }
  return freeze(Object.fromEntries(entries));
}

// Omit private metadata on value-only export. The original capture bounded that traversal.
function copyProjection(value, charge, depth = 0) {
  charge?.();
  if (value === null || ['string', 'boolean', 'number', 'bigint'].includes(typeof value)) return value;
  if (depth >= 64 || typeof value !== 'object') throw new NamespaceFault('unsupported');
  const array = Array.isArray(value);
  const prototype = Object.getPrototypeOf(value);
  if (!array && prototype !== Object.prototype && prototype !== null) throw new NamespaceFault('unsupported');
  const fields = charge && !array && Object.getOwnPropertyDescriptor(value, '__sansaObjectFieldMetadata');
  const metadata = [];
  const keys = Object.keys(value);
  if (array && keys.length !== value.length) throw new NamespaceFault('unsupported');
  const detached = array ? [] : {};
  for (const [index, key] of keys.entries()) {
    const field = Object.getOwnPropertyDescriptor(value, key);
    if (!field || !('value' in field) || (array && key !== String(index))) throw new NamespaceFault('unsupported');
    Object.defineProperty(detached, key, {
      enumerable: true, value: copyProjection(field.value, charge, depth + 1),
    });
    if (fields && !fields.enumerable && fields.value) {
      const entry = Object.getOwnPropertyDescriptor(fields.value, key);
      if (entry?.value) metadata.push([key, descriptor(entry.value)]);
    }
  }
  if (metadata.length) Object.defineProperty(detached, '__sansaObjectFieldMetadata',
    { value: freeze(Object.fromEntries(metadata)) });
  return freeze(detached);
}

export function materializeResults(input, { mode, authorize, maxUnits }) {
  const view = owners.get(input);
  if (!view || input.type !== 'resultSet') throw new NamespaceFault('incompatible');
  if (mode !== 'bindings' && mode !== 'values') throw new NamespaceFault('unsupported');
  let remaining = allowance(maxUnits);
  const charge = () => {
    if (!remaining) throw new NamespaceFault('exhausted');
    remaining--;
  };
  const { envelope } = input;
  permitCapture(authorize, envelope);
  rootLocation(view);
  const ns = view.namespace;
  const scalarInfo = scalarReaders.get(input);
  function location({ binding, identity, canonicalAddress }) {
    const semanticType = ns.semanticType ? ns.semanticType(binding) : binding.semanticType ?? binding.datatype;
    if (semanticType !== undefined && typeof semanticType !== 'string') throw new NamespaceFault('invalid-mapping');
    return freeze({ identity, canonicalAddress, semanticType });
  }
  function captureSelected(selected) {
    if (selected.type !== 'bindingSet') {
      const result = { type: selected.type, value: copyProjection(selected.value, charge) };
      const info = Object.getOwnPropertyDescriptor(selected, '__sansaQueryValueMetadata')?.value;
      if (info) Object.defineProperty(result, '__sansaQueryValueMetadata', { value: descriptor(info) });
      return freeze(result);
    }
    const items = [];
    for (const child of selected.occurrences) {
      charge();
      const { binding } = child.value;
      const info = scalarInfo(ns, binding);
      const { value } = info;
      if (value !== null && !['string', 'boolean', 'number', 'bigint'].includes(typeof value)) {
        throw new NamespaceFault('unsupported');
      }
      const metadata = descriptor(info);
      items.push(freeze({ value, semanticType: metadata.semanticType, metadata, origins: child.origins,
        ...(mode === 'bindings' ? { location: freeze({ identity: child.value.identity,
          canonicalAddress: child.value.canonicalAddress, semanticType: metadata.semanticType }) } : {}) }));
    }
    return freeze({ type: 'bindingSet', items: freeze(items) });
  }
  const records = [];
  for (const row of input.occurrences) {
    charge();
    records.push(freeze({
      origins: row.origins, selected: captureSelected(row.value.selected),
      ...(mode === 'bindings' ? { candidate: location(row.value.candidate) } : {}),
    }));
  }
  rootLocation(view);
  permitCapture(authorize, envelope);
  return managedCapture(freeze({ mode, envelope, records: freeze(records) }), authorize);
}
