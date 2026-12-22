import test from 'node:test';
import assert from 'node:assert/strict';
import { createLocalGraph, distinctPaths, endpoints, extractPaths, queryPaths, subgraph } from '@altopelago/sansa/graph';
import { countValues, distinctBindings } from '@altopelago/sansa/semantic-values';
import { repeatedStarts } from './helpers/standalone-repeated.js';

test('G9 two Alice starts over R1 retain one Path, one Bob and both starts', async t => {
  const { view, rows, starts, plan } = await repeatedStarts(t);
  const paths = plan(1).oneHop(starts);
  assert.equal(countValues(paths).value, 2);
  const [a, b] = paths.occurrences;
  assert.notEqual(a.value, b.value);
  assert.notEqual(a.value.steps[0], b.value.steps[0]);
  assert.equal(a.value.steps[0].relationship, b.value.steps[0].relationship);
  const unique = distinctPaths(paths);
  assert.equal(countValues(unique).value, 1);
  const [first] = unique.occurrences;
  assert.equal(first.value, a.value);
  assert(Object.isFrozen(first) && Object.isFrozen(first.origins));
  assert.deepEqual(first.origins.map(o => o.ordinal), [0, 1]);
  for (const [i, origin] of first.origins.entries()) {
    assert(Object.isFrozen(origin));
    assert.equal(origin.pathOrdinal, i);
    assert.equal(origin.source, paths.occurrences[i].origins[0]);
    assert.equal(origin.path, paths.occurrences[i].value);
    assert.equal(origin.evaluation, paths.envelope.evaluation);
    assert.equal(origin.contributors, starts.occurrences[i].origins);
  }
  assert.equal(distinctPaths(unique).occurrences[0], first);
  const reached = endpoints(unique);
  assert.equal(countValues(reached).value, 1);
  assert.equal(reached.occurrences[0].value.canonicalAddress, '$.Bob');
  assert.equal(reached.occurrences[0].origins, first.origins);
  const direct = distinctBindings(endpoints(paths));
  assert.deepEqual(direct.occurrences[0].origins.map(o => o.ordinal), [0, 1]);
  for (const bad of [rows, starts, { ...paths }, { ...unique }]) {
    assert.throws(() => distinctPaths(bad), { code: 'incompatible' });
  }
  assert.throws(() => queryPaths(unique, 'from paths order by depth select .'), { code: 'incompatible' });
  assert.throws(() => subgraph(unique), { code: 'incompatible' });
  await view.close();
  for (const read of [() => distinctPaths(paths), () => distinctPaths(unique),
    () => endpoints(unique), () => countValues(unique)]) assert.throws(read, { code: 'unavailable' });
});

test('G9 distinct uses the whole ordered route and keeps extraction order and multiplicity', async t => {
  const { starts, plan } = await repeatedStarts(t);
  // Both routes end at Carol over R3, reached via independent R1 and R6.
  const paths = plan(1, 6, 3).expand(starts, { depth: 2 });
  const records = queryPaths(paths, 'from paths order by depth desc select .');
  assert(records.ok);
  const input = extractPaths(records.value, { indices: [3, 0, 1, 3, 2, 4, 6] });
  const grouped = distinctPaths(input);
  assert.deepEqual(grouped.occurrences.map(item => item.value.steps.map(
    step => step.relationship.evidence.binding.name)), [['R6', 'R3'], ['R1', 'R3'], ['R1']]);
  assert.deepEqual(grouped.occurrences.map(item => item.origins.map(o => o.pathOrdinal)),
    [[0, 2, 3], [1, 4], [5, 6]]);
  const [first] = grouped.occurrences;
  assert.equal(first.value, input.occurrences[0].value);
  assert.deepEqual(first.origins.map(o => o.ordinal), [1, 0, 1]);
  for (const item of grouped.occurrences) {
    for (const origin of item.origins) {
      assert.equal(origin.queryOrigin, input.occurrences[origin.pathOrdinal].origins[0].queryOrigin);
    }
  }
  const ends = distinctBindings(endpoints(grouped));
  assert.deepEqual(ends.occurrences.map(item => item.origins.length), [5, 2]);
});

test('G9 bounded starts keep upstream coverage through empty and nonempty consolidation', async t => {
  const { starts, plan } = await repeatedStarts(t, { complete: false, reasons: ['limited'] });
  for (const graph of [plan(), plan(1)]) {
    const paths = graph.oneHop(starts, { allowIncompleteStarts: true });
    const unique = distinctPaths(paths);
    const count = countValues(endpoints(unique));
    assert.equal(count.value, paths.occurrences.length ? 1 : 0);
    for (const stage of [unique, distinctPaths(unique), count]) {
      assert.equal(stage.envelope.complete, false);
      assert.deepEqual(stage.envelope.reasons, ['limited']);
    }
  }
});

test('G9 distinct preserves separate declarations over the same evidence binding', async t => {
  const { view, starts, assertions } = await repeatedStarts(t);
  const graph = createLocalGraph(view, ['first', 'second'].map(id => ({
    id, version: '1', predicateTypes: ['symbol'], assertions: [assertions[0]],
  })));
  const groups = distinctPaths(graph.oneHop(starts));
  assert.deepEqual(groups.occurrences.map(item => item.value.steps[0].relationship.declaration.id),
    ['first', 'second']);
  assert.deepEqual(groups.occurrences.map(item => item.origins.map(o => o.ordinal)), [[0, 1], [0, 1]]);
  const bob = distinctBindings(endpoints(groups));
  assert.equal(bob.occurrences.length, 1);
  assert.equal(bob.occurrences[0].origins.length, 4);
});
