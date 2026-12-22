import test from 'node:test';
import assert from 'node:assert/strict';
import { createLocalGraph, distinctPaths, endpoints, extractPaths, GraphCycleError, queryPaths, subgraph }
  from '@altopelago/sansa/graph';
import { countValues, distinctBindings, selectedBindings } from '@altopelago/sansa/semantic-values';
import { lookupFixture, plans } from './helpers/standalone-lookup.js';
import { repeatedStarts } from './helpers/standalone-repeated.js';

const routes = paths => paths.occurrences.map(({ value }) =>
  value.steps.map(step => step.relationship.evidence.binding.name));
const names = bindings => bindings.occurrences.map(o => o.value.binding.name);

for (const plan of plans) {
  test('G1 ' + plan + ': P1–P4, contributors and only P3/P4 for an exact pair', async t => {
    const { graph, single } = await lookupFixture(t);
    const g = graph(plan, 1, 2, 3, 4, 5);
    const paths = g.expand(single, { depth: 2 });
    assert.deepEqual(routes(paths), [['R1'], ['R2'], ['R1', 'R3'], ['R1', 'R4']]);
    assert.deepEqual(routes(paths).flat(), ['R1', 'R2', 'R1', 'R3', 'R1', 'R4']);
    const ordered = queryPaths(paths, 'from paths order by depth select .');
    assert(ordered.ok);
    assert.equal(countValues(ordered.value).value, 4);
    const carol = 'from paths where end.name == "Carol" order by depth select .';
    assert.equal(countValues(queryPaths(paths, carol).value).value, 2);
    const ends = endpoints(paths);
    assert.deepEqual(names(ends), ['Bob', 'Carol', 'Carol', 'Dave']);
    const reached = distinctBindings(ends);
    assert.deepEqual(names(reached), ['Bob', 'Carol', 'Dave']);
    assert.deepEqual(reached.occurrences[1].origins.map(o => paths.occurrences.findIndex(p => p.value === o.path)),
      [1, 2]);
    const { nodes, relationships } = subgraph(paths);
    assert.deepEqual(names(nodes), ['Alice', 'Bob', 'Carol', 'Dave']);
    assert.deepEqual(relationships.occurrences.map(o => o.value.evidence.binding.name), ['R1', 'R2', 'R3', 'R4']);
    assert.deepEqual(relationships.occurrences[0].origins.map(o => o.pathOrdinal), [0, 2, 3]);
    assert.deepEqual([paths, ends, reached, nodes, relationships].map(s => countValues(s).value), [4, 4, 3, 4, 4]);

    const declarationIndices = [0, 0];
    const exact = g.sequence(single, { declarationIndices });
    declarationIndices.pop();
    assert.deepEqual(exact.envelope.operations, ['sequence']);
    assert.equal(exact.envelope.depth, 2);
    assert.equal(exact.envelope.complete, true);
    assert(Object.isFrozen(exact.envelope.sequence));
    assert.deepEqual(exact.envelope.sequence, [exact.envelope.declaration, exact.envelope.declaration]);
    assert.deepEqual(routes(exact), [['R1', 'R3'], ['R1', 'R4']]);
    assert.deepEqual(names(endpoints(exact)), ['Carol', 'Dave']);
    for (const [i, { value, origins }] of exact.occurrences.entries()) {
      assert.equal(value.depth, 2);
      assert.equal(origins[0].ordinal, 0);
      assert.equal(origins[0].evaluation, exact.envelope.evaluation);
      assert.equal(origins[0].contributors, single.occurrences[0].origins);
      for (const [j, step] of value.steps.entries()) {
        assert.equal(step.relationship, paths.occurrences[i + 2].value.steps[j].relationship);
      }
    }
    assert.equal(countValues(queryPaths(exact, carol).value).value, 1);
    const selected = queryPaths(exact, 'from paths order by depth select .');
    assert(selected.ok);
    const replay = extractPaths(selected.value);
    assert.equal(replay.envelope.sequence, exact.envelope.sequence);
    assert.deepEqual(routes(replay), routes(exact));
    assert.equal(countValues(subgraph(exact).relationships).value, 3);
  });

  test('G1 ' + plan + ': exact choices distinguish identical declaration labels and converging prefixes', async t => {
    const { view, assertions, starts, single } = await lookupFixture(t);
    const declarations = [[6, 1], [3, 4], [1, 7]].map(ids => ({
      id: 'contacts', version: '1', predicateTypes: ['symbol'], assertions: ids.map(i => assertions[i - 1]),
    }));
    const g = createLocalGraph(view, declarations, { lookupPlan: plan });
    const exact = g.sequence(starts, { declarationIndices: [0, 1], cyclePolicy: 'error' });
    const first = [['R6', 'R3'], ['R6', 'R4'], ['R1', 'R3'], ['R1', 'R4']];
    assert.deepEqual(routes(exact), [...first, ...first]);
    assert.deepEqual(distinctPaths(exact).occurrences.map(o => o.origins.map(a => a.ordinal)),
      [[0, 1], [0, 1], [0, 1], [0, 1]]);
    for (const [i, d] of exact.envelope.sequence.entries()) assert.equal(d, exact.envelope.declarations[i]);
    assert.deepEqual(routes(g.sequence(single, { declarationIndices: [1, 0] })), []);
    assert.deepEqual(routes(g.sequence(single, { declarationIndices: [2] })), [['R1']]);
    assert.throws(() => g.sequence(single, { declarationIndices: [2], cyclePolicy: 'error' }), GraphCycleError);
    assert.deepEqual(routes(g.oneHop(single)), [['R6'], ['R1'], ['R1'], ['R7']]);
  });
}

test('sequence validates every choice even for empty starts and rejects foreign or closed views', async t => {
  const { plan, rows, view } = await repeatedStarts(t);
  const g = plan(1);
  const single = selectedBindings(rows, [0]);
  const empty = selectedBindings(rows, []);
  for (const declarationIndices of [null, [], [0, 1], [-1], ['0'], [0.1], Array(1)]) {
    assert.throws(() => g.sequence(empty, { declarationIndices }), { code: 'invalid-mapping' });
  }
  const request = { declarationIndices: [0] };
  const zero = g.sequence(empty, request);
  assert.equal(zero.type, 'pathSet');
  assert.equal(zero.envelope.complete, true);
  assert.equal(countValues(zero).value, 0);
  const other = await lookupFixture(t);
  assert.throws(() => g.sequence(other.single, request), { code: 'incompatible' });
  await view.close();
  assert.throws(() => g.sequence(single, request), { code: 'unavailable' });
});

test('a dead end retains admitted upstream coverage through an empty exact sequence result', async t => {
  const { plan, starts } = await repeatedStarts(t, { complete: false, reasons: ['limited'] });
  const g = plan(1);
  const request = { declarationIndices: [0, 0] };
  assert.throws(() => g.sequence(starts, request), { code: 'incompatible' });
  const paths = g.sequence(starts, { ...request, allowIncompleteStarts: true });
  const count = countValues(endpoints(paths));
  assert.equal(count.value, 0);
  assert.equal(count.envelope.complete, false);
  assert.deepEqual(count.envelope.reasons, ['limited']);
});
