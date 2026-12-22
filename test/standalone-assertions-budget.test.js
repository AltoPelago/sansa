import test from 'node:test';
import assert from 'node:assert/strict';
import { NamespaceFault } from '@altopelago/sansa/namespaces';
import { assertionFixture } from './helpers/standalone-assertions.js';

function exhausted(run, used) {
  assert.throws(run, error => {
    assert(error instanceof NamespaceFault);
    assert.deepEqual(Object.keys(error).sort(), ['code', 'name', 'refused', 'used']);
    assert.equal(error.code, 'exhausted');
    assert.equal(error.used, used);
    assert.equal(error.refused, used + 1);
    return true;
  });
}

test('G18 charge every independent assertion before any endpoint consolidation', async t => {
  const { graph, starts } = await assertionFixture(t);
  for (const names of [[], ['R1'], ['R1', 'R2'], ['R1', 'R6']]) {
    const plan = graph(...names);
    for (const read of [options => plan.enumerate(options), options => plan.oneHop(starts, options)]) {
      for (const maxResults of [0, 1, 2, 3]) {
        const run = () => read({ maxResults, maxExamined: 10 });
        if (maxResults < names.length) {
          exhausted(run, maxResults);
          continue;
        }
        const result = run();
        assert.equal(result.envelope.complete, true);
        assert.deepEqual(result.occurrences.map(({ value }) =>
          (value.type === 'path' ? value.steps[0].relationship : value).evidence.binding.name), names);
      }
    }
  }
});

test('G18 scan work includes a nonmatching assertion after the last result', async t => {
  const { graph, starts } = await assertionFixture(t);
  const plan = graph('R1', 'R3');
  const run = maxExamined => plan.oneHop(starts, { maxResults: 1, maxExamined });
  assert.throws(() => run(1), error => {
    assert(error instanceof NamespaceFault);
    assert.equal(error.code, 'exhausted');
    assert.deepEqual(Object.keys(error).sort(), ['code', 'name']);
    return true;
  });
  const paths = run(2);
  assert.equal(paths.envelope.complete, true);
  assert.deepEqual(paths.occurrences.map(o => o.value.steps[0].relationship.evidence.binding.name), ['R1']);
});
