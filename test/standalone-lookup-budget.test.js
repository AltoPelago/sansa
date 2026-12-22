import test from 'node:test';
import assert from 'node:assert/strict';
import { lookupFixture, plans } from './helpers/standalone-lookup.js';

function exhausted(run, used) {
  assert.throws(run, error => {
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

for (const plan of plans) {
  test('G18 ' + plan + ': results count assertions independently of physical reads', async t => {
    const { graph, single } = await lookupFixture(t);
    const reads = plan === 'scan-and-index' ? 2 : 1;
    for (const numbers of [[1], [1, 2], [1, 6]]) {
      const g = graph(plan, ...numbers);
      for (const read of [o => g.enumerate(o), o => g.oneHop(single, o)]) {
        const maxResults = numbers.length;
        const maxExamined = reads * maxResults;
        const limits = { maxResults, maxExamined, maxIndexLookups: plan === 'scan' ? 0 : 1 };
        const result = read(limits);
        assert.equal(result.envelope.complete, true);
        assert.equal(result.occurrences.length, maxResults);
        exhausted(() => read({ ...limits, maxExamined: maxExamined - 1 }));
        exhausted(() => read({ ...limits, maxResults: maxResults - 1 }), maxResults - 1);
        if (plan !== 'scan') exhausted(() => read({ ...limits, maxIndexLookups: 0 }));
      }
    }
  });

  test('G9 ' + plan + ': work is cumulative and results are per start', async t => {
    const { graph, starts } = await lookupFixture(t);
    const g = graph(plan, 1);
    const maxExamined = plan === 'scan-and-index' ? 4 : 2;
    const limits = { maxExamined, maxIndexLookups: plan === 'scan' ? 0 : 2, maxResults: 2 };
    for (const run of [o => g.oneHop(starts, o), o => g.expand(starts, {
      ...o, depth: 1, maxRetainedSteps: 2, maxVisitedNodes: 1, maxFrontier: 2,
    })]) {
      assert.equal(run(limits).occurrences.length, 2);
      exhausted(() => run({ ...limits, maxExamined: maxExamined - 1 }));
      exhausted(() => run({ ...limits, maxResults: 1 }), 1);
      if (plan !== 'scan') exhausted(() => run({ ...limits, maxIndexLookups: 1 }));
    }
  });
}

test('an index skips unrelated assertions and charges empty lookups', async t => {
  const { graph, single } = await lookupFixture(t);
  const limits = { maxExamined: 1, maxIndexLookups: 1, maxResults: 1 };
  exhausted(() => graph('scan', 3, 1).oneHop(single, limits));
  const indexed = graph('index', 3, 1);
  assert.equal(indexed.oneHop(single, limits).occurrences.length, 1);
  const empty = { predicateType: 'string', maxExamined: 0, maxResults: 0 };
  assert.equal(indexed.enumerate(empty).occurrences.length, 0);
  exhausted(() => indexed.enumerate({ ...empty, maxIndexLookups: 0 }));
  const g = graph('index', 1);
  exhausted(() => g.expand(single, { ...limits, depth: 2 }));
  assert.equal(g.expand(single, { ...limits, depth: 2, maxIndexLookups: 2 }).occurrences.length, 1);
  for (const maxIndexLookups of [-1, 0.5, Infinity]) {
    assert.throws(() => g.enumerate({ maxIndexLookups }), RangeError);
    assert.throws(() => g.oneHop(single, { maxIndexLookups }), RangeError);
  }
});

test('overlap charges scan misses and only matching index postings across hops', async t => {
  const { graph, single } = await lookupFixture(t);
  const g = graph('scan-and-index', 3, 1);
  // Two scans of two rows, plus Alice's R1 and Bob's R3 postings.
  const limits = { depth: 2, maxIndexLookups: 2, maxExamined: 6, maxResults: 2,
    maxFrontier: 1, maxRetainedSteps: 3, maxVisitedNodes: 2 };
  assert.equal(g.expand(single, limits).occurrences.length, 2);
  exhausted(() => g.expand(single, { ...limits, maxExamined: 5 }));
  exhausted(() => g.expand(single, { ...limits, maxIndexLookups: 1 }));
  const empty = { predicateType: 'string', maxResults: 0, maxExamined: 2, maxIndexLookups: 1 };
  assert.equal(g.enumerate(empty).occurrences.length, 0);
  exhausted(() => g.enumerate({ ...empty, maxExamined: 1 }));
  exhausted(() => g.enumerate({ ...empty, maxIndexLookups: 0 }));
});
