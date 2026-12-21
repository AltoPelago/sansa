// Experimental G0 and typed extensions. One ordinary view, one directed local declaration and
// one assertion per evidence binding. No schema lookup or provider fallback.
import { evaluateValueSemanticsOperation } from './index.js';
import { NamespaceFault } from './namespaces.js';
import { resolveValues, sameBinding } from './semantic-values.js';
import { collection, owner } from './semantic-collections.js';

const freeze = Object.freeze;
const empty = freeze([]);

function requireGraph(condition, code = 'incompatible') {
  if (!condition) throw new NamespaceFault(code);
}

function limit(value) {
  if (!Number.isSafeInteger(value) || value < 0) throw new RangeError('Invalid Graph limit');
  return value;
}

function admit(used, maxResults) {
  if (used >= maxResults) {
    throw Object.assign(new NamespaceFault('exhausted'), { used, refused: used + 1 });
  }
}

function bind(view, address) {
  requireGraph(typeof address === 'string' && address.startsWith('$'), 'invalid-mapping');
  const result = resolveValues(view, address, { maxBindings: 1 });
  requireGraph(result.ok && result.value.occurrences.length === 1, 'invalid-mapping');
  const value = result.value.occurrences[0].value;
  requireGraph(value.canonicalAddress === address, 'invalid-mapping');
  return value;
}

const profile = 'aeon.value.default.v1';
const domains = ['string', 'symbol', 'toggle'];
const toggles = ['yes', 'no', 'on', 'off'];

function predicateValue(predicate, types) {
  requireGraph(predicate, 'invalid-mapping');
  const { type, value } = predicate;
  requireGraph(types.includes(type), 'unsupported');
  requireGraph(typeof value === 'string' && (type !== 'toggle' || toggles.includes(value)), 'invalid-mapping');
  return freeze({ type, value });
}

export function createLocalGraph(view, { id, version, assertions, predicateTypes = ['string'] },
  { maxRelationships = 10_000 } = {}) {
  requireGraph(view.assurance === 'ordinary' && view.scope.selection.root.kind === 'fresh' &&
    view.capabilities.includes('resolve') &&
    view.capabilities.includes('graph-step'), 'unsupported');
  requireGraph(typeof id === 'string' && id.length && typeof version === 'string' && version.length &&
    Array.isArray(assertions), 'invalid-mapping');
  const pinned = view.scope.selection.profiles.valueSemantics;
  requireGraph(pinned === undefined || pinned === profile, 'unsupported');
  requireGraph(Array.isArray(predicateTypes), 'unsupported');
  const domainCount = predicateTypes.length;
  requireGraph(domainCount > 0 && domainCount <= domains.length, 'unsupported');
  const types = [];
  for (let i = 0; i < domainCount; i++) {
    const type = predicateTypes[i];
    requireGraph(domains.includes(type) && !types.includes(type), 'unsupported');
    types.push(type);
  }
  const size = assertions.length;
  requireGraph(size <= limit(maxRelationships), 'exhausted');
  const root = bind(view, '$');
  const declaration = freeze({ id, version, mapping: 'local-address-v1',
    semantics: types.length === 1 && types[0] === 'string' ? 'directed-string-v1' : 'directed-typed-v1',
    predicateTypes: freeze(types), valueProfile: profile });
  const seen = new Set();
  const relationships = [];
  for (let i = 0; i < size; i++) {
    const row = assertions[i];
    const predicate = predicateValue(row?.predicate, types);
    const evidence = bind(view, row.evidence);
    requireGraph(!seen.has(evidence.identity.bindingId), 'invalid-mapping');
    seen.add(evidence.identity.bindingId);
    const source = bind(view, row.source);
    const target = bind(view, row.target);
    relationships.push(freeze({ type: 'relationship', declaration, source, target, evidence,
      predicate, occurrenceKey: empty }));
  }
  const population = freeze(relationships.map(r => r.evidence.identity));
  function begin(operation, limits) {
    return { scope: view.scope, root: view.location(root.binding), source: id, declaration, valueProfile: profile,
      evaluation: Symbol(operation), operations: freeze([operation]), status: 'completed',
      complete: true, reasons: empty, population, limits: freeze({ maxRelationships, ...limits }) };
  }

  function enumerate({ maxResults = 10_000, maxExamined = 100_000, predicateType } = {}) {
    const envelope = begin('relationships', { maxResults: limit(maxResults), maxExamined: limit(maxExamined) });
    if (predicateType !== undefined) {
      requireGraph(types.includes(predicateType), 'unsupported');
      envelope.predicateType = predicateType;
    }
    const items = [];
    for (let ordinal = 0; ordinal < relationships.length; ordinal++) {
      requireGraph(ordinal < maxExamined, 'exhausted');
      const value = relationships[ordinal];
      if (predicateType !== undefined && value.predicate.type !== predicateType) continue;
      admit(items.length, maxResults);
      const origin = freeze({ evaluation: envelope.evaluation, ordinal });
      items.push(freeze({ value, origins: freeze([origin]) }));
    }
    return collection(view, 'relationshipSet', envelope, items);
  }

  function oneHop(starts, { maxStarts = 10_000, maxExamined = 100_000, maxResults = 10_000 } = {}) {
    requireGraph(owner(starts) === view && starts.type === 'bindingSet' && starts.envelope.complete);
    const envelope = begin('oneHop', { maxStarts: limit(maxStarts), maxExamined: limit(maxExamined),
      maxResults: limit(maxResults) });
    requireGraph(starts.occurrences.length <= maxStarts, 'exhausted');
    for (const item of starts.occurrences) view.location(item.value.binding);
    envelope.starts = starts;
    envelope.direction = 'outgoing';
    const paths = [];
    let examined = 0;
    for (const [ordinal, item] of starts.occurrences.entries()) {
      for (const relationship of relationships) {
        requireGraph(examined < maxExamined, 'exhausted');
        examined++;
        if (!sameBinding(item.value, relationship.source)) continue;
        admit(paths.length, maxResults);
        const start = item.value;
        const end = relationship.target;
        const step = freeze({ type: 'step', start, end, relationship, orientation: 'forward',
          interpretation: 'asserted', predicate: relationship.predicate });
        const value = freeze({ type: 'path', start, end, steps: freeze([step]), depth: 1 });
        const origin = freeze({ evaluation: envelope.evaluation, ordinal, contributors: item.origins });
        paths.push(freeze({ value, origins: freeze([origin]) }));
      }
    }
    return collection(view, 'pathSet', envelope, paths);
  }

  return freeze({ enumerate, oneHop });
}

// Structured, terminal "where predicate == literal select ." over a supplied
// Relationship Set. No implicit traversal or change to the Query v1 grammar.
export const RELATIONSHIP_QUERY = 'sansa.graph.relationship-equality.v1';

export function queryRelationships(input, { equals, maxInputs = 10_000, maxResults = 10_000 }) {
  const view = owner(input);
  requireGraph(view && input.type === 'relationshipSet');
  requireGraph(view.capabilities.includes('query'), 'unsupported');
  const literal = predicateValue(equals, input.envelope.declaration.predicateTypes);
  requireGraph(input.occurrences.length <= limit(maxInputs), 'exhausted');
  limit(maxResults);
  const root = view.namespace.root;
  view.location(typeof root === 'function' ? root.call(view.namespace) : root);
  const evaluation = Symbol('relationshipQuery');
  const items = [];
  for (const [ordinal, item] of input.occurrences.entries()) {
    const candidate = item.value;
    const result = evaluateValueSemanticsOperation('equal', {
      left: { category: candidate.predicate.type, value: candidate.predicate.value },
      right: { category: literal.type, value: literal.value },
    }, { valueSemantics: input.envelope.valueProfile });
    if (!result.ok) return { ok: false, error: 'incompatible-comparison' };
    if (!result.value) continue;
    admit(items.length, maxResults);
    const origin = freeze({ evaluation, ordinal, source: item.origins[0] });
    items.push(freeze({ value: freeze({ candidate, selected: candidate }), origins: freeze([origin]) }));
  }
  const envelope = { ...input.envelope, evaluation, query: RELATIONSHIP_QUERY, equals: literal,
    queryLimits: freeze({ maxInputs, maxResults }), inputEvaluation: input.envelope.evaluation,
    operations: freeze([...input.envelope.operations, 'relationshipQuery']) };
  return { ok: true, value: collection(view, 'relationshipResultSet', envelope, items) };
}
