import test from 'node:test';
import assert from 'node:assert/strict';
import { openLocalView, createNamespace, openView } from '@altopelago/sansa/namespaces';
import { resolveValues, queryValues, selectedBindings, countValues, distinctBindings, sameBinding }
  from '@altopelago/sansa/semantic-values';
import { createLocalGraph, GraphCycleError, queryPaths, extractPaths, endpoints } from '@altopelago/sansa/graph';

const selector = (id, parent = 'people') => '$.' + parent + '.\\' + id + '\\';
const start = selector('alice');
const chain = [['e1', 'alice', 'bob'], ['e2', 'bob', 'carol']];
const names = ['alice', 'bob', 'carol'];

async function fixture(t, people = names, edges = chain, structural = true) {
  const list = (name, keys) => ({
    name, address: '$.' + name,
    children: keys.map((id, index) => {
      const address = '$.' + name + '[' + index + ']';
      return { id, index, address, children: [
        { address: address + '.name', name: 'name', semanticType: 'string', value: id },
      ] };
    }),
  });
  const root = { address: '$', children: [list('people', people), list('edges', edges.map(row => row[0]))] };
  let reads = 0;
  const prepared = {
    scope: { namespaceId: 'local', snapshotId: crypto.randomUUID(), selection: {
      definition: { id: 'test', version: '1' }, root: { kind: 'fresh' },
      mounts: {}, profiles: {}, exposureRef: 'ordinary',
    } },
    capabilities: ['resolve', 'query', 'graph-step', ...(structural ? ['structural-identity'] : [])],
    namespace: { root, identity(b) { reads++; return b.id; } },
    location: binding => ({ bindingId: binding.address, canonicalAddress: binding.address }),
  };
  const opened = await openLocalView(prepared);
  assert(opened.ok);
  const { view } = opened;
  t.after(() => view.close());
  const declaration = {
    id: 'people', version: '1', mapping: 'local-identity-v1', predicateTypes: ['symbol'],
    assertions: edges.map(([id, source, target]) => ({
      source: selector(source), target: selector(target), evidence: selector(id, 'edges'),
      predicate: { type: 'symbol', value: 'knows' },
    })),
  };
  return { view, declaration, prepared, lookup: options => createLocalGraph(view, declaration, options),
    reads: () => reads, starts: () => resolveValues(view, start).value };
}

const ids = paths => paths.occurrences.map(item =>
  item.value.steps.map(step => step.relationship.evidence.binding.id));

test('rebind endpoints and evidence after sibling reorder without reusing old starts', async t => {
  const first = await fixture(t);
  const second = await fixture(t, ['carol', 'alice', 'bob'], [...chain].reverse());
  const starts = first.starts();
  const before = first.lookup().expand(starts, { depth: 2 });
  const graph = second.lookup();
  assert.throws(() => graph.expand(starts, { depth: 2 }), { code: 'incompatible' });
  const after = graph.expand(second.starts(), { depth: 2 });
  assert.deepEqual(ids(before), [['e1'], ['e1', 'e2']]);
  assert.deepEqual(ids(after), ids(before));
  const a = before.occurrences[1].value;
  const b = after.occurrences[1].value;
  assert.equal(a.end.canonicalAddress, '$.people[2]');
  assert.equal(b.end.canonicalAddress, '$.people[0]');
  assert.equal(b.start.canonicalAddress, '$.people[1]');
  assert.equal(b.steps[0].relationship.selectors.source, start);
  assert.deepEqual(b.steps.map(s => s.relationship.evidence.canonicalAddress), ['$.edges[1]', '$.edges[0]']);
  assert(!sameBinding(a.end, b.end));
  assert.equal(after.envelope.depth, 2);
  assert.equal(after.envelope.limits.maxDepth, 32);
  await second.view.close();
  assert.throws(() => graph.expand(after.envelope.starts, { depth: 2 }), { code: 'unavailable' });
  assert.throws(() => countValues(after), { code: 'unavailable' });
});

test('identity inspection allowance spans evidence and endpoints, including misses and cache reuse', async t => {
  const ok = await fixture(t);
  // Two distinct evidence selectors inspect two children each. Three distinct
  // people inspect three each. The second use of Bob hits the local cache.
  ok.lookup({ maxIdentityInspections: 13 });
  assert.equal(ok.reads(), 13);
  const short = await fixture(t);
  assert.throws(() => short.lookup({ maxIdentityInspections: 12 }), { code: 'exhausted' });
  assert.equal(short.reads(), 12);
  const absent = await fixture(t, ['alice', 'bob', 'other']);
  assert.throws(() => absent.lookup(), { code: 'invalid-mapping' });
  const duplicate = await fixture(t, [...names, 'bob']);
  assert.throws(() => duplicate.lookup(), { code: 'invalid-mapping' });
  const badEvidence = await fixture(t, names, [chain[0], chain[0]]);
  assert.throws(() => badEvidence.lookup(), { code: 'invalid-mapping' });
  const denied = await fixture(t, names, chain, false);
  assert.throws(() => denied.lookup(), { code: 'unsupported' });
  assert.equal(denied.reads(), 0);
  for (const source of ['$.people[0]', '$.*', '$.people.*.\\alice\\']) {
    ok.declaration.assertions[0].source = source;
    assert.throws(() => ok.lookup(), { code: 'invalid-mapping' });
  }
});

test('breadth first order preserves independent routes, repeated starts and prefix-local cycle checks', async t => {
  const f = await fixture(t, names, [...chain, ['e3', 'alice', 'carol'], ['e4', 'carol', 'alice']]);
  const graph = f.lookup();
  const rows = queryValues(f.view, 'from $.people.* select .').value;
  const starts = selectedBindings(rows, [0, 0]);
  const paths = graph.expand(starts, { depth: 3, maxVisitedNodes: 2 });
  assert.deepEqual(ids(paths), [['e1'], ['e3'], ['e1'], ['e3'], ['e1', 'e2'], ['e1', 'e2']]);
  assert.deepEqual(paths.occurrences.map(row => row.origins[0].ordinal), [0, 0, 1, 1, 0, 1]);
  assert.equal(paths.occurrences[4].origins[0].contributors, starts.occurrences[0].origins);
  assert.equal(paths.occurrences[4].value.steps[0], paths.occurrences[0].value.steps[0]);
  assert.throws(() => graph.expand(starts, { depth: 2, cyclePolicy: 'error' }), GraphCycleError);
  assert.throws(() => graph.expand(starts, { depth: 2, maxFrontier: 3 }), { code: 'exhausted' });
  const loop = await fixture(t, names, [['loop', 'alice', 'alice']]);
  const self = loop.lookup();
  assert.equal(countValues(self.oneHop(loop.starts())).value, 1);
  assert.equal(countValues(self.expand(loop.starts(), { depth: 1, maxResults: 0 })).value, 0);
  assert.throws(() => self.expand(loop.starts(), { depth: 1, cyclePolicy: 'error' }), GraphCycleError);
});

test('independent expansion bounds fail atomically and admit exact fit', async t => {
  const f = await fixture(t);
  const graph = f.lookup();
  const starts = f.starts();
  const bounds = { maxDepth: 2, maxExamined: 4, maxStarts: 1, maxVisitedNodes: 2,
    maxFrontier: 1, maxRetainedSteps: 3, maxResults: 2 };
  assert.equal(countValues(graph.expand(starts, { depth: 2, ...bounds })).value, 2);
  for (const [key, value] of Object.entries(bounds)) {
    assert.throws(() => graph.expand(starts, { depth: 2, ...bounds, [key]: value - 1 }),
      { code: 'exhausted' }, key);
    assert.throws(() => graph.expand(starts, { depth: 2, [key]: Infinity }), RangeError);
  }
  assert.throws(() => graph.expand(starts, { depth: 0 }), RangeError);
  assert.throws(() => graph.expand(starts, { depth: 2, cyclePolicy: 'ignore' }), { code: 'unsupported' });
  assert.throws(() => graph.expand(starts, { depth: 2, maxResults: 1 }),
    { code: 'exhausted', used: 1, refused: 2 });
  const empty = graph.expand(resolveValues(f.view, '$.missing').value, { depth: 1, maxFrontier: 0 });
  assert.equal(empty.envelope.complete, true);
  assert.deepEqual(empty.occurrences, []);
});

test('canonical mapping rejects structural selectors before inspecting any child identity', async t => {
  const f = await fixture(t);
  const assertion = { source: '$.people[0]', target: '$.people[1]', evidence: '$.edges[0]',
    predicate: { type: 'string', value: 'knows' } };
  const create = row => createLocalGraph(f.view, { id: 'people', version: '1', assertions: [row] },
    { maxIdentityInspections: 0 });
  for (const key of ['source', 'target', 'evidence']) {
    const selector = f.declaration.assertions[0][key];
    assert.throws(() => create({ ...assertion, [key]: selector }), { code: 'invalid-mapping' });
    assert.equal(f.reads(), 0);
  }
  assert.equal(countValues(create(assertion).enumerate()).value, 1);
  assert.equal(f.reads(), 0);
});

test('ordinary local and explicit views agree but never share starts, even on the same snapshot', async t => {
  const { view: local, prepared, declaration } = await fixture(t);
  const request = {
    selection: prepared.scope.selection, sourcePin: prepared.scope.snapshotId,
    required: prepared.capabilities, assurance: 'ordinary',
  };
  const execution = { schedule: 'prepared', checkActive() {}, charge() { assert.fail('external work'); } };
  const insufficient = createNamespace({ ...prepared,
    capabilities: prepared.capabilities.filter(c => c !== 'query') });
  assert.deepEqual(await openView(insufficient, request, execution), { ok: false, code: 'unsupported' });
  const { view: provider } = await openView(createNamespace(prepared), request, execution);
  t.after(() => provider.close());

  const source = 'from paths where end.name == "carol" order by depth select .';
  function exercise(view) {
    const graph = createLocalGraph(view, declaration);
    const empty = resolveValues(view, '$.missing').value;
    const none = graph.expand(empty, { depth: 2 });
    const records = queryPaths(none, source).value;
    const selected = extractPaths(records);
    const ends = endpoints(selected);
    assert.deepEqual([none.type, records.type, selected.type, ends.type],
      ['pathSet', 'pathResultSet', 'pathSet', 'bindingSet']);
    for (const set of [none, records, selected, ends]) {
      assert.equal(set.envelope.complete, true);
      assert.equal(countValues(set).value, 0);
    }

    const rows = queryValues(view, 'from $.people.* select .').value;
    const starts = selectedBindings(rows, [0, 0]);
    const paths = graph.expand(starts, { depth: 2 });
    const hits = queryPaths(paths, source, { inputOrder: [3, 2, 1, 0] }).value;
    const distinct = distinctBindings(endpoints(extractPaths(hits)));
    assert.equal(countValues(distinct).value, 1);
    const [{ value, origins }] = distinct.occurrences;
    assert.deepEqual(origins.map(o => o.ordinal), [1, 0]);
    assert.deepEqual(origins.map(o => o.queryOrigin.ordinal), [0, 1]);
    for (const [i, origin] of origins.entries()) {
      assert.equal(origin.path, paths.occurrences[3 - i].value);
      assert.equal(origin.contributors, starts.occurrences[1 - i].origins);
    }
    return { graph, starts, empty, value, evidence: origins.map(o =>
      o.path.steps.map(step => step.relationship.evidence.binding.id)) };
  }
  const left = exercise(local);
  const right = exercise(provider);
  assert(sameBinding(left.value, right.value));
  assert.deepEqual(left.evidence, [['e1', 'e2'], ['e1', 'e2']]);
  assert.deepEqual(right.evidence, left.evidence);
  for (const [own, other] of [[left, right], [right, left]]) {
    for (const foreign of [other.starts, other.empty]) {
      assert.throws(() => own.graph.expand(foreign, { depth: 2 }), { code: 'incompatible' });
    }
  }
  await provider.close();
  for (const stale of [right.starts, right.empty]) {
    assert.throws(() => right.graph.expand(stale, { depth: 2 }), { code: 'unavailable' });
  }
  assert.equal(left.graph.expand(left.starts, { depth: 2 }).occurrences.length, 4);
});

test('G27 preserves incomplete starts, repeated contributors and zero counts on both entries', async t => {
  const { view: local, prepared, declaration } = await fixture(t);
  const { view: provider } = await openView(createNamespace(prepared), {
    selection: prepared.scope.selection, sourcePin: prepared.scope.snapshotId,
    required: prepared.capabilities, assurance: 'ordinary',
  }, { schedule: 'prepared', checkActive() {}, charge() { assert.fail('external work'); } });
  t.after(() => provider.close());
  const source = 'from paths where end.name == "carol" order by depth select .';
  const options = { depth: 2, allowIncompleteStarts: true };
  for (const view of [local, provider]) {
    const graph = createLocalGraph(view, declaration);
    for (const complete of [true, false]) {
      const reasons = complete ? [] : ['upstream', 'limited'];
      const rows = queryValues(view, 'from $.people.* select .', {}, { complete, reasons }).value;
      const starts = selectedBindings(rows, [0, 0]);
      const paths = graph.expand(starts, options);
      const order = [3, 2, 1, 0];
      const matched = queryPaths(paths, source, { inputOrder: order }).value;
      const distinct = distinctBindings(endpoints(extractPaths(matched)));
      const count = countValues(distinct);
      assert.equal(count.value, 1);
      const [end] = distinct.occurrences;
      assert.deepEqual(end.origins.map(o => o.ordinal), [1, 0]);
      for (const [i, origin] of end.origins.entries()) {
        assert.equal(origin.evaluation, paths.envelope.evaluation);
        assert.equal(origin.queryOrigin.ordinal, i);
        assert.equal(origin.path, paths.occurrences[order[i]].value);
        assert.equal(origin.contributors, starts.occurrences[1 - i].origins);
        assert.deepEqual(origin.path.steps.map(s => s.relationship.evidence.binding.id), ['e1', 'e2']);
      }

      const miss = queryPaths(paths, source.replace('carol', 'absent')).value;
      const extracted = extractPaths(miss);
      const ends = endpoints(extracted);
      const empty = distinctBindings(ends);
      const zero = countValues(empty);
      assert.equal(zero.value, 0);
      const next = graph.oneHop(empty, { allowIncompleteStarts: true });
      assert.equal(next.occurrences.length, 0);
      for (const stage of [paths, matched, distinct, count, miss, extracted, ends, empty, zero, next]) {
        assert.equal(stage.envelope.complete, complete);
        assert.deepEqual(stage.envelope.reasons, reasons);
        assert(Object.isFrozen(stage.envelope.reasons));
      }
      assert.equal(paths.envelope.allowIncompleteStarts, true);
      if (!complete) {
        assert.throws(() => graph.expand(starts, { depth: 2 }), { code: 'incompatible' });
        assert.throws(() => graph.oneHop(empty), { code: 'incompatible' });
      }
    }
  }
});

test('incomplete input admission keeps ownership, liveness and Query failures strict', async t => {
  const first = await fixture(t);
  const other = await fixture(t);
  const starts = resolveValues(first.view, start, {}, { complete: false }).value;
  const graph = first.lookup();
  const allow = { allowIncompleteStarts: true };
  assert.throws(() => other.lookup().oneHop(starts, allow), { code: 'incompatible' });
  assert.throws(() => graph.oneHop({ ...starts }, allow), { code: 'incompatible' });
  assert.throws(() => graph.oneHop(starts, { allowIncompleteStarts: 'yes' }), { code: 'incompatible' });
  const paths = graph.oneHop(starts, allow);
  assert.deepEqual(paths.envelope.reasons, ['incomplete']);
  const failure = queryPaths(paths, 'from paths where end.missing == "bob" order by depth select .');
  assert.equal(failure.ok, false);
  assert(!Object.hasOwn(failure, 'value'));
  await first.view.close();
  assert.throws(() => graph.oneHop(starts, allow), { code: 'unavailable' });
});

test('incomplete starts never permit partial output on execution-budget exhaustion', async t => {
  const f = await fixture(t);
  const graph = f.lookup();
  const starts = resolveValues(f.view, start, {}, { complete: false }).value;
  const options = { depth: 2, allowIncompleteStarts: true };
  const paths = graph.expand(starts, { ...options, maxResults: 2 });
  assert.equal(countValues(paths).value, 2);
  assert.equal(paths.envelope.complete, false);
  for (const limit of [{ maxResults: 1 }, { maxExamined: 3 }, { maxRetainedSteps: 2 }]) {
    assert.throws(() => graph.expand(starts, { ...options, ...limit }), { code: 'exhausted' });
  }
  assert.throws(() => graph.oneHop(starts, { allowIncompleteStarts: true, maxResults: 0 }),
    { code: 'exhausted', used: 0, refused: 1 });
  assert.throws(() => endpoints(paths, { maxResults: 1 }), { code: 'exhausted' });
});
