// Trusted adapter for the experimental standalone CTS. No fixture or expected-output imports.
import assert from 'node:assert/strict';
import { createLocalGraph, queryRelationships, queryPaths, extractPaths, endpoints } from '@altopelago/sansa/graph';
import { openLocalView, NamespaceFault } from '@altopelago/sansa/namespaces';
import { resolveValues, queryValues, detachLocalValues, selectedBindings, distinctBindings, countValues, sameBinding }
  from '@altopelago/sansa/semantic-values';

function snapshot(people, capabilities, predicates) {
  const locations = new Map();
  function add(address, fields) {
    const binding = Object.freeze({ address, ...fields });
    locations.set(binding, { bindingId: String(locations.size), canonicalAddress: address });
    return binding;
  }
  const rows = people.map(({ name, id }, index) => {
    const path = '$.people[' + index + ']';
    const field = add(path + '.name', { name: 'name', value: name, semanticType: 'string' });
    return add(path, { index, id, children: Object.freeze([field]) });
  });
  const list = add('$.people', { name: 'people', children: Object.freeze(rows) });
  const children = [list];
  if (predicates) {
    const edges = predicates.map(({ type, value, id }, index) =>
      add('$.edges[' + index + ']', { index, id, semanticType: type, value }));
    children.push(add('$.edges', { name: 'edges', children: Object.freeze(edges) }));
  }
  const root = add('$', { children: Object.freeze(children) });
  return {
    scope: {
      namespaceId: 'local', snapshotId: crypto.randomUUID(),
      selection: { definition: { id: 'people', version: '1' }, exposureRef: 'ordinary',
        root: { kind: 'fresh' }, mounts: {}, profiles: { valueSemantics: 'aeon.value.default.v1' } },
    },
    capabilities, location: b => locations.get(b),
    namespace: { root, value: b => b.value, semanticType: b => b.semanticType,
      ...(capabilities.includes('structural-identity') ? { identity: b => b.id } : {}) },
  };
}

function read(result) {
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.equal(result.value.envelope.status, 'completed');
  return result.value;
}

async function namespace(view, input) {
  const resolve = path => read(resolveValues(view, path));
  const rows = resolve(input.address);
  const absent = resolve(input.missing);
  const fields = resolve('$.people.*.name');
  const binding = ({ value }) => ({
    address: value.canonicalAddress, value: view.namespace.value(value.binding),
  });
  const result = {
    resolved: rows.occurrences.map(binding), missing: absent.occurrences.map(binding),
    names: fields.occurrences.map(item => binding(item).value),
    complete: [rows, absent, fields].every(set => set.envelope.complete),
    close: [],
  };
  for (let i = 0; i < 2; i++) {
    await view.close();
    result.close.push('ok');
  }
  try { resolveValues(view, input.address); }
  catch (error) {
    assert(error instanceof NamespaceFault);
    return { ...result, afterClose: error.code };
  }
  assert.fail('Closed view still navigable');
}

function enumerate(view, input) {
  assert.equal(input.operation, 'enumerate');
  const rows = resolveValues(view, '$.people.*', input.limit);
  if (!rows.ok) {
    assert(!Object.hasOwn(rows, 'value'));
    assert.equal(rows.errors.length, 1);
    const [error] = rows.errors;
    assert.equal(error.code, 'SANSA_RESOLVE_BINDING_LIMIT_EXCEEDED');
    assert.equal(error.limit, input.limit.maxBindings);
    return { used: error.observed - 1, refused: error.observed, error: 'exhausted' };
  }
  const set = read(rows);
  const names = set.occurrences.map(({ value }) => {
    const fields = read(resolveValues(view, value.canonicalAddress + '.name'));
    assert.equal(fields.occurrences.length, 1);
    return view.namespace.value(fields.occurrences[0].value.binding);
  });
  return { used: set.occurrences.length, refused: null, complete: set.envelope.complete, result: names };
}

function count(set, input) {
  assert.equal(input.operation, 'count');
  try {
    const result = countValues(set, input.limit);
    return { used: result.value, refused: null, complete: result.envelope.complete, result: result.value };
  } catch (error) {
    assert(error instanceof NamespaceFault && error.code === 'exhausted');
    assert.deepEqual(Object.keys(error).sort(), ['code', 'name', 'refused', 'used']);
    return { used: error.used, refused: error.refused, error: error.code };
  }
}

function projection(view, set, input, limits) {
  const records = set.occurrences.map(({ value, origins }, i) => {
    assert.equal(value.selected.type, 'bindingSet');
    assert.equal(value.selected.envelope.complete, set.envelope.complete);
    for (const earlier of set.occurrences.slice(0, i)) assert(!sameBinding(earlier.value.candidate, value.candidate));
    return {
      ordinal: origins[0].ordinal, candidate: value.candidate.canonicalAddress,
      selected: value.selected.occurrences.map(({ value: field }) => ({
        address: field.canonicalAddress, type: view.namespace.semanticType(field.binding),
        value: view.namespace.value(field.binding),
      })),
    };
  });
  const total = countValues(set, limits);
  const repeated = selectedBindings(set, input.repeat, limits);
  const groups = distinctBindings(repeated, limits);
  const distinct = groups.occurrences.map(({ value, origins }) => ({
    address: value.canonicalAddress,
    contributors: origins.map(origin => {
      const source = set.occurrences[input.repeat[origin.ordinal]].value.selected.occurrences[0];
      assert(sameBinding(value, source.value));
      assert.deepEqual(origin.source, source.origins[0]);
      assert.equal(origin.evaluation, repeated.envelope.evaluation);
      return origin.ordinal;
    }),
  }));
  return { records, count: total.value, distinct,
    complete: [set, total, repeated, groups].every(item => item.envelope.complete) };
}

const graphDomains = new Map([
  ['G0', ['string']], ['G0a', ['symbol']], ['G0b', ['toggle']], ['G0c', ['string', 'symbol']],
]);

export async function run(input) {
  if (input.case === 'S1') {
    if (!input.limit) return observePaths(input, process.env.SANSA_LOCAL_EXPLICIT === '1');
    assert.equal(input.operation, 'expand');
    assert(input.limit && Object.hasOwn(input.limit, 'maxResults'));
    return expansionBudget(input);
  }
  const graphCase = graphDomains.has(input.case);
  assert(graphCase || ['N0', 'V0'].includes(input.case), 'Unsupported standalone claim ' + input.case);
  const explicit = process.env.SANSA_LOCAL_EXPLICIT === '1';
  const transformLimits = explicit ? { maxInputs: 10_000, maxResults: 10_000 } : undefined;
  const capabilities = { N0: ['resolve'], V0: ['query'], G0: ['resolve', 'query', 'graph-step'] };
  const prepared = snapshot(input.people, capabilities[graphCase ? 'G0' : input.case], input.predicates);
  const opened = await openLocalView(prepared, explicit ? { maxChecks: 100_000 } : undefined);
  assert.equal(opened.ok, true, opened.code);
  const { view } = opened;
  try {
    if (graphCase) return graphObservation(view, input, explicit, transformLimits);
    if (input.case === 'N0') return input.limit ? enumerate(view, input) : await namespace(view, input);
    const set = read(queryValues(view, input.query));
    if (input.limit) return count(set, input);
    return projection(view, set, input, transformLimits);
  } finally {
    await view.close();
  }
}

function graphObservation(view, input, explicit, transformLimits) {
  const people = read(queryValues(view, 'from $.people.* select .'));
  const starts = input.case === 'G0c' ? undefined : selectedBindings(people, input.starts, transformLimits);
  const assertions = input.predicates.map((predicate, i) => ({
    source: '$.people[0]', target: '$.people[1]', predicate, evidence: '$.edges[' + i + ']',
  }));
  const graph = createLocalGraph(view, { id: 'people', version: input.case, assertions,
    predicateTypes: graphDomains.get(input.case) },
    explicit ? { maxRelationships: 10_000 } : undefined);
  const budget = explicit ? { maxResults: 10_000, maxStarts: 10_000, maxExamined: 100_000 } : undefined;
  if (input.limit) {
    assert.equal(input.operation, 'one-hop');
    try {
      const paths = graph.oneHop(starts, input.limit);
      return { used: paths.occurrences.length, refused: null, complete: paths.envelope.complete,
        result: paths.occurrences.map(item => item.origins[0].ordinal) };
    } catch (error) {
      assert(error instanceof NamespaceFault && error.code === 'exhausted');
      assert.deepEqual(Object.keys(error).sort(), ['code', 'name', 'refused', 'used']);
      return { used: error.used, refused: error.refused, error: error.code };
    }
  }

  const all = graph.enumerate(explicit ? { maxResults: 10_000, maxExamined: 100_000 } : undefined);
  const relationships = all.occurrences.map(({ value }, i) => {
    assert(sameBinding(value.source, people.occurrences[0].value.candidate));
    assert(sameBinding(value.target, people.occurrences[1].value.candidate));
    assert.equal(value.evidence.canonicalAddress, assertions[i].evidence);
    assert.equal(view.namespace.value(value.evidence.binding), value.predicate.value);
    assert.equal(view.namespace.semanticType(value.evidence.binding), value.predicate.type);
    return value.predicate;
  });
  if (input.case === 'G0c') {
    if (!input.equals) return { relationships, complete: all.envelope.complete };
    const request = { equals: input.equals, ...transformLimits };
    const unrestricted = queryRelationships(all, request);
    assert.equal(unrestricted.ok, false);
    assert.deepEqual(Object.keys(unrestricted).sort(), ['error', 'ok']);
    const subset = graph.enumerate({ predicateType: input.equals.type, ...(explicit ? { maxResults: 10_000, maxExamined: 100_000 } : {}) });
    const matches = queryRelationships(subset, request);
    assert(matches.ok && matches.value.envelope.complete && all.envelope.complete);
    const narrowed = matches.value.occurrences.map(({ value, origins }) => {
      assert.equal(value.candidate, value.selected);
      const index = origins[0].source.ordinal;
      assert.equal(all.occurrences[index].value, value.selected);
      return index;
    });
    return { relationships, unrestricted: { error: unrestricted.error }, narrowed };
  }
  const result = graph.oneHop(starts, budget);
  const paths = result.occurrences.map(({ value, origins }) => {
    const ordinal = origins[0].ordinal;
    assert.equal(value.depth, 1);
    assert.equal(value.steps.length, 1);
    const [step] = value.steps;
    const edge = all.occurrences.findIndex(item => item.value === step.relationship);
    assert(edge >= 0);
    assert(sameBinding(value.start, starts.occurrences[ordinal].value));
    assert(sameBinding(step.start, value.start) && sameBinding(step.start, step.relationship.source));
    assert(sameBinding(step.end, value.end) && sameBinding(step.end, step.relationship.target));
    assert.equal(step.interpretation, 'asserted');
    assert.deepEqual(step.predicate, step.relationship.predicate);
    assert.deepEqual(origins[0].contributors, starts.occurrences[ordinal].origins);
    return { ordinal, edge, orientation: step.orientation, end: value.end.canonicalAddress };
  });
  return { relationships, paths, complete: all.envelope.complete && result.envelope.complete };
}

function child(parent, id) {
  assert(typeof id === 'string' && /^[A-Za-z0-9_-]+$/.test(id));
  return parent + '.\\' + id + '\\';
}

// Return actual traversal observations for prefix tests. This is not a
// replacement for the full semantic S1 adapter result.
export async function observeExpansion(input, explicit = false) {
  return withExpansion(input, explicit);
}

async function withExpansion(input, explicit, visit, open = openLocalView) {
  const edges = input.edges.map(({ id }) => ({ id, ...input.predicate }));
  const capabilities = ['resolve', 'structural-identity', 'graph-step'];
  if (visit) capabilities.push('query');
  const prepared = snapshot(input.people, capabilities, edges);
  const opened = await open(prepared, explicit ? { maxChecks: 100_000 } : undefined);
  assert.equal(opened.ok, true, opened.code);
  const { view } = opened;
  try {
    const starts = read(resolveValues(view, input.selector, explicit ? { maxIdentityInspections: 10_000 } : {}));
    assert.equal(starts.occurrences.length, 1);
    const assertions = input.edges.map(({ source, target, id }) => ({
      source: child('$.people', source), target: child('$.people', target),
      evidence: child('$.edges', id), predicate: input.predicate,
    }));
    const graph = createLocalGraph(view, {
      id: 'people', version: 'S1', predicateTypes: ['symbol'], mapping: 'local-identity-v1', assertions,
    }, explicit ? { maxRelationships: 10_000, maxIdentityInspections: 10_000 } : undefined);
    const bounds = explicit ? { cyclePolicy: 'omit', maxStarts: 10_000, maxExamined: 100_000,
      maxDepth: 32, maxVisitedNodes: 10_000, maxRetainedSteps: 100_000, maxFrontier: 10_000,
      maxResults: 10_000 } : {};
    const result = graph.expand(starts, { depth: input.depth, ...bounds, ...input.limit });
    const paths = result.occurrences.map(({ value, origins }) => {
      assert.equal(value.depth, value.steps.length);
      assert.equal(origins[0].ordinal, 0);
      assert(sameBinding(value.start, starts.occurrences[0].value));
      let current = value.start;
      const evidence = value.steps.map(step => {
        assert(sameBinding(current, step.start) && sameBinding(step.start, step.relationship.source));
        assert(sameBinding(step.end, step.relationship.target));
        assert.equal(step.orientation, 'forward');
        assert.deepEqual(step.predicate, input.predicate);
        current = step.end;
        return step.relationship.evidence;
      });
      assert(sameBinding(value.end, current));
      return {
        ids: evidence.map(item => view.namespace.identity(item.binding)),
        evidence: evidence.map(item => item.canonicalAddress),
        depth: value.depth, end: value.end.canonicalAddress,
      };
    });
    const observation = { start: starts.occurrences[0].value.canonicalAddress, paths,
      snapshot: result.envelope.scope.snapshotId, complete: result.envelope.complete };
    return visit ? visit(view, result, observation) : observation;
  } finally {
    await view.close();
  }
}

async function expansionBudget(input) {
  try {
    const observed = await observeExpansion(input);
    return { used: observed.paths.length, refused: null, complete: observed.complete,
      result: observed.paths.map(path => path.ids) };
  } catch (error) {
    assert(error instanceof NamespaceFault && error.code === 'exhausted');
    assert.deepEqual(Object.keys(error).sort(), ['code', 'name', 'refused', 'used']);
    return { used: error.used, refused: error.refused, error: error.code };
  }
}

function projectPaths(input, explicit, { open, capture }) {
  const limits = explicit ? { maxInputs: 10_000, maxResults: 10_000 } : undefined;
  return withExpansion(input, explicit, (view, paths, expanded) => {
    const records = read(queryPaths(paths, input.query, { ...limits, inputOrder: input.queryOrder }));
    const selected = extractPaths(records, limits);
    const ends = endpoints(selected, limits);
    const complete = [paths, records, selected, ends].every(set => set.envelope.complete);
    const matches = ends.occurrences.map(({ value, origins }, i) => {
      const record = records.occurrences[i];
      const path = selected.occurrences[i].value;
      const origin = record.origins[0];
      assert.equal(path, record.value.selected);
      assert.equal(path, record.value.candidate);
      assert.equal(path, paths.occurrences[input.queryOrder?.[origin.ordinal] ?? origin.ordinal].value);
      assert.equal(origins[0].queryOrigin, origin);
      assert(sameBinding(value, path.end));
      return { ordinal: origin.ordinal, depth: path.depth, end: value.canonicalAddress,
        evidence: path.steps.map(step => step.relationship.evidence.canonicalAddress) };
    });
    const ids = expanded.paths.map(path => path.ids);
    if (input.queryOrder) return { paths: ids, selected: matches, complete };

    assert.equal(matches.length, 1);
    const { ordinal, ...details } = matches[0];
    const end = ends.occurrences[0].value;
    const names = read(queryValues(view, 'from ? select .name', { resolve: { contextualRoot: end.binding } }));
    assert(sameBinding(names.occurrences[0].value.candidate, end));
    const copy = capture(names, explicit ? { maxUnits: 10_000 } : undefined);
    return { snapshot: expanded.snapshot, copy,
      observed: { start: expanded.start, paths: ids, selected: [ordinal], ...details, complete } };
  }, open);
}

function detachedName(copy) {
  assert.equal(copy.mode, 'values');
  assert.equal(copy.records.length, 1);
  const { selected } = copy.records[0];
  assert.equal(selected.type, 'bindingSet');
  assert.equal(selected.items.length, 1);
  const [name] = selected.items;
  assert(!Object.hasOwn(name, 'location'));
  return { type: name.semanticType, value: name.value, complete: copy.envelope.complete };
}

const localEntry = { open: openLocalView, capture: detachLocalValues };

export async function observePaths(input, explicit, entry = localEntry) {
  const before = await projectPaths(input, explicit, entry);
  if (input.queryOrder) return before;
  const people = input.peopleOrder.map(i => ({ ...input.people[i] }));
  if (input.rename) people.find(person => person.id === input.rename.id).name = input.rename.name;
  const after = await projectPaths({ ...input, people, query: input.afterQuery ?? input.query,
    edges: input.edgeOrder.map(i => input.edges[i]) }, explicit, entry);
  // Both views have closed. Read the original copy only after the second evaluation.
  return { before: before.observed, after: after.observed,
    distinctSnapshots: before.snapshot !== after.snapshot, detachedAfterClose: detachedName(before.copy),
    ...(input.rename ? { reopened: detachedName(after.copy) } : {}) };
}
