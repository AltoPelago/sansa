import test from 'node:test';
import assert from 'node:assert/strict';
import { distinctPaths, endpoints } from '@altopelago/sansa/graph';
import { countValues } from '@altopelago/sansa/semantic-values';
import { repeatedStarts } from './helpers/standalone-repeated.js';

test('G9 traversal charges both occurrences, distinct charges one representative', async t => {
  const { starts, plan } = await repeatedStarts(t);
  const graph = plan(1);
  assert.throws(() => graph.oneHop(starts, { maxResults: 1 }), { code: 'exhausted', used: 1, refused: 2 });
  const paths = graph.oneHop(starts, { maxResults: 2 });
  assert.throws(() => distinctPaths(paths, { maxResults: 0 }), { code: 'exhausted', used: 0, refused: 1 });
  const exact = { maxInputs: 2, maxResults: 1, maxSteps: 2, maxContributors: 2 };
  const unique = distinctPaths(paths, exact);
  assert.equal(countValues(unique, { maxInputs: 1 }).value, 1);
  assert.deepEqual(unique.envelope.distinctLimits, exact);
  assert(Object.isFrozen(unique.envelope.distinctLimits));
  for (const key of ['maxInputs', 'maxSteps', 'maxContributors']) {
    assert.throws(() => distinctPaths(paths, { ...exact, [key]: 1 }), { code: 'exhausted' });
  }
  for (const key of Object.keys(exact)) {
    assert.throws(() => distinctPaths(paths, { [key]: -1 }), RangeError);
  }
  assert.throws(() => distinctPaths(unique, { maxContributors: 1 }), { code: 'exhausted' });
  assert.throws(() => endpoints(unique, { maxResults: 0 }), { code: 'exhausted', used: 0, refused: 1 });
  assert.equal(distinctPaths(unique, { ...exact, maxInputs: 1, maxSteps: 0 }).occurrences.length, 1);
  const empty = plan().oneHop(starts);
  assert.equal(countValues(distinctPaths(empty, {
    maxInputs: 0, maxResults: 0, maxSteps: 0, maxContributors: 0,
  })).value, 0);
});

test('G9 charge repeated steps and separate parallel evidence independently', async t => {
  const { starts, plan } = await repeatedStarts(t);
  const paths = plan(1, 6, 3).expand(starts, { depth: 2 });
  // Four one-step visits, then four two-step visits.
  const exact = { maxInputs: 8, maxResults: 4, maxSteps: 12, maxContributors: 8 };
  assert.equal(countValues(distinctPaths(paths, exact)).value, 4);
  assert.throws(() => distinctPaths(paths, { ...exact, maxSteps: 11 }), { code: 'exhausted' });
  assert.throws(() => distinctPaths(paths, { ...exact, maxResults: 3 }),
    { code: 'exhausted', used: 3, refused: 4 });
});
