import test from 'node:test';
import assert from 'node:assert/strict';
import { createLocalGraph } from '@altopelago/sansa/graph';
import { NamespaceFault } from '@altopelago/sansa/namespaces';
import { lookupFixture } from './helpers/standalone-lookup.js';

function exhausted(run, used) {
  assert.throws(run, error => {
    assert(error instanceof NamespaceFault);
    assert.equal(error.code, 'exhausted');
    assert.deepEqual(Object.keys(error).sort(), used === undefined
      ? ['code', 'name'] : ['code', 'name', 'refused', 'used']);
    if (used !== undefined) {
      assert.equal(error.used, used);
      assert.equal(error.refused, used + 1);
    }
    return true;
  });
}

// Alice, Bob and Carol each trigger a lookup. Three scans of five rows,
// four matching postings and two completed paths across all three plans.
for (const [plan, maxExamined, maxIndexLookups] of [
  ['scan', 15, 0], ['index', 4, 3], ['scan-and-index', 19, 3],
]) {
  test('G1 ' + plan + ': charge only completions to results and all prefixes to work', async t => {
    const { graph, single } = await lookupFixture(t);
    const g = graph(plan, 1, 2, 3, 4, 5);
    const limits = { maxResults: 2, maxStarts: 1, maxDepth: 2, maxFrontier: 2,
      maxRetainedSteps: 6, maxVisitedNodes: 3, maxExamined, maxIndexLookups };
    const run = options => g.sequence(single, { declarationIndices: [0, 0], ...options });
    assert.equal(run(limits).occurrences.length, 2);
    for (const [unit, value] of Object.entries(limits)) {
      if (value > 0) exhausted(() => run({ ...limits, [unit]: value - 1 }),
        unit === 'maxResults' ? 1 : undefined);
    }
    exhausted(() => g.expand(single, { ...limits, depth: 2 }), 2);
    assert.equal(run(limits).occurrences.length, 2);
  });
}

test('exact dead ends require prefix work even when no results are allowed', async t => {
  const { graph, single } = await lookupFixture(t);
  const g = graph('index', 1, 2);
  const request = { declarationIndices: [0, 0], maxResults: 0, maxFrontier: 2,
    maxExamined: 2, maxRetainedSteps: 2, maxIndexLookups: 3 };
  const result = g.sequence(single, request);
  assert.equal(result.occurrences.length, 0);
  assert.equal(result.envelope.complete, true);
  for (const unit of ['maxFrontier', 'maxRetainedSteps', 'maxExamined', 'maxIndexLookups']) {
    exhausted(() => g.sequence(single, { ...request, [unit]: request[unit] - 1 }));
  }
});

test('sequence depth admission precedes element reads and rejected declarations still consume work', async t => {
  const { view, assertions, single } = await lookupFixture(t);
  const g = createLocalGraph(view, [7, 1].map(i => ({
    id: 'contacts', version: '1', predicateTypes: ['symbol'], assertions: [assertions[i - 1]],
  })), { lookupPlan: 'index' });
  let reads = 0;
  const declarationIndices = [1, 1];
  Object.defineProperty(declarationIndices, 0, { get() { reads++; return 1; } });
  exhausted(() => g.sequence(single, { declarationIndices, maxDepth: 1 }));
  assert.equal(reads, 0);
  const request = { declarationIndices: [1], cyclePolicy: 'error', maxResults: 1 };
  exhausted(() => g.sequence(single, { ...request, maxExamined: 1 }));
  assert.equal(g.sequence(single, { ...request, maxExamined: 2 }).occurrences.length, 1);
});
