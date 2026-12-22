import test from 'node:test';
import assert from 'node:assert/strict';
import { endpoints } from '@altopelago/sansa/graph';
import { distinctBindings, sameBinding } from '@altopelago/sansa/semantic-values';
import { assertionFixture } from './helpers/standalone-assertions.js';

test('G3 independent assertions retain both contributors when Bob is consolidated', async t => {
  const { graph, starts } = await assertionFixture(t);
  for (const order of [['R1', 'R6'], ['R6', 'R1']]) {
    const plan = graph(...order);
    const relationships = plan.enumerate();
    const paths = plan.oneHop(starts);
    const ends = endpoints(paths);
    const distinct = distinctBindings(ends);
    for (const stage of [relationships, paths, ends, distinct]) {
      assert.equal(stage.envelope.complete, true);
      assert.equal(stage.occurrences.length, stage === distinct ? 1 : 2);
    }
    const [first, second] = relationships.occurrences.map(item => item.value);
    assert(sameBinding(first.source, second.source));
    assert(sameBinding(first.target, second.target));
    assert.deepEqual(first.predicate, second.predicate);
    assert(!sameBinding(first.evidence, second.evidence));
    const [bob] = distinct.occurrences;
    assert.equal(bob.value.canonicalAddress, '$.Bob');
    assert.equal(bob.origins.length, 2);
    for (const [i, origin] of bob.origins.entries()) {
      const path = paths.occurrences[i];
      assert.equal(origin, ends.occurrences[i].origins[0]);
      assert.equal(origin.path, path.value);
      assert.equal(origin.source, path.origins[0]);
      assert.equal(origin.contributors, starts.occurrences[0].origins);
      const relationship = origin.path.steps[0].relationship;
      assert.equal(relationship, relationships.occurrences[i].value);
      assert.equal(relationship.evidence.canonicalAddress, '$.' + order[i]);
    }
  }
});
