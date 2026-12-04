// Runtime-owned standalone Resolve property state. Never exposed in options,
// bindings or serialized results. Other consumers must explicitly deny admission.
export const DEFAULT_PROPERTY_INSPECTIONS = 10_000;
export const MAX_PROPERTY_INSPECTIONS = 1_000_000;

export function validPropertyLimit(value) {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= MAX_PROPERTY_INSPECTIONS;
}
const internalFailures = new WeakSet();
class PropertyFailure {
  constructor(code) { this.code = code; internalFailures.add(this); }
}
const invalid = () => { throw new PropertyFailure('SANSA_RESOLVE_INVALID_PROPERTY_METADATA'); };
function faultCode(error) {
  if (internalFailures.has(error)) return error.code;
  // Explicit checked faults are plain data; never evaluate fault accessors or
  // copy host messages/foreign values into diagnostics.
  try {
    const type = Object.getOwnPropertyDescriptor(error, 'type');
    const kind = Object.getOwnPropertyDescriptor(error, 'kind');
    if (type?.value === 'SansaPropertyAccessFault') switch (kind?.value) {
      case 'invalidMetadata': return 'SANSA_RESOLVE_INVALID_PROPERTY_METADATA';
      case 'scopeViolation': return 'SANSA_RESOLVE_PROPERTY_SCOPE_VIOLATION';
      case 'adapterFailure': return 'SANSA_RESOLVE_PROPERTY_ADAPTER_ERROR';
    }
  } catch { /* untyped host fault */ }
  return 'SANSA_RESOLVE_PROPERTY_ADAPTER_ERROR';
}
function diagnostic(code, selector, selectorIndex, extra = {}) {
  return {code, message: 'Property resolution failed', property: selector.property, selectorIndex, ...extra};
}
export function prepareProperties(namespace, selectors, checkpoint) {
  let facet, interruption;
  const check = () => {
    if (!checkpoint) return;
    try { checkpoint(); }
    catch (error) { interruption = { error }; throw error; }
  };
  try {
    facet = namespace.properties;
    check();
    const methods = {};
    const method = name => {
      if (!Object.hasOwn(methods, name)) {
        methods[name] = facet?.[name];
        check();
      }
      return methods[name];
    };
    for (let selectorIndex = 0; selectorIndex < selectors.length; selectorIndex++) {
      const selector = selectors[selectorIndex];
      if (selector.type !== 'propertyFilter') continue;
      if (typeof method('scope') !== 'function') return {error: diagnostic('SANSA_RESOLVE_UNSUPPORTED_PROPERTY_SCOPE', selector, selectorIndex)};
      const required = selector.property === 'key' ? ['key'] : ['nodeKind', 'nodeTag'];
      for (const name of required) if (typeof method(name) !== 'function') return {error: diagnostic(selector.property === 'key' ? 'SANSA_RESOLVE_UNSUPPORTED_KEY' : 'SANSA_RESOLVE_UNSUPPORTED_TAG', selector, selectorIndex)};
    }
    // Snapshot requested callback references once: capability checking performs
    // no metadata reads and later callbacks cannot silently remove the contract.
    return {facet, methods};
  } catch (error) {
    if (interruption) throw interruption.error;
    const index = selectors.findIndex(s => s.type === 'propertyFilter');
    return {error: diagnostic(faultCode(error), selectors[index], index)};
  }
}
// Unicode mode matches lone surrogates without matching valid pairs.
const loneSurrogate = /[\ud800-\udfff]/u;
function scalar(value) {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || loneSurrogate.test(value)) invalid();
  return value;
}
export function propertyContext(scopeRoot, evaluationRoot) {
  return Object.freeze({scopeRoot, evaluationRoot});
}
export function selectProperty(binding, context, prepared, selector, selectorIndex, budget, checkpoint) {
  const result = createPropertyMatcher(context, prepared, selector, selectorIndex, budget, checkpoint)(binding);
  return typeof result === 'boolean' ? {match: result} : {error: result};
}

// A staged caller can reuse the matcher across bindings. Success is a boolean.
export function createPropertyMatcher(context, prepared, selector, selectorIndex, budget, checkpoint) {
  const {facet, methods} = prepared;
  let interrupted = false;
  const call = (name, binding) => {
    if (checkpoint) {
      try { checkpoint(); }
      catch (error) { interrupted = true; throw error; }
    }
    return Reflect.apply(methods[name], facet, [binding, context]);
  };
  return binding => {
    try {
      if (budget.inspected >= budget.limit) throw new PropertyFailure('SANSA_RESOLVE_PROPERTY_LIMIT_EXCEEDED');
      budget.inspected++;
      const role = call('scope', binding);
      if (role === 'outside') throw new PropertyFailure('SANSA_RESOLVE_PROPERTY_SCOPE_VIOLATION');
      if (role !== (binding === context.scopeRoot ? 'root' : 'inside')) invalid();
      if (selector.property === 'key') return role !== 'root' && scalar(call('key', binding)) === selector.value;
      const kind = call('nodeKind', binding);
      if (kind === 'Other') return false;
      if (kind !== 'NodeLiteral') invalid();
      const tag = scalar(call('nodeTag', binding));
      if (tag === undefined) invalid();
      return tag === selector.value;
    } catch (error) {
      if (interrupted) {
        interrupted = false;
        throw error;
      }
      const code = faultCode(error);
      return diagnostic(code, selector, selectorIndex, code === 'SANSA_RESOLVE_PROPERTY_LIMIT_EXCEEDED' ? {budget: 'maxPropertyInspections', limit: budget.limit, observed: budget.limit + 1} : {});
    }
  };
}
