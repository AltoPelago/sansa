import test from 'node:test';
import assert from 'node:assert/strict';
import { extractPaths, projectPathDepths, queryPaths, queryRelationships } from '@altopelago/sansa/graph';
import { countValues } from '@altopelago/sansa/semantic-values';
import { projectionFixture, projection } from './helpers/standalone-projections.js';

test('G16 charges enumeration, typed equality and counting at their own boundaries', async t => {
  const { graph } = await projectionFixture(t);
  const filter = { predicateType: 'symbol' };
  const equals = { type: 'symbol', value: 'knows' };
  const symbols = graph.enumerate({ ...filter, maxExamined: 5, maxResults: 3 });
  assert.equal(symbols.occurrences.length, 3);
  assert.throws(() => graph.enumerate({ ...filter, maxExamined: 4 }), { code: 'exhausted' });
  assert.throws(() => graph.enumerate({ ...filter, maxResults: 2 }),
    { code: 'exhausted', used: 2, refused: 3 });

  const query = limits => queryRelationships(symbols, { equals, ...limits });
  assert.throws(() => query({ maxInputs: 2 }), { code: 'exhausted' });
  assert.throws(() => query({ maxResults: 1 }), { code: 'exhausted', used: 1, refused: 2 });
  const result = query({ maxInputs: 3, maxResults: 2 });
  assert(result.ok);
  assert.equal(countValues(result.value, { maxInputs: 2 }).value, 2);
  assert.throws(() => countValues(result.value, { maxInputs: 1 }), { code: 'exhausted', used: 1, refused: 2 });
});

test('G16 repeated intact paths remain separate projection inputs and outputs', async t => {
  const { paths } = await projectionFixture(t);
  const ordered = queryPaths(paths, 'from paths order by depth desc select .');
  assert(ordered.ok);
  // P3 twice and P1 once. Only the repeated route to Carol survives.
  const selected = extractPaths(ordered.value, { indices: [0, 0, 2], maxInputs: 4, maxResults: 3 });
  const repeated = paths.occurrences[2].value;
  assert.equal(selected.occurrences.length, 3);
  assert.equal(selected.occurrences[0].value, repeated);
  assert.equal(selected.occurrences[1].value, repeated);
  assert.equal(selected.occurrences[2].value, paths.occurrences[0].value);
  const project = limits => projectPathDepths(selected, projection, limits);
  assert.throws(() => project({ maxInputs: 2 }), { code: 'exhausted' });
  assert.throws(() => project({ maxResults: 1 }), { code: 'exhausted', used: 1, refused: 2 });
  const result = project({ maxInputs: 3, maxResults: 2 });
  assert(result.ok);
  assert.deepEqual(result.value.occurrences.map(o => o.origins[0].ordinal), [0, 1]);
  for (const [i, row] of result.value.occurrences.entries()) {
    assert.equal(row.value.candidate, repeated);
    assert.equal(row.origins[0].source, selected.occurrences[i].origins[0]);
  }
  assert.equal(countValues(result.value, { maxInputs: 2 }).value, 2);
});
