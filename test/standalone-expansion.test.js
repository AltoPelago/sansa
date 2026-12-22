import test from 'node:test';
import assert from 'node:assert/strict';
import { openLocalView } from '@altopelago/sansa/namespaces';
import { resolveValues, queryValues, selectedBindings, countValues, sameBinding }
  from '@altopelago/sansa/semantic-values';
import { createLocalGraph, GraphCycleError } from '@altopelago/sansa/graph';

const selector = (id, parent = 'people') => '$.' + parent + '.\\' + id + '\\';
const start = selector('alice');
const chain = [['e1', 'alice', 'bob'], ['e2', 'bob', 'carol']];
const names = ['alice', 'bob', 'carol'];

async function fixture(t, people = names, edges = chain, structural = true) {
  const list = (name, keys) => ({
    name, address: '$.' + name,
    children: keys.map((id, index) => ({ id, index, address: '$.' + name + '[' + index + ']' })),
  });
  const root = { address: '$', children: [list('people', people), list('edges', edges.map(row => row[0]))] };
  let reads = 0;
  const opened = await openLocalView({
    scope: { namespaceId: 'local', snapshotId: crypto.randomUUID(), selection: {
      definition: { id: 'test', version: '1' }, root: { kind: 'fresh' },
      mounts: {}, profiles: {}, exposureRef: 'ordinary',
    } },
    capabilities: ['resolve', 'query', 'graph-step', ...(structural ? ['structural-identity'] : [])],
    namespace: { root, identity(b) { reads++; return b.id; } },
    location: binding => ({ bindingId: binding.address, canonicalAddress: binding.address }),
  });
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
  return { view, declaration, lookup: options => createLocalGraph(view, declaration, options),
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
