import test from 'node:test';
import assert from 'node:assert/strict';
import { subgraph, queryPaths, extractPaths } from '@altopelago/sansa/graph';
import { example } from './helpers/standalone-subgraph.js';

const source = 'from paths order by depth desc select .';

test('G20 charges one combined member pool, with no partial result on failure', async t => {
  const { paths } = await example(t);
  const ordered = extractPaths(queryPaths(paths, source).value);
  for (const input of [paths, ordered]) {
    const atLimit = subgraph(input, { maxResults: 8, maxInputs: 4, maxContributors: 16 });
    assert.equal(atLimit.nodes.occurrences.length, 4);
    assert.equal(atLimit.relationships.occurrences.length, 4);
    assert.equal(atLimit.envelope.subgraphLimits.maxResults, 8);
    for (const maxResults of [0, 1, 7]) {
      assert.throws(() => subgraph(input, { maxResults }), error => {
        assert.equal(error.code, 'exhausted');
        assert.equal(error.used, maxResults);
        assert.equal(error.refused, maxResults + 1);
        assert.deepEqual(Object.keys(error).sort(), ['code', 'name', 'refused', 'used']);
        return true;
      });
    }
    assert.throws(() => subgraph(input, { maxInputs: 3 }), { code: 'exhausted' });
    assert.throws(() => subgraph(input, { maxContributors: 15 }), { code: 'exhausted' });
  }
});

test('each repeated visit charges contributor work only', async t => {
  const { paths } = await example(t);
  const records = queryPaths(paths, source).value;
  const input = extractPaths(records, { indices: [0, 1, 2, 3, 2] });
  const result = subgraph(input, { maxResults: 8, maxContributors: 19 });
  assert.equal(result.relationships.occurrences[0].origins.length, 4);
  assert.equal(result.nodes.occurrences[0].origins.length, 5);
  assert.throws(() => subgraph(input, { maxContributors: 18 }), { code: 'exhausted' });
  const empty = extractPaths(records, { indices: [], maxResults: 0 });
  const zero = subgraph(empty, { maxResults: 0, maxContributors: 0, maxInputs: 0 });
  assert.equal(zero.nodes.occurrences.length + zero.relationships.occurrences.length, 0);
});

test('depth ordering and indexed extraction enforce independent allowances', async t => {
  const { paths } = await example(t);
  assert.throws(() => queryPaths(paths, source, { maxResults: 3 }), { code: 'exhausted' });
  const records = queryPaths(paths, source).value;
  const indices = [0, 1, 2, 3, 3];
  Object.defineProperty(indices, '0', { get() { assert.fail('read oversized selection'); } });
  assert.throws(() => extractPaths(records, { indices, maxResults: 4 }), { code: 'exhausted' });
  assert.throws(() => extractPaths(records, { indices: [], maxInputs: 3 }), { code: 'exhausted' });
});
