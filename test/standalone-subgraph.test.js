import test from 'node:test';
import assert from 'node:assert/strict';
import { subgraph, queryPaths, extractPaths, queryRelationships, PATH_ORDER_QUERY }
  from '@altopelago/sansa/graph';
import { countValues } from '@altopelago/sansa/semantic-values';
import { example, predicate } from './helpers/standalone-subgraph.js';

const descending = 'from paths order by depth desc select .';
const ascending = 'from paths order by depth select .';

function members(result, nodes, evidence) {
  assert.deepEqual(result.nodes.occurrences.map(o => o.value.binding.name), nodes);
  assert.deepEqual(result.relationships.occurrences.map(o => o.value.evidence.binding.name), evidence);
  for (const set of [result.nodes, result.relationships]) {
    assert.equal(set.envelope, result.envelope);
    assert(Object.isFrozen(set.occurrences));
  }
}

test('G20 keeps the independent first-encounter orders in all three proposal examples', async t => {
  const { paths, graph } = await example(t);
  const people = ['Alice', 'Bob', 'Carol', 'Dave'];
  members(subgraph(paths), people, ['R1', 'R2', 'R3', 'R4']);
  const records = queryPaths(paths, descending).value;
  assert.equal(records.envelope.query, PATH_ORDER_QUERY);
  assert.deepEqual(records.occurrences.map(o => o.origins[0].ordinal), [2, 3, 0, 1]);
  const ordered = extractPaths(records);
  const result = subgraph(ordered);
  members(result, people, ['R1', 'R3', 'R4', 'R2']);
  const first = result.relationships.occurrences[0];
  assert.equal(first.value, graph.enumerate().occurrences[0].value);
  assert.deepEqual(first.origins.map(o => o.pathOrdinal), [0, 1, 2]);
  assert.deepEqual(first.origins.map(o => o.queryOrigin.ordinal), [2, 3, 0]);
  for (const [i, index] of [2, 3, 0].entries()) {
    assert.equal(first.origins[i].path, paths.occurrences[index].value);
    assert.equal(first.origins[i].source, ordered.occurrences[i].origins[0]);
    assert.equal(first.origins[i].position, 1);
  }
  const subset = extractPaths(records, { indices: [1, 3, 0] });
  members(subgraph(subset), ['Alice', 'Bob', 'Dave', 'Carol'], ['R1', 'R4', 'R2', 'R3']);
  const matches = queryRelationships(result.relationships, { equals: predicate }).value;
  assert.equal(matches.occurrences[0].origins[0].contributors, first.origins);
  assert.equal(countValues(matches).value, 4);
  assert.equal(matches.envelope.querySource, undefined);
  assert.equal(countValues(result.nodes).value, 4);
});

test('repeated selections contribute separately without moving members or losing query order', async t => {
  const { paths } = await example(t);
  const records = queryPaths(paths, ascending, { inputOrder: [3, 2, 1, 0] }).value;
  assert.deepEqual(records.occurrences.map(o => o.origins[0].ordinal), [2, 3, 0, 1]);
  const result = subgraph(extractPaths(records, { indices: [2, 0, 2] }));
  members(result, ['Alice', 'Bob', 'Dave', 'Carol'], ['R1', 'R4', 'R2']);
  const alice = result.nodes.occurrences[0];
  assert.deepEqual(alice.origins.map(o => o.pathOrdinal), [0, 1, 2]);
  assert.deepEqual(alice.origins.map(o => o.position), [0, 0, 0]);
  assert.equal(alice.origins[0].path, alice.origins[2].path);
  assert.deepEqual(result.relationships.occurrences[0].origins.map(o => o.pathOrdinal), [0, 2]);
  assert(Object.isFrozen(alice.origins[2]));
  for (const indices of [[4], [-1], [1.2], [0, , 2], '0']) {
    assert.throws(() => extractPaths(records, { indices }), { code: 'incompatible' });
  }
});

test('parallel assertions survive, and self-loops contribute both node positions', async t => {
  const { graph, starts } = await example(t, { parallel: true });
  const result = subgraph(graph.oneHop(starts));
  members(result, ['Alice', 'Bob', 'Carol'], ['R1', 'R2', 'R6', 'R7']);
  assert.deepEqual(result.nodes.occurrences[0].origins.map(o => o.position), [0, 0, 0, 0, 1]);
});

test('empty and populated subgraphs retain upstream gaps and live ownership', async t => {
  const { view, paths } = await example(t, { coverage: { complete: false, reasons: ['limited'] } });
  const noHits = queryPaths(paths, 'from paths where end.name == "Eve" order by depth select .').value;
  const empty = subgraph(extractPaths(noHits));
  members(empty, [], []);
  for (const set of [empty.nodes, empty.relationships, subgraph(paths).relationships]) {
    assert.equal(countValues(set).envelope.complete, false);
    assert.deepEqual(set.envelope.reasons, ['limited']);
  }
  assert.throws(() => subgraph({ ...paths }), { code: 'incompatible' });
  await view.close();
  assert.throws(() => subgraph(paths), { code: 'unavailable' });
  assert.throws(() => countValues(empty.nodes), { code: 'unavailable' });
  assert.throws(() => queryRelationships(empty.relationships, { equals: predicate }), { code: 'unavailable' });
});

test('indexed extraction keeps a frozen selection through complete and empty counts', async t => {
  const { paths } = await example(t);
  const records = queryPaths(paths, ascending).value;
  const scope = indices => countValues(subgraph(extractPaths(records, { indices })).relationships).envelope;
  const selection = [1, 0, 1];
  const saved = scope(selection);
  selection[0] = 0;
  assert.deepEqual(saved.indices, [1, 0, 1]);
  assert(Object.isFrozen(saved.indices));
  assert.notDeepEqual(scope([0]), scope([1]));
  assert.deepEqual(scope([]).indices, []);
  assert.equal(scope(undefined).indices, undefined);
});

test('later queries retain prior scope without advertising old options as current', async t => {
  const { paths } = await example(t);
  const filter = 'from paths where end.name == "Eve" order by depth select .';
  const inputOrder = [3, 2, 1, 0];
  const records = queryPaths(paths, filter, { inputOrder, maxResults: 6 }).value;
  const selected = extractPaths(records, { indices: [] });
  const again = queryPaths(selected, ascending).value;
  assert.equal(again.envelope.inputEnvelope, selected.envelope);
  assert.equal(again.envelope.indices, undefined);
  assert.equal(again.envelope.inputOrder, undefined);
  const graph = subgraph(selected);
  const matches = queryRelationships(graph.relationships, { equals: predicate }).value;
  const count = countValues(matches);
  assert.equal(count.value, 0);
  assert.equal(count.envelope.querySource, undefined);
  assert.equal(count.envelope.inputOrder, undefined);
  const prior = count.envelope.inputEnvelope;
  assert.equal(prior, graph.envelope);
  assert.equal(prior.querySource, filter);
  assert.deepEqual(prior.inputOrder, inputOrder);
  assert.deepEqual(prior.indices, []);
  assert.equal(prior.queryLimits.maxResults, 6);
});
