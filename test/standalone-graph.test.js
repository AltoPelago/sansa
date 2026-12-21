import test from 'node:test';
import assert from 'node:assert/strict';
import { createLocalGraph } from '@altopelago/sansa/graph';
import { openLocalView } from '@altopelago/sansa/namespaces';
import { resolveValues, countValues, sameBinding } from '@altopelago/sansa/semantic-values';

const edge = { source: '$.alice', target: '$.bob', evidence: '$.first',
  predicate: { type: 'string', value: 'knows' } };
const declaration = (assertions = [edge]) => ({ id: 'friends', version: '1', assertions });

async function local(t, capabilities = ['resolve', 'graph-step']) {
  const children = ['alice', 'bob', 'first', 'second'].map(name => ({ name, address: '$.' + name }));
  const root = { address: '$', children };
  const { view } = await openLocalView({
    scope: { namespaceId: 'local', snapshotId: '1', selection: {
      definition: { id: 'test', version: '1' }, exposureRef: 'test',
      profiles: {}, mounts: {}, root: { kind: 'fresh' },
    } },
    capabilities, namespace: { root },
    location: b => ({ bindingId: b.address, canonicalAddress: b.address }),
  });
  t.after(() => view.close());
  return view;
}

test('independent evidence preserves parallel assertions, encounter order and self-loops', async t => {
  const view = await local(t);
  const graph = createLocalGraph(view, declaration([edge, { ...edge, evidence: '$.second' },
    { ...edge, target: '$.alice', evidence: '$.alice' }]));
  const all = graph.enumerate();
  const starts = resolveValues(view, '$.alice').value;
  const paths = graph.oneHop(starts);
  assert.equal(countValues(all).value, 3);
  assert.equal(countValues(paths).value, 3);
  assert.notEqual(all.envelope.evaluation, paths.envelope.evaluation);
  assert.deepEqual(all.occurrences.map(r => r.value.evidence.canonicalAddress), ['$.first', '$.second', '$.alice']);
  for (const [i, path] of paths.occurrences.entries()) {
    assert.equal(path.value.steps[0].relationship, all.occurrences[i].value);
    assert.equal(path.origins[0].contributors, starts.occurrences[0].origins);
    assert.equal(path.origins[0].evaluation, paths.envelope.evaluation);
    assert.equal(path.value.steps[0].predicate.type, 'string');
    assert(Object.isFrozen(path.value.steps));
  }
  assert(sameBinding(paths.occurrences[2].value.end, starts.occurrences[0].value));
  assert.throws(() => graph.enumerate({ maxResults: 2 }), { code: 'exhausted', used: 2, refused: 3 });
  assert.throws(() => graph.oneHop(starts, { maxResults: 1 }), { code: 'exhausted', used: 1, refused: 2 });
});

test('one hop rejects mismatched owners, copied sets, incomplete input and closed views', async t => {
  const view = await local(t);
  const graph = createLocalGraph(view, declaration());
  const other = await local(t);
  const starts = resolveValues(view, '$.alice').value;
  for (const invalid of [resolveValues(other, '$.alice').value, { ...starts },
    resolveValues(view, '$.alice', {}, { complete: false }).value]) {
    assert.throws(() => graph.oneHop(invalid), { code: 'incompatible' });
  }
  await view.close();
  assert.throws(() => graph.oneHop(starts), { code: 'unavailable' });
  assert.throws(() => graph.enumerate(), { code: 'unavailable' });
});

test('check scan work on misses independently of emitted paths and start limits', async t => {
  const view = await local(t);
  const graph = createLocalGraph(view, declaration());
  const bob = resolveValues(view, '$.bob').value;
  assert.throws(() => graph.oneHop(bob, { maxExamined: 0 }), { code: 'exhausted' });
  assert.throws(() => graph.oneHop(bob, { maxStarts: 0 }), { code: 'exhausted' });
  assert.throws(() => graph.oneHop(bob, { maxResults: Infinity }), RangeError);
  const empty = graph.oneHop(bob, { maxExamined: 1, maxResults: 0 });
  assert.equal(empty.envelope.complete, true);
  assert.equal(countValues(empty).value, 0);
  assert.equal(empty.envelope.starts, bob);
  assert.equal(empty.envelope.limits.maxResults, 0);
  assert.equal(graph.enumerate().occurrences.length, 1);
});

test('reject duplicate evidence, missing or noncanonical targets, unsupported types and capabilities', async t => {
  const view = await local(t);
  for (const assertions of [[edge, edge], [{ ...edge, target: '$.missing' }], [{ ...edge, target: '$.*' }]]) {
    assert.throws(() => createLocalGraph(view, declaration(assertions)), { code: 'invalid-mapping' });
  }
  const symbolic = { ...edge, predicate: { type: 'symbol', value: 'knows' } };
  assert.throws(() => createLocalGraph(view, declaration([symbolic])), { code: 'unsupported' });
  const plain = await local(t, ['resolve']);
  assert.throws(() => createLocalGraph(plain, declaration()), { code: 'unsupported' });
  const oversized = [edge];
  Object.defineProperty(oversized, 0, { get() { assert.fail('mapping read before admission'); } });
  assert.throws(() => createLocalGraph(view, declaration(oversized), { maxRelationships: 0 }), { code: 'exhausted' });
});
