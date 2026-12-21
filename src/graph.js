// Experimental G0. One ordinary view, one directed local declaration and
// one assertion per evidence binding. No schema lookup or provider fallback.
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

export function createLocalGraph(view, { id, version, assertions }, { maxRelationships = 10_000 } = {}) {
  requireGraph(view.assurance === 'ordinary' && view.scope.selection.root.kind === 'fresh' &&
    view.capabilities.includes('resolve') &&
    view.capabilities.includes('graph-step'), 'unsupported');
  requireGraph(typeof id === 'string' && id.length && typeof version === 'string' && version.length &&
    Array.isArray(assertions), 'invalid-mapping');
  const size = assertions.length;
  requireGraph(size <= limit(maxRelationships), 'exhausted');
  const root = bind(view, '$');
  const declaration = freeze({ id, version, semantics: 'directed-string-v1', mapping: 'local-address-v1' });
  const seen = new Set();
  const relationships = [];
  for (let i = 0; i < size; i++) {
    const row = assertions[i];
    const predicate = row?.predicate;
    requireGraph(predicate, 'invalid-mapping');
    const { type, value } = predicate;
    requireGraph(type === 'string' && typeof value === 'string', 'unsupported');
    const evidence = bind(view, row.evidence);
    requireGraph(!seen.has(evidence.identity.bindingId), 'invalid-mapping');
    seen.add(evidence.identity.bindingId);
    const source = bind(view, row.source);
    const target = bind(view, row.target);
    relationships.push(freeze({ type: 'relationship', declaration, source, target, evidence,
      predicate: freeze({ type, value }), occurrenceKey: empty }));
  }
  const population = freeze(relationships.map(r => r.evidence.identity));
  function begin(operation, limits) {
    return { scope: view.scope, root: view.location(root.binding), source: id, declaration,
      evaluation: Symbol(operation), operations: freeze([operation]), status: 'completed',
      complete: true, reasons: empty, population, limits: freeze({ maxRelationships, ...limits }) };
  }

  function enumerate({ maxResults = 10_000 } = {}) {
    const envelope = begin('relationships', { maxResults: limit(maxResults) });
    const items = [];
    for (const value of relationships) {
      admit(items.length, maxResults);
      const origin = freeze({ evaluation: envelope.evaluation, ordinal: items.length });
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
