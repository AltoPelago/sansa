import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateQuery } from '@altopelago/sansa';

test('ordering rejects either container operand without walking descendants, equality still inspects them', () => {
  const containers = ['left', 'right'].map((name, i) => ({
    address: '$.' + name, name, kind: 'object',
    children: [{ address: '$.' + name + '.n', name: 'n', value: i, semanticType: 'number' }],
  }));
  const root = { address: '$', children: containers };
  let reads = 0;
  const namespace = { root, children(binding) {
    if (containers.includes(binding)) reads++;
    return binding.children ?? [];
  } };
  function run(predicate) {
    return evaluateQuery('from $ where ' + predicate + ' select .', namespace);
  }
  for (const op of ['>', '>=', '<', '<=']) {
    for (const expression of ['.left ' + op + ' 1', '1 ' + op + ' .right', '.left ' + op + ' .right']) {
      const result = run(expression);
      assert.equal(result.ok, false);
      assert.equal(result.errors[0].code, 'SANSA_QUERY_EVALUATE_INVALID_COMPARISON');
      assert.equal(reads, 0);
    }
  }
  assert.equal(run('.left == .right').results.length, 0);
  assert.equal(run('.left != .right').results.length, 1);
  assert(reads > 0);
});
