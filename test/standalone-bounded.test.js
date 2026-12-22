import test from 'node:test';
import assert from 'node:assert/strict';
import { queryPaths, extractPaths, endpoints, GraphCycleError } from '@altopelago/sansa/graph';
import { countValues } from '@altopelago/sansa/semantic-values';
import { lookupFixture, plans } from './helpers/standalone-lookup.js';
import { repeatedStarts } from './helpers/standalone-repeated.js';

test('G11 complete inputs distinguish two Carol paths from a genuine zero', async t => {
  const { graph, single } = await lookupFixture(t);
  for (const plan of plans) {
    const local = graph(plan, 1, 2, 3, 4);
    for (const completion of ['strict', 'bounded']) {
      const paths = local.expand(single, { depth: 2, completion });
      assert.equal(paths.occurrences.length, 4);
      for (const [name, expected] of [['Carol', 2], ['Absent', 0]]) {
        const rows = queryPaths(paths, `from paths where end.name == "${name}" order by depth select .`).value;
        const extracted = extractPaths(rows);
        const ends = endpoints(extracted);
        const count = countValues(ends);
        assert.equal(count.value, expected);
        for (const { envelope } of [paths, rows, extracted, ends, count]) {
          assert.equal(envelope.complete, true);
          assert.deepEqual(envelope.reasons, []);
          assert.equal(envelope.completion, completion);
        }
      }
    }
  }
});

test('local completion policy neither admits nor repairs gaps in starts', async t => {
  const { starts, plan } = await repeatedStarts(t, { complete: false, reasons: ['source'] });
  const graph = plan(1);
  assert.throws(() => graph.oneHop(starts, { completion: 'bounded' }), { code: 'incompatible' });
  const paths = graph.oneHop(starts, { completion: 'bounded', allowIncompleteStarts: true });
  assert.equal(paths.occurrences.length, 2);
  assert.equal(paths.envelope.complete, false);
  assert.deepEqual(paths.envelope.reasons, ['source']);
});

test('bounded producers still enforce policy, route, cycle and view checks', async t => {
  const { graph, single, view } = await lookupFixture(t);
  const local = graph('scan', 1, 7);
  const options = { completion: 'bounded' };
  assert.equal(local.enumerate().envelope.completion, 'strict');
  assert.throws(() => local.enumerate({ completion: null }), { code: 'unsupported' });
  assert.throws(() => local.sequence(single, { ...options, declarationIndices: [1] }), { code: 'invalid-mapping' });
  assert.throws(() => local.expand(single, { ...options, depth: 1, cyclePolicy: 'error' }), GraphCycleError);
  const other = await lookupFixture(t);
  assert.throws(() => local.oneHop(other.single, options), { code: 'incompatible' });
  await view.close();
  assert.throws(() => local.enumerate(options), { code: 'unavailable' });
});

test('completion is read once before the live view check even on early stops', async t => {
  for (const operation of ['enumerate', 'oneHop', 'expand', 'sequence']) {
    const { graph, single, view } = await lookupFixture(t);
    const local = graph('scan', 1);
    let reads = 0;
    const options = {
      get completion() {
        reads++;
        void view.close();
        return 'bounded';
      },
      maxFrontier: 0, depth: 1, declarationIndices: [0],
    };
    assert.throws(() => operation === 'enumerate'
      ? local.enumerate(options) : local[operation](single, options), { code: 'unavailable' });
    assert.equal(reads, 1);
  }
});
