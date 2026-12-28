import test from 'node:test';
import assert from 'node:assert/strict';
import { snapshotObservation as observe } from '../scripts/snapshot-observations.mjs';

test('standalone rendering and tree survive separately from clause rejection', () => {
  const expression = '.color == #Ff_00_Aa';
  const {result} = observe('query', {expression}, 'expression');
  assert.equal(result.canonical, '.color == #ff00aa');
  assert.equal(result.right.kind, 'hex');
  assert.equal(result.right.value, 'ff00aa');
  assert.equal(result.left.type, 'resolutionExpression');
  const bad = observe('query', {source: 'from $.users.*'}, 'clauses');
  assert.equal(bad.errors[0].code, 'SANSA_QUERY_EXPECTED_SELECT');
  assert.equal(bad.result, null);
});

test('evaluation reports resolved bindings and the first exhausted budget', () => {
  const f = {
    namespace: 'demo', source: 'from $.items.* select .',
    environment: {id: 'demo', root: {address: '$', children: [
      {name: 'items', address: '$.items', children: [1, 2].map((value, index) =>
        ({address: '$.items[' + index + ']', index, value}))},
    ]}},
  };
  const rows = observe('query', f, 'evaluate').result;
  assert.deepEqual(rows.map(row => row.value.addresses), [['$.items[0]'], ['$.items[1]']]);
  f.options = {budget: {maxFromBindings: 1}};
  const bad = observe('query', f, 'evaluate');
  assert.equal(bad.result, null);
  assert.equal(bad.errors[0].budget, 'maxFromBindings');
  assert.equal(bad.errors[0].limit, 1);
  assert.equal(bad.errors[0].observed, 2);
  assert.equal(bad.errors[0].phase, 'from');
});

test('instruction lowering and mutation planning have independent outcomes', () => {
  const environment = {id: 'demo', root: {address: '$', children: [{address: '$.x', name: 'x', value: 'a'}]}};
  const f = {namespace: 'demo', environment, source: 'replace $.x with "b"', mode: 'lower'};
  const lowered = observe('instruction', f, 'lowering');
  assert.equal(lowered.ok, true);
  const planned = observe('mutate', {environment, namespace: 'demo', mode: 'plan',
    operation: {op: 'replace', target: '$.x', value: 'b'}}, 'planning');
  assert.equal(planned.result.operations[0].target, '$.x');
  assert.equal(environment.root.children[0].value, 'a');
});

test('clause observations retain address and expression trees alongside renderings', () => {
  const source = 'from $.users.* where .active == true order by .name desc, .id select .name';
  const {result} = observe('query', {source}, 'clauses');
  assert.equal(result.trees.from.type, 'SansaAddress');
  assert.equal(result.trees.where.operator, '==');
  assert.deepEqual(result.trees.order.map(key => key.canonical), ['.name', '.id']);
  assert.equal(result.trees.select.canonical, result.select);
  const dynamic = observe('query', {source: 'from path($.params.source) select .sku'}, 'clauses');
  assert.equal(dynamic.result.trees.from.name, 'path');
  assert.equal(dynamic.result.trees.where, undefined);
});
