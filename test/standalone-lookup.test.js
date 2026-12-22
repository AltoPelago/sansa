import test from 'node:test';
import assert from 'node:assert/strict';
import { createLocalGraph, distinctPaths, endpoints } from '@altopelago/sansa/graph';
import { distinctBindings } from '@altopelago/sansa/semantic-values';
import { lookupFixture, plans } from './helpers/standalone-lookup.js';

for (const plan of plans) {
  test('G9 ' + plan + ': each start retains one extension and its own contributors', async t => {
    const { graph, starts } = await lookupFixture(t);
    const g = graph(plan, 1);
    const [r1] = g.enumerate().occurrences;
    for (const paths of [g.oneHop(starts), g.expand(starts, { depth: 1 })]) {
      assert.equal(paths.envelope.complete, true);
      assert.equal(paths.occurrences.length, 2);
      for (const [i, { value, origins }] of paths.occurrences.entries()) {
        assert.equal(value.steps[0].relationship, r1.value);
        assert.equal(origins.length, 1);
        assert.equal(origins[0].ordinal, i);
        assert.equal(origins[0].evaluation, paths.envelope.evaluation);
        assert.equal(origins[0].contributors, starts.occurrences[i].origins);
      }
      const unique = distinctPaths(paths);
      assert.equal(unique.occurrences.length, 1);
      assert.equal(unique.occurrences[0].value, paths.occurrences[0].value);
      assert.deepEqual(unique.occurrences[0].origins.map(o => o.ordinal), [0, 1]);
      const reached = distinctBindings(endpoints(paths));
      assert.equal(reached.occurrences.length, 1);
      assert.equal(reached.occurrences[0].value.canonicalAddress, '$.Bob');
      assert.deepEqual(reached.occurrences[0].origins.map(o => o.ordinal), [0, 1]);
    }
  });

  test('G9 ' + plan + ': parallel prefixes from the same start may both extend via R3', async t => {
    const { graph, starts } = await lookupFixture(t);
    const paths = graph(plan, 6, 3, 1).expand(starts, { depth: 2 });
    assert.deepEqual(paths.occurrences.map(({ value, origins }) =>
      [origins[0].ordinal, ...value.steps.map(s => s.relationship.evidence.binding.name)]), [
      [0, 'R6'], [0, 'R1'], [1, 'R6'], [1, 'R1'],
      [0, 'R6', 'R3'], [0, 'R1', 'R3'], [1, 'R6', 'R3'], [1, 'R1', 'R3'],
    ]);
    assert.deepEqual(distinctPaths(paths).occurrences.map(o => o.origins.map(a => a.ordinal)),
      [[0, 1], [0, 1], [0, 1], [0, 1]]);
  });

  test('G18 ' + plan + ': mapping order and original ordinals survive narrowing', async t => {
    const { view, assertions } = await lookupFixture(t);
    const [r1, r2] = assertions;
    const g = createLocalGraph(view, [
      { id: 'a', version: '1', predicateTypes: ['symbol', 'string'], assertions: [
        r2, { ...assertions[2], predicate: { type: 'string', value: 'knows' } }, r1,
      ] },
      { id: 'b', version: '1', predicateTypes: ['symbol'], assertions: [r1] },
    ], { lookupPlan: plan });
    const full = g.enumerate();
    assert.equal(full.envelope.complete, true);
    assert.deepEqual(full.occurrences.map(({ value }) =>
      [value.declaration.id, value.evidence.binding.name]),
      [['a', 'R2'], ['a', 'R3'], ['a', 'R1'], ['b', 'R1']]);
    const narrowed = g.enumerate({ predicateType: 'symbol' });
    assert.deepEqual(narrowed.occurrences.map(o => o.origins.map(a => a.ordinal)), [[0], [2], [3]]);
    for (const { value, origins: [origin] } of narrowed.occurrences) {
      assert.equal(value, full.occurrences[origin.ordinal].value);
      assert.equal(origin.evaluation, narrowed.envelope.evaluation);
    }
  });
}

test('lookup plans cannot bypass mapping validation or silently fall back', async t => {
  const { graph } = await lookupFixture(t);
  assert.throws(() => graph('unknown', 1), { code: 'unsupported' });
  for (const plan of plans) assert.throws(() => graph(plan, 1, 1), { code: 'invalid-mapping' });
});
