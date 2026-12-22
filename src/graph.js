// Experimental local graph. One ordinary view, ordered directed declarations and
// one assertion per evidence binding per declaration. No schema lookup or provider fallback.
import { evaluateQuery, parseQuery, evaluateValueSemanticsOperation, parseAddress, resolveAddress } from './index.js';
import { NamespaceFault } from './namespaces.js';
import { resolveValues, sameBinding } from './semantic-values.js';
import { bindingValue, collection, owner } from './semantic-collections.js';

const freeze = Object.freeze;
const empty = freeze([]);

function requireGraph(condition, code = 'incompatible') {
  if (!condition) throw new NamespaceFault(code);
}

export class GraphCycleError extends Error {
  constructor() {
    super('Graph expansion revisited a binding in the same path');
    this.name = 'GraphCycleError';
    this.code = 'cycle';
  }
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
  // A canonical mapping must never activate child identity inspection.
  const parsed = parseAddress(address);
  requireGraph(parsed.ok && parsed.address.isExact && !parsed.address.qualifierExpression &&
    parsed.address.canonical === address, 'invalid-mapping');
  const result = resolveValues(view, address, { maxBindings: 1, maxIdentityInspections: 0 });
  requireGraph(result.ok && result.value.occurrences.length === 1, 'invalid-mapping');
  const value = result.value.occurrences[0].value;
  requireGraph(value.canonicalAddress === address, 'invalid-mapping');
  return value;
}

// The ordinary resolver still decides uniqueness and canonical location.
// Count calls to the prepared identity hook across all selectors in this mapping.
function identityLookup(view, maxInspections) {
  requireGraph(view.capabilities.includes('structural-identity') &&
    typeof view.namespace.identity === 'function', 'unsupported');
  let remaining = maxInspections;
  const namespace = Object.create(view.namespace, {
    identity: { value(child) {
      requireGraph(remaining > 0, 'exhausted');
      remaining--;
      return view.namespace.identity(child);
    } },
  });
  const cache = new Map();
  return selector => {
    requireGraph(typeof selector === 'string', 'invalid-mapping');
    if (cache.has(selector)) return cache.get(selector);
    const parsed = parseAddress(selector);
    requireGraph(parsed.ok && parsed.address.root.kind === 'absolute' &&
      !parsed.address.qualifierExpression, 'invalid-mapping');
    const parts = parsed.address.selectors;
    requireGraph(parts.at(-1)?.type === 'childIdentity' &&
      parts.slice(0, -1).every(part => part.type === 'member' || part.type === 'position'), 'invalid-mapping');
    const result = resolveAddress(selector, namespace, { maxBindings: 1, maxIdentityInspections: remaining });
    if (!result.ok && result.errors[0]?.code === 'SANSA_RESOLVE_IDENTITY_LIMIT_EXCEEDED') {
      throw new NamespaceFault('exhausted');
    }
    requireGraph(result.ok && result.bindings.length === 1, 'invalid-mapping');
    const value = bindingValue(view, result.bindings[0]);
    cache.set(selector, value);
    return value;
  };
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

// Pin applicability for the entire request before touching any assertions.
function applicableDeclarations(input, schemaVersion, maxDeclarations, maxSchemaVersions) {
  const list = Array.isArray(input) ? input : [input];
  const size = list.length;
  requireGraph(size > 0, 'invalid-mapping');
  requireGraph(size <= limit(maxDeclarations), 'exhausted');
  let remaining = limit(maxSchemaVersions);
  const plans = [];
  const seen = new Set();
  for (let i = 0; i < size; i++) {
    const spec = list[i];
    requireGraph(spec && typeof spec === 'object' && !Array.isArray(spec), 'invalid-mapping');
    requireGraph(!seen.has(spec), 'invalid-mapping');
    seen.add(spec);
    const { id, version } = spec;
    requireGraph(typeof id === 'string' && id.length && typeof version === 'string' && version.length,
      'invalid-mapping');
    let schemaVersions;
    if ('schemaVersions' in spec) {
      const values = spec.schemaVersions;
      requireGraph(Array.isArray(values), 'invalid-mapping');
      const count = values.length;
      requireGraph(count > 0, 'invalid-mapping');
      requireGraph(count <= remaining, 'exhausted');
      remaining -= count;
      const allowed = new Set();
      for (let j = 0; j < count; j++) {
        requireGraph(Object.hasOwn(values, j), 'invalid-mapping');
        const value = values[j];
        requireGraph(typeof value === 'string' && value.length && !allowed.has(value), 'invalid-mapping');
        allowed.add(value);
      }
      requireGraph(allowed.has(schemaVersion), 'unsupported');
      schemaVersions = freeze([...allowed]);
    }
    plans.push({ spec, id, version, schemaVersions });
  }
  return plans;
}

function prepareMapping({ spec, id, version, schemaVersions }, remaining) {
  const { mapping = 'local-address-v1', predicateTypes = ['string'], assertions } = spec;
  requireGraph(mapping === 'local-address-v1' || mapping === 'local-identity-v1', 'unsupported');
  requireGraph(Array.isArray(predicateTypes), 'unsupported');
  const domainCount = predicateTypes.length;
  requireGraph(domainCount > 0 && domainCount <= domains.length, 'unsupported');
  const types = [];
  for (let i = 0; i < domainCount; i++) {
    const type = predicateTypes[i];
    requireGraph(domains.includes(type) && !types.includes(type), 'unsupported');
    types.push(type);
  }
  requireGraph(Array.isArray(assertions), 'invalid-mapping');
  const size = assertions.length;
  requireGraph(size <= remaining, 'exhausted');
  const declaration = freeze({ id, version, mapping,
    ...(schemaVersions ? { schemaVersions } : {}),
    semantics: types.length === 1 && types[0] === 'string' ? 'directed-string-v1' : 'directed-typed-v1',
    predicateTypes: freeze(types), valueProfile: profile });
  return { declaration, assertions, size };
}

function appendRelationships(relationships, { declaration, assertions, size }, lookup) {
  const seen = new Set();
  for (let i = 0; i < size; i++) {
    const row = assertions[i];
    const predicate = predicateValue(row?.predicate, declaration.predicateTypes);
    const selectors = freeze({ evidence: row.evidence, source: row.source, target: row.target });
    const evidence = lookup(selectors.evidence);
    requireGraph(!seen.has(evidence.identity.bindingId), 'invalid-mapping');
    seen.add(evidence.identity.bindingId);
    const source = lookup(selectors.source);
    const target = lookup(selectors.target);
    relationships.push(freeze({ type: 'relationship', declaration, selectors, source, target, evidence,
      predicate, occurrenceKey: empty }));
  }
}

// One prepared ordinal identifies one assertion, including its declaration.
// Build postings in reverse order so physical order never defines result order.
function prepareLookup(relationships, plan) {
  const bySource = new Map();
  const byType = new Map();
  const all = [];
  function add(map, key, ordinal) {
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(ordinal);
  }
  if (plan !== 'scan') {
    for (let i = relationships.length - 1; i >= 0; i--) {
      const row = relationships[i];
      all.push(i);
      add(bySource, row.source.identity.bindingId, i);
      add(byType, row.predicate.type, i);
    }
  }

  // Share work allowances across the operation, never the discovery set.
  return ({ maxExamined, maxIndexLookups }, work) => {
    let examined = 0;
    let lookups = 0;
    return function* discover(source, predicateType) {
      const seen = plan === 'scan-and-index' ? new Set() : undefined;
      if (plan !== 'index') {
        for (let i = 0; i < relationships.length; i++) {
          work(examined < maxExamined);
          examined++;
          const row = relationships[i];
          if (source && !sameBinding(source, row.source)) continue;
          if (predicateType !== undefined && row.predicate.type !== predicateType) continue;
          seen?.add(i);
          yield i;
        }
      }
      if (plan === 'scan') return;
      work(lookups < maxIndexLookups);
      lookups++;
      const postings = source ? bySource.get(source.identity.bindingId)
        : predicateType === undefined ? all : byType.get(predicateType);
      if (!postings) return;
      const ordered = [];
      for (let i = 0; i < postings.length; i++) {
        work(examined < maxExamined);
        examined++;
        const ordinal = postings[i];
        if (!seen?.has(ordinal)) ordered.push(ordinal);
      }
      while (ordered.length) yield ordered.pop();
    };
  };
}

export function createLocalGraph(view, input, { schemaVersion: requested, lookupPlan = 'scan',
  maxDeclarations = 10_000, maxSchemaVersions = 10_000,
  maxRelationships = 10_000, maxIdentityInspections = 10_000 } = {}) {
  requireGraph(view.assurance === 'ordinary' && view.scope.selection.root.kind === 'fresh' &&
    view.capabilities.includes('resolve') && view.capabilities.includes('graph-step'), 'unsupported');
  requireGraph(['scan', 'index', 'scan-and-index'].includes(lookupPlan), 'unsupported');
  const profiles = view.scope.selection.profiles;
  requireGraph(profiles.valueSemantics === undefined || profiles.valueSemantics === profile, 'unsupported');
  requireGraph(requested === undefined || (typeof requested === 'string' && requested.length), 'invalid-mapping');
  const pinned = Object.hasOwn(profiles, 'schemaVersion') ? profiles.schemaVersion : undefined;
  requireGraph(pinned === undefined || requested === undefined || pinned === requested, 'incompatible');
  const schemaVersion = pinned ?? requested;
  const plans = applicableDeclarations(input, schemaVersion, maxDeclarations, maxSchemaVersions);
  let remaining = limit(maxRelationships);
  limit(maxIdentityInspections);
  const mappings = plans.map(plan => {
    const mapping = prepareMapping(plan, remaining);
    remaining -= mapping.size;
    return mapping;
  });
  const declarations = freeze(mappings.map(m => m.declaration));
  const types = freeze([...new Set(declarations.flatMap(d => d.predicateTypes))]);
  const structural = declarations.some(d => d.mapping === 'local-identity-v1')
    ? identityLookup(view, maxIdentityInspections) : undefined;
  const canonical = address => bind(view, address);
  const root = bind(view, '$');
  const relationships = [];
  for (const mapping of mappings) {
    appendRelationships(relationships, mapping,
      mapping.declaration.mapping === 'local-identity-v1' ? structural : canonical);
  }
  const lookup = prepareLookup(relationships, lookupPlan);
  const population = freeze(relationships.map(r => r.evidence.identity));
  const single = declarations.length === 1 ? declarations[0] : undefined;
  function begin(operation, limits, options) {
    // Read caller options before the live view check, including on empty inputs.
    const completion = Object.hasOwn(options, 'completion') ? options.completion : undefined;
    requireGraph(completion === undefined || completion === 'strict' || completion === 'bounded', 'unsupported');
    return { scope: view.scope, root: view.location(root.binding), source: single?.id ?? 'local-graph',
      declarations, ...(single ? { declaration: single } : {}), predicateTypes: types,
      ...(schemaVersion === undefined ? {} : { schemaVersion }), valueProfile: profile,
      evaluation: Symbol(operation), operations: freeze([operation]), status: 'completed',
      complete: true, reasons: empty, population, completion: completion ?? 'strict',
      limits: freeze({ maxDeclarations, maxSchemaVersions, maxRelationships, maxIdentityInspections, ...limits }) };
  }

  // Only a refusal by this producer may finish a bounded evaluation early.
  // A view fault (even 'exhausted') must escape unchanged.
  function produce(type, envelope, run) {
    const { completion } = envelope;
    const items = [];
    const stopped = Symbol();
    function work(allowed) {
      if (allowed) return;
      if (completion === 'bounded') throw stopped;
      throw new NamespaceFault('exhausted');
    }
    function admitResult() {
      if (completion === 'bounded') work(items.length < envelope.limits.maxResults);
      else admit(items.length, envelope.limits.maxResults);
    }
    try {
      run(items, work, admitResult);
    } catch (error) {
      if (error !== stopped) throw error;
      envelope.complete = false;
      envelope.reasons = freeze([...new Set([...envelope.reasons, 'limited'])]);
    }
    return collection(view, type, envelope, items);
  }

  function enumerate(options = {}) {
    const { maxResults = 10_000, maxExamined = 100_000, maxIndexLookups = 100_000, predicateType } = options;
    const envelope = begin('relationships', { maxResults: limit(maxResults),
      maxExamined: limit(maxExamined), maxIndexLookups: limit(maxIndexLookups) }, options);
    if (predicateType !== undefined) {
      requireGraph(types.includes(predicateType), 'unsupported');
      envelope.predicateType = predicateType;
    }
    return produce('relationshipSet', envelope, (items, work, admitResult) => {
      const discover = lookup(envelope.limits, work);
      for (const ordinal of discover(undefined, predicateType)) {
        admitResult();
        const origin = freeze({ evaluation: envelope.evaluation, ordinal });
        items.push(freeze({ value: relationships[ordinal], origins: freeze([origin]) }));
      }
    });
  }

  // Only one hop admits self-edges. Sequence and expansion check cycles
  // against each prefix, including the original start.
  function traverse(starts, limits, options, request) {
    const { allowIncompleteStarts = false } = options;
    requireGraph(owner(starts) === view && starts.type === 'bindingSet');
    requireGraph(typeof allowIncompleteStarts === 'boolean');
    requireGraph(starts.envelope.complete || allowIncompleteStarts);
    const sequence = request?.sequence;
    const envelope = begin(sequence ? 'sequence' : request ? 'expand' : 'oneHop', limits, options);
    if (sequence) envelope.sequence = sequence;
    const { maxStarts } = limits;
    const depth = request ? request.depth : 1;
    requireGraph(starts.occurrences.length <= maxStarts, 'exhausted');
    if (request) {
      requireGraph(depth <= limits.maxDepth, 'exhausted');
      envelope.depth = depth;
      envelope.cyclePolicy = request.cyclePolicy;
    }
    // Inherit an existing gap even for empty frontiers.
    envelope.starts = starts;
    envelope.allowIncompleteStarts = allowIncompleteStarts;
    envelope.complete = starts.envelope.complete;
    envelope.reasons = starts.envelope.reasons;
    envelope.direction = 'outgoing';
    return produce('pathSet', envelope, (paths, work, admitResult) =>
      visit(envelope, request, paths, work, admitResult));
  }

  function visit(envelope, request, paths, work, admitResult) {
    const { starts, limits, sequence } = envelope;
    const depth = request?.depth ?? 1;
    if (request) work(starts.occurrences.length <= limits.maxFrontier);
    for (const item of starts.occurrences) view.location(item.value.binding);
    let frontier = starts.occurrences.map((item, ordinal) => ({
      start: item.value, end: item.value, steps: empty, ordinal,
    }));
    const reached = new Set();
    const discover = lookup(limits, work);
    let retained = 0;
    for (let hop = 1; hop <= depth && frontier.length; hop++) {
      const next = [];
      const required = sequence?.[hop - 1];
      const emit = !sequence || hop === depth;
      for (const prefix of frontier) {
        const { start, ordinal } = prefix;
        for (const i of discover(prefix.end)) {
          const relationship = relationships[i];
          // A rejected candidate costs work, but cannot cause a cycle.
          if (required && relationship.declaration !== required) continue;
          const end = relationship.target;
          if (request) {
            if (sameBinding(start, end) || prefix.steps.some(step => sameBinding(step.end, end))) {
              if (request.cyclePolicy === 'error') throw new GraphCycleError();
              continue;
            }
            const id = end.identity.bindingId;
            if (!reached.has(id)) {
              work(reached.size < limits.maxVisitedNodes);
              reached.add(id);
            }
            work(hop <= limits.maxRetainedSteps - retained);
            if (hop < depth) work(next.length < limits.maxFrontier);
            retained += hop;
          }
          if (emit) admitResult();
          const step = freeze({ type: 'step', start: prefix.end, end, relationship,
            orientation: 'forward', interpretation: 'asserted', predicate: relationship.predicate });
          const steps = freeze([...prefix.steps, step]);
          if (hop < depth) next.push({ start, end, steps, ordinal });
          if (!emit) continue;
          const value = freeze({ type: 'path', start, end, steps, depth: hop });
          const origin = freeze({ evaluation: envelope.evaluation, ordinal,
            contributors: starts.occurrences[ordinal].origins });
          paths.push(freeze({ value, origins: freeze([origin]) }));
        }
      }
      frontier = next;
    }
  }

  function hopLimits({ maxStarts = 10_000, maxExamined = 100_000, maxIndexLookups = 100_000, maxResults = 10_000 }) {
    return { maxStarts: limit(maxStarts), maxExamined: limit(maxExamined),
      maxIndexLookups: limit(maxIndexLookups), maxResults: limit(maxResults) };
  }

  function oneHop(starts, options = {}) {
    return traverse(starts, hopLimits(options), options);
  }

  function walk(starts, options, depth, indices) {
    const { cyclePolicy = 'omit', maxDepth = 32, maxFrontier = 10_000,
      maxVisitedNodes = 10_000, maxRetainedSteps = 100_000 } = options;
    requireGraph(cyclePolicy === 'omit' || cyclePolicy === 'error', 'unsupported');
    const limits = { ...hopLimits(options), maxDepth: limit(maxDepth),
      maxFrontier: limit(maxFrontier), maxVisitedNodes: limit(maxVisitedNodes),
      maxRetainedSteps: limit(maxRetainedSteps) };
    const request = { depth, cyclePolicy };
    if (indices) {
      // Bound the request before reading any choice. A declaration's name
      // and version need not uniquely identify it within this graph.
      requireGraph(depth <= limits.maxDepth, 'exhausted');
      const route = [];
      for (let i = 0; i < depth; i++) {
        requireGraph(Object.hasOwn(indices, i), 'invalid-mapping');
        const index = indices[i];
        requireGraph(Number.isSafeInteger(index) && index >= 0 && index < declarations.length,
          'invalid-mapping');
        route.push(declarations[index]);
      }
      request.sequence = freeze(route);
    }
    return traverse(starts, limits, options, request);
  }

  function expand(starts, options) {
    const depth = limit(options.depth);
    if (depth === 0) throw new RangeError('Expansion depth must be positive');
    return walk(starts, options, depth);
  }

  function sequence(starts, options) {
    const indices = options?.declarationIndices;
    requireGraph(Array.isArray(indices), 'invalid-mapping');
    const depth = indices.length;
    requireGraph(depth > 0, 'invalid-mapping');
    return walk(starts, options, depth, indices);
  }

  return freeze({ enumerate, oneHop, expand, sequence });
}

// Structured, terminal "where predicate == literal select ." over a supplied
// Relationship Set. No implicit traversal or change to the Query v1 grammar.
export const RELATIONSHIP_QUERY = 'sansa.graph.relationship-equality.v1';

export function queryRelationships(input, { equals, maxInputs = 10_000, maxResults = 10_000 }) {
  const view = owner(input);
  requireGraph(view && input.type === 'relationshipSet');
  requireGraph(view.capabilities.includes('query'), 'unsupported');
  const literal = predicateValue(equals, input.envelope.predicateTypes);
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
    const origin = freeze({ evaluation, ordinal, source: item.origins[0], contributors: item.origins });
    items.push(freeze({ value: freeze({ candidate, selected: candidate }), origins: freeze([origin]) }));
  }
  // A subgraph may have been projected from a reordered Path Query.
  const { inputOrder, querySource, indices, ...upstream } = input.envelope;
  const envelope = { ...upstream, inputEnvelope: input.envelope, evaluation, query: RELATIONSHIP_QUERY, equals: literal,
    queryLimits: freeze({ maxInputs, maxResults }), inputEvaluation: input.envelope.evaluation,
    operations: freeze([...input.envelope.operations, 'relationshipQuery']) };
  return { ok: true, value: collection(view, 'relationshipResultSet', envelope, items) };
}

// A separately versioned subset of Graph Query. Only the outer Path clauses
// are new. Query v1 parses and evaluates the member comparison at each end.
export const PATH_QUERY = 'sansa.graph.path-end-equality.v1';
export const PATH_ORDER_QUERY = 'sansa.graph.path-depth-order.v1';

export const PATH_DEPTH_PROJECTION = 'sansa.graph.path-depth-projection.v1';

function compileDepthProjection(source) {
  // Only the Path clauses and computed depth belong to Graph. Query v1
  // resolves the endpoint fields, including missing and multivalued scalars.
  const match = /^\s*from\s+paths\s+where\s+end\.depth\s*>\s*(0|[1-9][0-9]*)\s+order\s+by\s+depth\s+select\s*\{\s*location\s*=\s*end\.name\s+oceanDepth\s*=\s*end\.depth\s+depth\s*=\s*depth\s*\}\s*$/.exec(source);
  requireGraph(match && Number.isSafeInteger(Number(match[1])), 'unsupported');
  const filter = parseQuery('from ? where .depth > ' + match[1] + ' select .');
  requireGraph(filter.ok, 'unsupported');
  return { id: PATH_DEPTH_PROJECTION, filter: filter.query };
}

function compilePathQuery(source) {
  const ordered = /^\s*from\s+paths\s+order\s+by\s+depth(?:\s+(asc|desc))?\s+select\s+\.\s*$/.exec(source);
  if (ordered) return { id: PATH_ORDER_QUERY, descending: ordered[1] === 'desc' };
  const match = /^\s*from\s+paths\s+where\s+end\.([A-Za-z_][A-Za-z0-9_]*)\s*==\s*("(?:[^"\\\r\n]|\\.)*")\s+order\s+by\s+depth\s+select\s+\.\s*$/.exec(source);
  requireGraph(match, 'unsupported');
  const parsed = parseQuery('from ? where .' + match[1] + ' == ' + match[2] + ' select .');
  requireGraph(parsed.ok && parsed.query.where.ast.right?.kind === 'string', 'unsupported');
  return { id: PATH_QUERY, filter: parsed.query, descending: false };
}

function pathInput(input, type, maxInputs, maxResults, allowDistinct = false) {
  const view = owner(input);
  requireGraph(view && (input.type === type || (allowDistinct && input.type === 'distinctPathSet')));
  requireGraph(input.occurrences.length <= limit(maxInputs), 'exhausted');
  limit(maxResults);
  view.location(view.namespace.root);
  return view;
}

export function queryPaths(input, source, options = {}) {
  return runPathQuery(input, source, compilePathQuery, options);
}

export function projectPathDepths(input, source, options = {}) {
  return runPathQuery(input, source, compileDepthProjection, options);
}

function runPathQuery(input, source, compile, { inputOrder, maxInputs = 10_000, maxResults = 10_000 } = {}) {
  const view = pathInput(input, 'pathSet', maxInputs, maxResults);
  requireGraph(view.capabilities.includes('query'), 'unsupported');
  requireGraph(typeof source === 'string' && source.length <= 4096, 'unsupported');
  const query = compile(source);
  function evaluateAtEnd(expression, candidate) {
    return evaluateQuery(expression, view.namespace, {
      resolve: { contextualRoot: candidate.end.binding, maxBindings: 2 },
      valueSemantics: input.envelope.valueProfile,
    });
  }
  const size = input.occurrences.length;
  // A supplied permutation defines the Query input positions. Copy and
  // validate it before evaluating any endpoint, including on empty inputs.
  const order = [];
  if (inputOrder !== undefined) {
    requireGraph(Array.isArray(inputOrder) && inputOrder.length === size);
    const seen = new Set();
    for (let i = 0; i < size; i++) {
      const index = inputOrder[i];
      requireGraph(Number.isSafeInteger(index) && index >= 0 && index < size && !seen.has(index));
      seen.add(index);
      order.push(index);
    }
    view.location(view.namespace.root);
  }
  const evaluation = Symbol('pathQuery');
  const items = [];
  for (let ordinal = 0; ordinal < size; ordinal++) {
    const item = input.occurrences[order[ordinal] ?? ordinal];
    const candidate = item.value;
    if (query.filter) {
      const result = evaluateAtEnd(query.filter, candidate);
      if (!result.ok) return { ok: false, errors: result.errors };
      if (!result.results.length) continue;
    }
    admit(items.length, maxResults);
    const origin = freeze({ evaluation, ordinal, source: item.origins[0] });
    items.push(freeze({ value: freeze({ candidate, selected: candidate }), origins: freeze([origin]) }));
  }
  const direction = query.descending ? -1 : 1;
  items.sort((a, b) => direction * (a.value.candidate.depth - b.value.candidate.depth) ||
    a.origins[0].ordinal - b.origins[0].ordinal);
  view.location(view.namespace.root);
  if (query.id === PATH_DEPTH_PROJECTION) {
    // Project only admitted rows, in final order. Keep the Path as candidate
    // and expose no partial result if a later scalar read fails.
    let previousDepth;
    let projection;
    for (const [i, row] of items.entries()) {
      const { candidate } = row.value;
      // Equal hop counts are adjacent. Only an internally computed count
      // enters the literal, so Query can attach all three field descriptors.
      if (candidate.depth !== previousDepth) {
        const parsed = parseQuery('from ? select { location = .name oceanDepth = .depth depth = ' + candidate.depth + ' }');
        requireGraph(parsed.ok, 'unsupported');
        projection = parsed.query;
        previousDepth = candidate.depth;
      }
      const result = evaluateAtEnd(projection, candidate);
      if (!result.ok) return { ok: false, errors: result.errors };
      // Keep the fresh Query object and its non-enumerable metadata.
      // Expose the Graph hop count as a number alongside its exact lexeme.
      const selected = result.results[0].value;
      selected.value.depth = candidate.depth;
      freeze(selected.value);
      freeze(selected);
      items[i] = freeze({ value: freeze({ candidate, selected }), origins: row.origins });
    }
    view.location(view.namespace.root);
  }
  // Extracted paths can carry a permutation for an earlier, larger input.
  const { inputOrder: previousOrder, indices, ...upstream } = input.envelope;
  const envelope = { ...upstream, inputEnvelope: input.envelope, evaluation, query: query.id, querySource: source,
    inputEvaluation: input.envelope.evaluation, queryLimits: freeze({ maxInputs, maxResults }),
    ...(inputOrder === undefined ? {} : { inputOrder: freeze(order) }),
    operations: freeze([...input.envelope.operations, 'pathQuery']) };
  const type = query.id === PATH_DEPTH_PROJECTION ? 'pathProjectionSet' : 'pathResultSet';
  return { ok: true, value: collection(view, type, envelope, items) };
}

export function extractPaths(input, { indices, maxInputs = 10_000, maxResults = 10_000 } = {}) {
  const view = pathInput(input, 'pathResultSet', maxInputs, maxResults);
  requireGraph(indices === undefined || Array.isArray(indices));
  const size = indices === undefined ? input.occurrences.length : indices.length;
  // An index list can be larger than the input. Refuse before reading entries.
  if (size > maxResults) admit(maxResults, maxResults);
  const selection = [];
  const items = [];
  for (let ordinal = 0; ordinal < size; ordinal++) {
    const index = indices === undefined ? ordinal : indices[ordinal];
    requireGraph(Number.isSafeInteger(index) && index >= 0 && index < input.occurrences.length);
    if (indices !== undefined) selection.push(index);
    const item = input.occurrences[index];
    const queryOrigin = item.origins[0];
    const origin = freeze({ ...queryOrigin.source, queryOrigin });
    items.push(freeze({ value: item.value.selected, origins: freeze([origin]) }));
  }
  if (indices !== undefined) view.location(view.namespace.root);
  return collection(view, 'pathSet', { ...input.envelope,
    ...(indices === undefined ? {} : { indices: freeze(selection) }),
    extractionLimits: freeze({ maxInputs, maxResults }),
    operations: freeze([...input.envelope.operations, 'extractPaths']) }, items);
}

// A Path Set comes from one traversal. In this directed profile each
// Relationship is interned by the graph, with one forward, asserted Step
// interpretation and a fixed typed predicate. A Step object itself is new
// on every visit, so it cannot key repeated starts.
export function distinctPaths(input, { maxInputs = 10_000, maxResults = 10_000,
  maxSteps = 100_000, maxContributors = 10_000 } = {}) {
  const view = pathInput(input, 'pathSet', maxInputs, maxResults, true);
  let stepsLeft = limit(maxSteps);
  let originsLeft = limit(maxContributors);
  const roots = new Map();
  const items = [];
  for (const [pathOrdinal, item] of input.occurrences.entries()) {
    const path = item.value;
    requireGraph(item.origins.length <= originsLeft, 'exhausted');
    originsLeft -= item.origins.length;
    if (input.type === 'distinctPathSet') {
      // Already grouped. Reuse the frozen representative and its provenance.
      admit(items.length, maxResults);
      items.push(item);
      continue;
    }
    requireGraph(path.steps.length <= stepsLeft, 'exhausted');
    stepsLeft -= path.steps.length;
    const start = path.start.identity.bindingId;
    if (!roots.has(start)) roots.set(start, { children: new Map() });
    let node = roots.get(start);
    for (const step of path.steps) {
      const edges = node.children;
      if (!edges.has(step.relationship)) {
        // A new prefix cannot end at an existing representative.
        if (items.length === maxResults) admit(items.length, maxResults);
        edges.set(step.relationship, { children: new Map() });
      }
      node = edges.get(step.relationship);
    }
    if (!node.member) {
      admit(items.length, maxResults);
      node.member = { value: path, origins: [] };
      items.push(node.member);
    }
    const source = item.origins[0];
    node.member.origins.push(freeze({ ...source, source, path, pathOrdinal }));
  }
  for (const item of items) {
    freeze(item.origins);
    freeze(item);
  }
  return collection(view, 'distinctPathSet', { ...input.envelope,
    distinctLimits: freeze({ maxInputs, maxResults, maxSteps, maxContributors }),
    operations: freeze([...input.envelope.operations, 'distinctPaths']) }, items);
}

export function endpoints(input, { maxInputs = 10_000, maxResults = 10_000 } = {}) {
  const view = pathInput(input, 'pathSet', maxInputs, maxResults, true);
  const items = [];
  for (const item of input.occurrences) {
    admit(items.length, maxResults);
    if (input.type === 'distinctPathSet') {
      items.push(freeze({ value: item.value.end, origins: item.origins }));
      continue;
    }
    // Several paths from the same start can end at the same binding.
    const origin = freeze({ ...item.origins[0], source: item.origins[0], path: item.value });
    items.push(freeze({ value: item.value.end, origins: freeze([origin]) }));
  }
  return collection(view, 'bindingSet', { ...input.envelope,
    endpointLimits: freeze({ maxInputs, maxResults }),
    operations: freeze([...input.envelope.operations, 'endpoints']) }, items);
}

export function subgraph(input, { maxInputs = 10_000, maxResults = 10_000,
  maxContributors = 210_000 } = {}) {
  const view = pathInput(input, 'pathSet', maxInputs, maxResults);
  limit(maxContributors);
  const nodes = new Map();
  const relationships = new Map();
  let contributions = 0;

  function visit(groups, key, value, item, pathOrdinal, position) {
    requireGraph(contributions < maxContributors, 'exhausted');
    contributions++;
    let member = groups.get(key);
    if (!member) {
      admit(nodes.size + relationships.size, maxResults);
      member = { value, origins: [] };
      groups.set(key, member);
    }
    const source = item.origins[0];
    member.origins.push(freeze({ ...source, source, path: item.value, pathOrdinal, position }));
  }

  for (const [ordinal, item] of input.occurrences.entries()) {
    const { start, steps } = item.value;
    visit(nodes, start.identity.bindingId, start, item, ordinal, 0);
    for (const [index, step] of steps.entries()) {
      // Compilation allocates one Relationship per declaration and evidence
      // binding. Every Step in this Path Set references that exact object.
      visit(relationships, step.relationship, step.relationship, item, ordinal, index + 1);
      visit(nodes, step.end.identity.bindingId, step.end, item, ordinal, index + 1);
    }
  }
  const envelope = freeze({ ...input.envelope,
    operations: freeze([...input.envelope.operations, 'subgraph']),
    subgraphLimits: freeze({ maxInputs, maxResults, maxContributors }) });
  function members(type, groups) {
    return collection(view, type, envelope, Array.from(groups.values(), ({ value, origins }) =>
      freeze({ value, origins: freeze(origins) })));
  }
  return freeze({ type: 'subgraph', envelope, nodes: members('bindingSet', nodes),
    relationships: members('relationshipSet', relationships) });
}
