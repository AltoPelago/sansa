import test from 'node:test';
import assert from 'node:assert/strict';
import { createLocalGraph, queryPaths, queryRelationships, extractPaths, endpoints, distinctPaths, subgraph }
  from '@altopelago/sansa/graph';
import { countValues, distinctBindings } from '@altopelago/sansa/semantic-values';
import { lookupFixture, plans } from './helpers/standalone-lookup.js';
import { repeatedStarts } from './helpers/standalone-repeated.js';
import { contactView, predicate } from './helpers/standalone-subgraph.js';

const bounded = { completion: 'bounded' };
const exhausted = { code: 'exhausted' };

function incomplete({ envelope }, reasons = ['limited']) {
  assert.equal(envelope.status, 'completed');
  assert.equal(envelope.complete, false);
  assert.deepEqual(envelope.reasons, reasons);
  assert.ok(Object.isFrozen(envelope.reasons));
}

test('G11 work stops after P1 and the Carol count stays incomplete at zero', async t => {
  const { graph, single } = await lookupFixture(t);
  const paths = graph('scan', 1, 2, 3, 4).expand(single, { ...bounded, depth: 2, maxExamined: 1 });
  assert.deepEqual(paths.occurrences.map(p => p.value.end.identity.bindingId), ['$.Bob']);
  assert.equal(paths.occurrences[0].origins[0].contributors, single.occurrences[0].origins);
  const rows = queryPaths(paths, 'from paths where end.name == "Carol" order by depth select .').value;
  const extracted = extractPaths(rows);
  const ends = endpoints(extracted);
  const count = countValues(ends);
  assert.equal(count.value, 0);
  const graphView = subgraph(extracted);
  for (const value of [paths, rows, extracted, ends, count, distinctBindings(ends),
    distinctPaths(paths), graphView, graphView.nodes, graphView.relationships]) incomplete(value);
  assert.throws(() => endpoints(paths, { maxResults: 0 }), exhausted);
  assert.throws(() => queryPaths(paths, 'from paths select .', { maxInputs: 0 }), exhausted);
});

test('G12 scan runs out before its first hit while the index fits exactly', async t => {
  const { graph, single } = await lookupFixture(t);
  const scan = graph('scan', 3, 1);
  const index = graph('index', 3, 1);
  assert.throws(() => scan.oneHop(single, { maxExamined: 1 }), exhausted);
  const options = { ...bounded, maxExamined: 1, maxIndexLookups: 1, maxResults: 1 };
  const none = scan.oneHop(single, options);
  incomplete(none);
  assert.equal(none.occurrences.length, 0);
  const hit = index.oneHop(single, options);
  assert.equal(hit.envelope.complete, true);
  assert.equal(hit.occurrences[0].value.end.identity.bindingId, '$.Bob');
  incomplete(index.oneHop(single, { ...options, maxIndexLookups: 0 }));
  const buffered = graph('index', 1, 2).oneHop(single, options);
  incomplete(buffered);
  assert.equal(buffered.occurrences.length, 0);
  const repeated = graph('scan-and-index', 1).oneHop(single, options);
  incomplete(repeated);
  assert.equal(repeated.occurrences.length, 1);
});

test('G12 stop before a refused frontier, node, result or Step without skipping ahead', async t => {
  const { graph, single } = await lookupFixture(t);
  for (const plan of plans) {
    const local = graph(plan, 1, 2, 3, 4);
    for (const limit of ['maxFrontier', 'maxVisitedNodes', 'maxResults', 'maxRetainedSteps']) {
      const options = { depth: 2, [limit]: 1 };
      assert.throws(() => local.expand(single, options), exhausted);
      const paths = local.expand(single, { ...options, ...bounded });
      incomplete(paths);
      assert.deepEqual(paths.occurrences.map(p => p.value.end.identity.bindingId), ['$.Bob']);
      const sequence = local.sequence(single, { ...bounded, declarationIndices: [0, 0], [limit]: 1 });
      incomplete(sequence);
      const expected = limit === 'maxResults' ? [['$.R1', '$.R3']] : [];
      assert.deepEqual(sequence.occurrences.map(p =>
        p.value.steps.map(step => step.relationship.evidence.identity.bindingId)), expected);
    }
    incomplete(local.expand(single, { ...bounded, depth: 2, maxFrontier: 0 }));
    assert.throws(() => local.oneHop(single, { ...bounded, maxStarts: 0 }), exhausted);
    assert.throws(() => local.expand(single, { ...bounded, depth: 2, maxDepth: 1 }), exhausted);
  }
});

test('enumeration distinguishes refusal from an exact fit including nonmatches', async t => {
  const { graph } = await lookupFixture(t);
  const local = graph('scan', 1, 2);
  const rows = local.enumerate({ ...bounded, maxResults: 1 });
  incomplete(rows);
  assert.deepEqual(rows.occurrences.map(r => r.value.evidence.identity.bindingId), ['$.R1']);
  incomplete(queryRelationships(rows, { equals: predicate }).value);
  assert.equal(local.enumerate({ ...bounded, maxResults: 2 }).envelope.complete, true);
  const empty = { ...bounded, maxResults: 0, predicateType: 'string' };
  assert.equal(local.enumerate(empty).envelope.complete, true);
  incomplete(local.enumerate({ ...empty, maxExamined: 1 }));
});

test('append a local limit once after inherited reasons', async t => {
  for (const reasons of [['source'], ['source', 'limited']]) {
    const { plan, starts } = await repeatedStarts(t, { complete: false, reasons });
    const paths = plan(1).oneHop(starts, { ...bounded, allowIncompleteStarts: true, maxResults: 1 });
    incomplete(paths, ['source', 'limited']);
    assert.deepEqual(starts.envelope.reasons, reasons);
  }
});

test('a view allowance is never a Graph completion boundary', async t => {
  const { view, assertions } = await contactView(t, { maxChecks: 200 });
  const local = createLocalGraph(view, {
    id: 'contacts', version: '1', predicateTypes: ['symbol'], assertions: assertions.slice(0, 1),
  });
  assert.equal(local.enumerate(bounded).envelope.complete, true);
  assert.throws(() => {
    for (let i = 0; i < 200; i++) assert.equal(local.enumerate(bounded).envelope.complete, true);
  }, exhausted);
});
