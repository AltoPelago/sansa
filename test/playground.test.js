import test from 'node:test';
import assert from 'node:assert/strict';
import {parseAddress, parsePositionalAddress, parseQuery, resolveAddress} from '../src/index.js';
import {exampleGroups, examples} from '../tools/playground/examples.mjs';
import {rowsFromNamespace, scopedNamespace, selectionRows} from '../tools/playground/namespace.mjs';
import {playgroundImports} from '../scripts/playground.mjs';
import {mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import vm from 'node:vm';

function fixture() {
  const first = {address: '$.group.items[0]', identity: 'first', value: 'hello', children: []};
  const second = {address: '$.group.items[1]', identity: 'second', value: 'world', children: []};
  const items = {address: '$.group.items', name: 'items', children: [first, second]};
  const group = {address: '$.group', name: 'group', identity: 'group1', children: [items]};
  const root = {address: '$', children: [group]};
  const namespace = {root, children: b => b.children, identity: b => b.identity};
  return {namespace, first, second, items, group};
}

test('playground returns actual bindings and canonical paths after identity selection and reorder', () => {
  const {namespace, first, items} = fixture();
  const select = () => resolveAddress('$.group.items.\\first\\', namespace);
  assert.equal(select().bindings[0], first);
  items.children.reverse();
  first.address = '$.group.items[1]';
  const result = select();
  const rows = selectionRows(result, rowsFromNamespace(namespace));
  assert.equal(rows[0].binding, first);
  assert.equal(rows[0].path, '$.group.items[1]');
});

test('scope root itself is excluded from child identity matching', () => {
  const {namespace, items} = fixture();
  const scoped = scopedNamespace(namespace, '$.group');
  assert.deepEqual(resolveAddress('$.\\group1\\', scoped).bindings, []);
  assert.equal(resolveAddress('$.items', scoped).bindings[0], items);
  assert.equal(resolveAddress('$', scoped).bindings[0], scoped.root);
});

test('scope must resolve one structural binding, not an identity or expansion', () => {
  const {namespace} = fixture();
  for (const scope of ['$.\\group1\\', '$.*', '$.missing', '?']) {
    assert.throws(() => scopedNamespace(namespace, scope));
  }
});

test('real Resolve enforces inspection/ambiguity diagnostics and returns no partial selection', () => {
  const {namespace, second} = fixture();
  const parsed = parseAddress('$.group.items.\\first\\').address;
  const limited = resolveAddress(parsed, namespace, {maxIdentityInspections: 1});
  assert.equal(limited.ok, false);
  assert.equal(limited.errors[0].code, 'SANSA_RESOLVE_IDENTITY_LIMIT_EXCEEDED');
  assert.deepEqual(limited.bindings, []);
  second.identity = 'first';
  const ambiguous = resolveAddress(parsed, namespace);
  assert.equal(ambiguous.errors[0].identity, 'first');
  assert.deepEqual(ambiguous.bindings, []);
});

test('browser import map handles conditional package exports and source cursor subpath', t => {
  const root = mkdtempSync(join(tmpdir(), 'sansa-playground-map-'));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  for (const [dir, pkg] of Object.entries({
    highlight: {name: '@altopelago/aeon-highlight', exports: {'.': './dist/index.js', './element': './dist/element.js'}},
    runtime: {name: '@altopelago/aeon-runtime', exports: {types: './dist/runtime.d.ts', import: './dist/runtime.js'}},
    sdk: {name: '@altopelago/aeon-sdk', exports: {'.': {import: './dist/index.js'}, './sansa': {import: './dist/sansa.js'}}},
  })) {
    const target = join(root, 'implementations/typescript/packages', dir);
    mkdirSync(target, {recursive: true});
    writeFileSync(join(target, 'package.json'), JSON.stringify(pkg));
  }
  const {imports} = playgroundImports(root);
  assert.equal(imports['@altopelago/aeon-highlight'], '/aeon/highlight/index.js');
  assert.equal(imports['@altopelago/aeon-highlight/element'], '/aeon/highlight/element.js');
  assert.equal(imports['@aeon/runtime'], '/aeon/runtime/runtime.js');
  assert.equal(imports['@altopelago/aeon-sdk/sansa'], '/aeon/sdk/sansa.js');
  assert.equal(imports['@altopelago/sansa'], '/src/index.js');
  assert.equal(imports['@altopelago/sansa/parsing/selector-cursor'], '/src/selector-cursor.js');
  assert.equal(imports['@aeon/positional-playground'], '/aeon/experiments/sansa-positional/dist/index.js');
  assert.equal(imports['/aeon/packages/sdk/dist/sansa.js'], imports['@altopelago/aeon-sdk/sansa']);
});

test('website source composer keeps structural IDs on member, list and attribute rows', () => {
  const context = vm.createContext({window: {}, Map});
  vm.runInContext(readFileSync(new URL('../tools/playground/aeon-source-composer.js', import.meta.url), 'utf8'), context);
  const events = [
    {path: '$.group', structuralId: 'group1', value: {type: 'ObjectNode', bindings: []}},
    {path: '$.group.items[0]', structuralId: 'item1', value: {type: 'StringLiteral', value: 'hello'},
      attributes: {unit: {structuralId: 'unit1', value: {type: 'StringLiteral', value: 'cm'}}}},
  ];
  context.input = {aes: events};
  const rows = vm.runInContext('sourceRowsFromRuntimeResult(input)', context);
  assert.equal(rows.find(r => r.path === '$.group').identity, 'group1');
  assert.equal(rows.find(r => r.path === '$.group.items[0]').identity, 'item1');
  assert.equal(rows.find(r => r.identity === 'unit1')?.identity, 'unit1');
});

test('source composer preserves custom Radix16 strings and reserved radix16 literals', () => {
  const context = vm.createContext({window: {}, Map});
  vm.runInContext(readFileSync(new URL('../tools/playground/aeon-source-composer.js', import.meta.url), 'utf8'), context);
  context.input = {aes: [
    {path: '$.custom', datatype: 'Radix16', value: {type: 'StringLiteral', value: 'BEEF'}},
    {path: '$.reserved', datatype: 'radix16', value: {type: 'RadixLiteral', value: 'BEEF'}},
  ]};
  const rows = vm.runInContext('sourceRowsFromRuntimeResult(input)', context);
  assert.equal(rows.find(row => row.path === '$.custom').type, 'StringLiteral');
  assert.equal(rows.find(row => row.path === '$.reserved').type, 'RadixLiteral');
});

test('example categories preserve every sample and keep ranks in experimental Resolve', () => {
  const ids = exampleGroups.flatMap(group => Object.keys(group.examples));
  assert.deepEqual(Object.keys(examples), ids);
  assert.equal(new Set(ids).size, ids.length);
  const ranks = new Set();
  for (const example of Object.values(examples)) {
    if (example.view === 'positional') {
      const parsed = parsePositionalAddress(example.address);
      assert.equal(parsed.ok, true, example.label);
      const rank = parsed.address.steps.find(step => step.type === 'localRank');
      assert.ok(rank, example.label);
      ranks.add(`${rank.direction}:${rank.rank}`);
      assert.equal(parseAddress(example.address).ok, false, example.label);
    } else {
      assert.equal(parseAddress(example.address).ok, true, example.label);
      if (example.view === 'query') assert.equal(parseQuery(example.query).ok, true, example.label);
    }
  }
  assert.deepEqual(ranks, new Set(['first:1', 'last:1', 'first:2', 'last:2']));
});

test('invalid positional syntax stops before importing the host or projecting rows', async () => {
  const controller = readFileSync(new URL('../tools/playground/sansa-playground.js', import.meta.url), 'utf8');
  const resolveNow = controller.slice(controller.indexOf('  async function resolveNow()'), controller.indexOf('  function scheduleResolve()'));
  let diagnostic;
  const context = vm.createContext({
    state: {view: 'positional', mode: 'transport', requestId: 0, rows: ['previous result']},
    loading: {hidden: true},
    source: {value: 'items = [1, 2]'},
    address: {value: '$.items.*&fromFirst(0)'},
    runtimeReady: Promise.resolve({ parsePositionalAddress, runRuntime: () => ({aes: [], meta: {errors: []}}) }),
    mapMode: () => ({runtimeMode: 'transport'}),
    sourceDiagnosticLineOffset: () => 0,
    sourceForMode: text => text,
    showFirstSourceError() {},
    renderParseError: result => { diagnostic = result.errors[0].code; },
  });
  vm.runInContext(resolveNow, context);
  await context.resolveNow();
  assert.equal(diagnostic, 'SANSA_POSITION_INVALID_RANK');
  assert.equal(context.state.rows.length, 0);
  assert.equal(context.loading.hidden, true);
});
