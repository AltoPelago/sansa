import test from 'node:test';
import assert from 'node:assert/strict';
import { projectPathDepths } from '@altopelago/sansa/graph';
import { example } from './helpers/standalone-subgraph.js';

const source = 'from paths where end.depth > 4000 order by depth ' +
  'select { location = end.name oceanDepth = end.depth depth = depth }';
const depths = { Bob: 3999, Carol: 4100, Dave: 4200 };

test('G7 charges all input paths and only surviving results before terminal projection', async t => {
  const { paths } = await example(t, { depths });
  assert.equal(projectPathDepths(paths, source, { maxInputs: 4, maxResults: 3 }).value.occurrences.length, 3);
  assert.equal(projectPathDepths(paths, source.replace('4000', '4200'), { maxResults: 0 }).value.occurrences.length, 0);
  const order = [0, 1, 2, 3];
  Object.defineProperty(order, '0', { get() { assert.fail('read over-limit permutation'); } });
  assert.throws(() => projectPathDepths(paths, source, { inputOrder: order, maxInputs: 3 }), { code: 'exhausted' });
  const missing = await example(t, { depths, omitName: 'Carol' });
  for (const maxResults of [0, 2]) {
    assert.throws(() => projectPathDepths(missing.paths, source, { maxResults }), error => {
      assert.equal(error.code, 'exhausted');
      assert.equal(error.used, maxResults);
      assert.equal(error.refused, maxResults + 1);
      assert(!Object.hasOwn(error, 'value'));
      return true;
    });
  }
});

test('G7 enforces the Path Query source boundary and numeric threshold domain', async t => {
  const { paths } = await example(t, { depths });
  assert(projectPathDepths(paths, source.padEnd(4096)).ok);
  for (const invalid of [source.padEnd(4097), ...['01', '-1', '1.5', '9007199254740992', '4 or true']
    .map(value => source.replace('4000', value))]) {
    assert.throws(() => projectPathDepths(paths, invalid), { code: 'unsupported' });
  }
});
