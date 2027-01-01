import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { firstQueryExampleName, queryExampleGroups, queryExamples } from '../tools/query-web/examples.mjs';
import {
  evaluateQueryForWorkbench,
  loadAeonAesRuntime,
  namespaceFromAeonSource,
  namespaceFromFilmSource,
  namespaceFromTelexSource,
  parseQueryForWorkbench,
} from '../tools/query-web/runtime.mjs';

const runtimeModuleUrl = new URL('../tools/query-web/runtime.mjs', import.meta.url).href;

const FILM_SCALAR = Uint8Array.from(
  '4f5f5fff010012000109242e6d6573736167650568656c6c6f'.match(/../gu) ?? [],
  (pair) => Number.parseInt(pair, 16),
);
const FILM_PARTIAL_SCALAR = Uint8Array.from(
  '4f5f5fff01010e6165732e7061727469616c2e763112000109242e6d6573736167650568656c6c6f'.match(/../gu) ?? [],
  (pair) => Number.parseInt(pair, 16),
);

const defaultParamsSource = [
  'source:sansa = $.inventory.items.*',
  'field:sansa = ?.sku',
  'statusField:sansa = ?.status',
  'sortField:sansa = ?.qty',
  'name:string = "Adapter"',
].join('\n');

let aeonRuntimeProbe;

async function hasAeonRuntime() {
  if (aeonRuntimeProbe !== undefined) return aeonRuntimeProbe;
  try {
    const result = await namespaceFromAeonSource('probe:string = "ok"');
    aeonRuntimeProbe = result.ok
      ? { ok: true }
      : { ok: false, message: result.errors?.[0]?.message ?? 'AEON runtime unavailable' };
  } catch (error) {
    aeonRuntimeProbe = {
      ok: false,
      message: error instanceof Error ? error.message : 'AEON runtime unavailable',
    };
  }
  return aeonRuntimeProbe;
}

function testAeonRuntime(name, fn) {
  test(name, async (t) => {
    const runtime = await hasAeonRuntime();
    if (!runtime.ok) {
      t.skip(runtime.message);
      return;
    }

    await fn(t);
  });
}

let telexRuntimeProbe;

async function hasTelexRuntime() {
  if (telexRuntimeProbe !== undefined) return telexRuntimeProbe;
  const result = await namespaceFromTelexSource('telex.aes=1\n');
  telexRuntimeProbe = result.ok
    ? { ok: true }
    : { ok: false, message: result.errors?.[0]?.message ?? 'Telex runtime unavailable' };
  return telexRuntimeProbe;
}

function testTelexRuntime(name, fn) {
  test(name, async (t) => {
    const runtime = await hasTelexRuntime();
    if (!runtime.ok) {
      t.skip(runtime.message);
      return;
    }
    await fn(t);
  });
}

let filmRuntimeProbe;

async function hasFilmRuntime() {
  if (filmRuntimeProbe !== undefined) return filmRuntimeProbe;
  const result = await namespaceFromFilmSource(FILM_SCALAR);
  filmRuntimeProbe = result.ok
    ? { ok: true }
    : { ok: false, message: result.errors?.[0]?.message ?? 'Film runtime unavailable' };
  return filmRuntimeProbe;
}

function testFilmRuntime(name, fn) {
  test(name, async (t) => {
    const runtime = await hasFilmRuntime();
    if (!runtime.ok) {
      t.skip(runtime.message);
      return;
    }
    await fn(t);
  });
}

test('query web runtime parses query summaries', () => {
  const result = parseQueryForWorkbench('from $.inventory.items.* select .sku');

  assert.equal(result.ok, true, JSON.stringify(result.errors ?? []));
  assert.deepEqual(result.query, {
    canonical: 'from $.inventory.items.*\nselect .sku',
    clauses: ['from', 'select'],
    from: '$.inventory.items.*',
    select: '.sku',
  });
  assert.match(result.inspect, /canonical: from \$\.inventory\.items\.\*\nselect \.sku/);
  assert.match(result.inspect, /select: \.sku/);
});

testAeonRuntime('query web runtime evaluates against AEON source', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.aeon', import.meta.url), 'utf8');
  const result = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.inventory.items.* where contains(.sku, "B") select .sku',
  });

  assert.equal(result.ok, true, JSON.stringify(result.errors ?? []));
  assert.equal(result.count, 1);
  assert.equal(result.text, '$.inventory.items[1].sku = "B-200"');
  assert.match(result.inspect, /Result 1/);
  assert.match(result.inspect, /candidate: \$\.inventory\.items\[1\]/);
  assert.match(result.inspect, /candidate\.representationKind: object/);
  assert.match(result.inspect, /value: bindingSet \(1 binding\)/);
  assert.match(result.inspect, /- \$\.inventory\.items\[1\]\.sku/);
  assert.match(result.inspect, /binding\.semanticType: string/);
  assert.match(result.inspect, /binding\.representationKind: string/);
  assert.match(result.inspect, /binding\.value: "B-200"/);
  assert.equal(result.results[0].type, 'queryResult');
  assert.equal(result.results[0].address, '$.inventory.items[1]');
  assert.deepEqual(result.results[0].value.bindings, [
    {
      address: '$.inventory.items[1].sku',
      name: 'sku',
      semanticType: 'string',
      representationKind: 'string',
      value: 'B-200',
    },
  ]);
});

testAeonRuntime('query web runtime compares and projects AEON numbers losslessly', async () => {
  const source = 'values:list<number> = [9007199254740992, 9007199254740993]';
  const result = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.values.* where . == 9007199254740993 select .',
  });

  assert.equal(result.ok, true, JSON.stringify(result.errors ?? []));
  assert.equal(result.count, 1);
  assert.equal(result.text, '$.values[1] = 9007199254740993');
  assert.equal(result.results[0].value.bindings[0].value, '9007199254740993');
  assert.equal(result.results[0].value.bindings[0].numericLexeme, '9007199254740993');
});

testTelexRuntime('query web runtime evaluates directly against Telex AES', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.telex.aes', import.meta.url), 'utf8');
  const result = await evaluateQueryForWorkbench({
    sourceKind: 'telex',
    source,
    query: 'from $.inventory.items.* where contains(.sku, "B") select .sku',
  });

  assert.equal(result.ok, true, JSON.stringify(result.errors ?? []));
  assert.equal(result.sourceKind, 'telex');
  assert.equal(result.count, 1);
  assert.equal(result.text, '$.inventory.items[1].sku = "B-200"');
  assert.equal(result.results[0].binding.representationKind, 'ObjectNode');
  assert.equal(result.results[0].value.bindings[0].representationKind, 'StringLiteral');
});

testTelexRuntime('query web runtime preserves symbolic Telex scalars', async () => {
  const source = [
    'telex.aes=1',
    '',
    'path=$.stage',
    'kind=SymbolicLiteral',
    'datatype=symbol',
    'value=in review|blocked',
    '',
  ].join('\n');
  const result = await evaluateQueryForWorkbench({
    sourceKind: 'telex',
    source,
    query: String.raw`from $.stage%symbol where . == |in review\|blocked| select .`,
  });

  assert.equal(result.ok, true, JSON.stringify(result.errors ?? []));
  assert.equal(result.count, 1);
  assert.equal(result.text, String.raw`$.stage = |in review\|blocked|`);
});

testTelexRuntime('portable namespace compares and projects numeric lexemes losslessly', async () => {
  const source = [
    'telex.aes=1',
    '',
    'path=$.values',
    'kind=ListNode',
    '',
    'path=$.values[0]',
    'kind=NumberLiteral',
    'datatype=number',
    'value=9007199254740992',
    '',
    'path=$.values[1]',
    'kind=NumberLiteral',
    'datatype=number',
    'value=9007199254740993',
    '',
  ].join('\n');
  const result = await evaluateQueryForWorkbench({
    sourceKind: 'telex',
    source,
    query: 'from $.values.* where . == 9007199254740993 select .',
  });

  assert.equal(result.ok, true, JSON.stringify(result.errors ?? []));
  assert.equal(result.count, 1);
  assert.equal(result.text, '$.values[1] = 9007199254740993');
  assert.equal(result.results[0].value.bindings[0].value, '9007199254740993');
  assert.equal(result.results[0].value.bindings[0].numericLexeme, '9007199254740993');
});

testTelexRuntime('portable namespace applies exact, lower-first, and portable %kind matching', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.telex.aes', import.meta.url), 'utf8');
  for (const kind of ['ObjectNode', 'objectNode', 'object']) {
    const result = await evaluateQueryForWorkbench({
      sourceKind: 'telex',
      source,
      query: `from $.types%${kind}\nselect .`,
    });
    assert.equal(result.ok, true, `${kind}: ${JSON.stringify(result.errors ?? [])}`);
    assert.equal(result.count, 1, kind);
    assert.equal(result.results[0].binding.representationKind, 'ObjectNode', kind);
  }
});

testTelexRuntime('portable namespace keeps identities outside path identity and attaches children directly to nodes', async () => {
  const source = [
    'telex.aes=1',
    '',
    'path=$.page',
    'kind=NodeLiteral',
    'identity=NODE',
    'tag=page',
    '',
    'path=$.page.@.x',
    'kind=NumberLiteral',
    'identity=ATTRIBUTE',
    'value=2',
    '',
    'path=$.page[0]',
    'kind=StringLiteral',
    'identity=CHILD',
    'value=hello',
    '',
  ].join('\n');
  const result = await namespaceFromTelexSource(source);

  assert.equal(result.ok, true, JSON.stringify(result.errors ?? []));
  const page = result.namespace.root.children[0];
  const child = page.children[0];
  const attribute = page.attributeSpace.children[0];
  assert.deepEqual(
    [page.address, page.identity, page.nodeTag],
    ['$.page', 'NODE', 'page'],
  );
  assert.deepEqual(
    [child.address, child.identity],
    ['$.page[0]', 'CHILD'],
  );
  assert.deepEqual(
    [attribute.address, attribute.identity],
    ['$.page.@.x', 'ATTRIBUTE'],
  );
  assert.equal(result.namespace.parent(child), page);
  assert.equal(result.namespace.parent(attribute), page.attributeSpace);

  const selected = await evaluateQueryForWorkbench({
    sourceKind: 'telex',
    source,
    query: 'from $.page select .[0]%StringLiteral',
  });
  assert.equal(selected.ok, true, JSON.stringify(selected.errors ?? []));
  assert.equal(selected.results[0].binding.identity, 'NODE');
  assert.equal(selected.results[0].value.bindings[0].identity, 'CHILD');
  assert.equal(selected.results[0].value.bindings[0].address, '$.page[0]');
});

testTelexRuntime('portable namespace rejects partial streams without external state', async () => {
  const result = await namespaceFromTelexSource([
    'telex.aes=1',
    'profile=aes.partial.v1',
    '',
    'path=$.missing.child',
    'kind=StringLiteral',
    'value=value',
    '',
  ].join('\n'));

  assert.equal(result.ok, false);
  assert.equal(result.errors[0].code, 'SANSA_QUERY_WORKBENCH_PARTIAL_AES_UNSUPPORTED');
});

testTelexRuntime('workbench portable equality retains intrinsic tags at indexed occurrences', async t => {
  const different = [
    'telex.aes=1',
    'path=$.xml\nkind=NodeLiteral\ntag=xml',
    'path=$.xml[0]\nkind=NodeLiteral\ntag=first',
    'path=$.xml[1]\nkind=NodeLiteral\ntag=second',
  ].join('\n\n') + '\n';
  const { module: aes } = await loadAeonAesRuntime();
  const validation = aes.validateTelex(different);
  if (validation.diagnostics.some(({code, field}) => code === 'AES_UNKNOWN_FIELD' && field === 'tag')) {
    t.skip('The loaded AES reader is the pre-revision portable runtime');
    return;
  }
  assert.deepEqual(validation.diagnostics, []);
  const mounted = await namespaceFromTelexSource(different);
  assert.equal(mounted.ok, true, JSON.stringify(mounted.errors));
  assert.deepEqual(mounted.namespace.root.children[0].children.map(binding => [binding.address, binding.nodeTag]),
    [['$.xml[0]', 'first'], ['$.xml[1]', 'second']]);
  for (const [source, expected] of [[different, 0], [different.replace('tag=second', 'tag=first'), 1]]) {
    const result = await evaluateQueryForWorkbench({
      sourceKind: 'telex',
      source,
      query: 'from $.xml where ?[0] == ?[1] select ?',
    });
    assert.equal(result.ok, true, JSON.stringify(result.errors));
    assert.equal(result.count, expected);
  }
});

testFilmRuntime('query web runtime dispatches Film bytes through the portable namespace', async () => {
  const result = await evaluateQueryForWorkbench({
    sourceKind: 'film',
    source: FILM_SCALAR,
    query: 'from $.message select .',
  });

  assert.equal(result.ok, true, JSON.stringify(result.errors ?? []));
  assert.equal(result.sourceKind, 'film');
  assert.equal(result.count, 1);
  assert.equal(result.text, '$.message = "hello"');
  assert.equal(result.results[0].binding.representationKind, 'StringLiteral');
});

test('optional AES runtime discovery supports an import-only package installed by the caller', () => {
  const project = mkdtempSync(join(tmpdir(), 'sansa-import-only-runtime-'));
  const packageRoot = join(project, 'node_modules', '@altopelago', 'aeon-aes');
  mkdirSync(join(packageRoot, 'dist'), { recursive: true });
  writeFileSync(join(packageRoot, 'package.json'), JSON.stringify({
    name: '@altopelago/aeon-aes',
    type: 'module',
    exports: {
      '.': {
        types: './dist/index.d.ts',
        import: './dist/index.js',
      },
    },
  }));
  writeFileSync(
    join(packageRoot, 'dist', 'index.js'),
    'export const installedRuntimeMarker = "import-only";\n',
  );

  const probe = [
    `const runtime = await import(${JSON.stringify(runtimeModuleUrl)});`,
    'const loaded = await runtime.loadAeonAesRuntime();',
    'if (!loaded.ok) { console.error(loaded.message); process.exit(1); }',
    'console.log(loaded.module.installedRuntimeMarker);',
  ].join('\n');
  const result = spawnSync(process.execPath, ['--input-type=module', '--eval', probe], {
    env: { ...process.env, SANSA_AEON_AES_MODULE: '' },
    cwd: project,
    encoding: 'utf8',
  });

  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), 'import-only');
});

test('optional AEON Core discovery supports an import-only package installed by the caller', () => {
  const project = mkdtempSync(join(tmpdir(), 'sansa-import-only-core-'));
  const packageRoot = join(project, 'node_modules', '@altopelago', 'aeon-core');
  mkdirSync(join(packageRoot, 'dist'), { recursive: true });
  writeFileSync(join(packageRoot, 'package.json'), JSON.stringify({
    name: '@altopelago/aeon-core',
    type: 'module',
    exports: {
      '.': {
        types: './dist/index.d.ts',
        import: './dist/index.js',
      },
    },
  }));
  writeFileSync(
    join(packageRoot, 'dist', 'index.js'),
    [
      'export function compile(source, options) {',
      '  if (options?.target !== "legacy") throw new Error("Expected explicit legacy grammar");',
      '  return { errors: [{ code: "MOCK_CORE_LOADED", message: "loaded" }], events: [] };',
      '}',
      'export function formatPath() { return "$"; }',
      '',
    ].join('\n'),
  );

  const probe = [
    `const runtime = await import(${JSON.stringify(runtimeModuleUrl)});`,
    'const result = await runtime.namespaceFromAeonSource("probe = 1");',
    'console.log(result.errors?.[0]?.code);',
  ].join('\n');
  const result = spawnSync(process.execPath, ['--input-type=module', '--eval', probe], {
    env: { ...process.env, SANSA_AEON_CORE_MODULE: '' },
    cwd: project,
    encoding: 'utf8',
  });

  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), 'MOCK_CORE_LOADED');
});

testFilmRuntime('portable namespace rejects partial Film streams without external state', async () => {
  const result = await namespaceFromFilmSource(FILM_PARTIAL_SCALAR);

  assert.equal(result.ok, false);
  assert.equal(result.errors[0].code, 'SANSA_QUERY_WORKBENCH_PARTIAL_AES_UNSUPPORTED');
});

testAeonRuntime('query web runtime evaluates AEON toggle literal comparisons', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.aeon', import.meta.url), 'utf8');
  const result = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.consent\nwhere . == yes\nselect .',
  });

  assert.equal(result.ok, true, JSON.stringify(result.errors ?? []));
  assert.equal(result.count, 1);
  assert.equal(result.text, '$.consent = yes');

  const notCoerced = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.fallbackConsent\nwhere . == yes\nselect .',
  });

  assert.equal(notCoerced.ok, true, JSON.stringify(notCoerced.errors ?? []));
  assert.equal(notCoerced.count, 0);

  const booleanComparison = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.consent\nwhere . == true\nselect .',
  });

  assert.equal(booleanComparison.ok, false);
  assert.equal(booleanComparison.errors[0].code, 'SANSA_QUERY_EVALUATE_INVALID_COMPARISON');
});

testAeonRuntime('query web runtime preserves AEON scalar value families', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.aeon', import.meta.url), 'utf8');
  const hexFilter = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.types.*%hex\nselect .',
  });

  assert.equal(hexFilter.ok, true, JSON.stringify(hexFilter.errors ?? []));
  assert.equal(hexFilter.text, [
    '$.types.color = #ff00aa',
    '$.types.colorCopy = #ff00aa',
  ].join('\n'));

  const hexEquality = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.types.color\nwhere . == $.types.colorCopy\nselect .',
  });
  assert.equal(hexEquality.ok, true, JSON.stringify(hexEquality.errors ?? []));
  assert.equal(hexEquality.count, 1);

  const hexLiteralEquality = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.types.color\nwhere . == #ff00aa\nselect .',
  });
  assert.equal(hexLiteralEquality.ok, true, JSON.stringify(hexLiteralEquality.errors ?? []));
  assert.equal(hexLiteralEquality.text, '$.types.color = #ff00aa');

  const radixLiteralEquality = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.types.mask\nwhere . == %ff00aa\nselect .',
  });
  assert.equal(radixLiteralEquality.ok, true, JSON.stringify(radixLiteralEquality.errors ?? []));
  assert.equal(radixLiteralEquality.count, 0);

  const radixReservedLabelFilter = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.types.*#radix8\nselect .',
  });
  assert.equal(radixReservedLabelFilter.ok, true, JSON.stringify(radixReservedLabelFilter.errors ?? []));
  assert.equal(radixReservedLabelFilter.text, '$.types.octal = %70');

  const encodingLiteralEquality = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.types.payload\nwhere . == &QmFzZTY0IQ==\nselect .',
  });
  assert.equal(encodingLiteralEquality.ok, true, JSON.stringify(encodingLiteralEquality.errors ?? []));
  assert.equal(encodingLiteralEquality.text, '$.types.payload = &QmFzZTY0IQ==');

  const separatorLiteralEquality = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.types.version\nwhere . == ^0.11.0\nselect .',
  });
  assert.equal(separatorLiteralEquality.ok, true, JSON.stringify(separatorLiteralEquality.errors ?? []));
  assert.equal(separatorLiteralEquality.text, '$.types.version = ^0.11.0');

  const symbolLiteralEquality = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: String.raw`from $.types.*#symbol%symbol
where . == |in review\|blocked|
select .`,
  });
  assert.equal(symbolLiteralEquality.ok, true, JSON.stringify(symbolLiteralEquality.errors ?? []));
  assert.equal(symbolLiteralEquality.text, String.raw`$.types.stage = |in review\|blocked|`);

  const symbolStringComparison = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.types.stage\nwhere . == "in review|blocked"\nselect .',
  });
  assert.equal(symbolStringComparison.ok, false);
  assert.equal(symbolStringComparison.errors[0].code, 'SANSA_QUERY_EVALUATE_INVALID_COMPARISON');

  const customSymbolRepresentation = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source: 'stage:workflowStage = |approved|',
    query: 'from $.stage%symbol\nwhere . == |approved|\nselect .',
  });
  assert.equal(customSymbolRepresentation.ok, true, JSON.stringify(customSymbolRepresentation.errors ?? []));
  assert.equal(customSymbolRepresentation.text, '$.stage = |approved|');

  const customSymbolSemanticFilter = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source: 'stage:workflowStage = |approved|',
    query: 'from $.stage#symbol\nselect .',
  });
  assert.equal(customSymbolSemanticFilter.ok, true, JSON.stringify(customSymbolSemanticFilter.errors ?? []));
  assert.equal(customSymbolSemanticFilter.count, 0);

  const hexRadixComparison = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.types.color\nwhere . == $.types.mask\nselect .',
  });
  assert.equal(hexRadixComparison.ok, false);
  assert.equal(hexRadixComparison.errors[0].code, 'SANSA_QUERY_EVALUATE_INVALID_COMPARISON');

  const temporalComparison = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.types.released\nwhere . == $.types.released\nselect .',
  });
  assert.equal(temporalComparison.ok, true, JSON.stringify(temporalComparison.errors ?? []));
  assert.equal(temporalComparison.text, '$.types.released = 2026-07-25');

  const temporalLiteralComparison = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.types.*#date\nwhere . > 2025-01-01\nselect .',
  });
  assert.equal(temporalLiteralComparison.ok, true, JSON.stringify(temporalLiteralComparison.errors ?? []));
  assert.equal(temporalLiteralComparison.text, '$.types.released = 2026-07-25');

  const timeLiteralComparison = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.types.window\nwhere . >= 09:00:00Z\nselect .',
  });
  assert.equal(timeLiteralComparison.ok, true, JSON.stringify(timeLiteralComparison.errors ?? []));
  assert.equal(timeLiteralComparison.text, '$.types.window = 09:30:00Z');

  const temporalRelationProjection = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source: [
      'types:object = {',
      '  window:time = 09:Z',
      '  point:time = 09:30Z',
      '}',
    ].join('\n'),
    query: 'from $.types\nselect { relation = temporalRelation(.window, .point) }',
  });
  assert.equal(temporalRelationProjection.ok, true, JSON.stringify(temporalRelationProjection.errors ?? []));
  assert.equal(temporalRelationProjection.text, '$.types = {"relation":"contains"}');

  const datetimeLiteralComparison = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.types.stamp\nwhere . == 2026-07-25T09:30:00Z\nselect .',
  });
  assert.equal(datetimeLiteralComparison.ok, true, JSON.stringify(datetimeLiteralComparison.errors ?? []));
  assert.equal(datetimeLiteralComparison.text, '$.types.stamp = 2026-07-25T09:30:00Z');

  const wtcLiteralComparison = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.types.zone\nwhere . == 2026-07-25T09:30:00Z&Australia/Melbourne\nselect .',
  });
  assert.equal(wtcLiteralComparison.ok, true, JSON.stringify(wtcLiteralComparison.errors ?? []));
  assert.equal(wtcLiteralComparison.text, '$.types.zone = 2026-07-25T09:30:00Z&Australia/Melbourne');

  const temporalCrossFamilyComparison = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.types.stamp\nwhere . > $.types.released\nselect .',
  });
  assert.equal(temporalCrossFamilyComparison.ok, false);
  assert.equal(temporalCrossFamilyComparison.errors[0].code, 'SANSA_QUERY_EVALUATE_INVALID_COMPARISON');

  const numericSubtypeFilter = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.types.*#int32\nwhere . >= 2\nselect .',
  });
  assert.equal(numericSubtypeFilter.ok, true, JSON.stringify(numericSubtypeFilter.errors ?? []));
  assert.equal(numericSubtypeFilter.text, '$.types.count = 2');

  const numericSubtypeComparison = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.types\nwhere .count < .ratio and .capacity > .ratio\nselect .count',
  });
  assert.equal(numericSubtypeComparison.ok, true, JSON.stringify(numericSubtypeComparison.errors ?? []));
  assert.equal(numericSubtypeComparison.text, '$.types.count = 2');

  const numberAliasFilter = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.types.*#n\nwhere . > $.types.count\nselect .',
  });
  assert.equal(numberAliasFilter.ok, true, JSON.stringify(numberAliasFilter.errors ?? []));
  assert.equal(numberAliasFilter.text, '$.types.aliasNumber = 9');

  const boolAliasFilter = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.types.*#bool\nwhere . == true\nselect .',
  });
  assert.equal(boolAliasFilter.ok, true, JSON.stringify(boolAliasFilter.errors ?? []));
  assert.equal(boolAliasFilter.text, '$.types.approved = true');

  const stringFamilyAliasFilter = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.types.*#prose\nwhere . == "hello prose"\nselect .',
  });
  assert.equal(stringFamilyAliasFilter.ok, true, JSON.stringify(stringFamilyAliasFilter.errors ?? []));
  assert.equal(stringFamilyAliasFilter.text, '$.types.summary = "hello prose"');

  const encodingAliasFilter = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.types.*#base64\nwhere . == &QmFzZTY0IQ==\nselect .',
  });
  assert.equal(encodingAliasFilter.ok, true, JSON.stringify(encodingAliasFilter.errors ?? []));
  assert.equal(encodingAliasFilter.text, '$.types.payloadBase64 = &QmFzZTY0IQ==');

  const embedAliasFilter = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.types.*#embed\nselect .',
  });
  assert.equal(embedAliasFilter.ok, true, JSON.stringify(embedAliasFilter.errors ?? []));
  assert.equal(embedAliasFilter.text, '$.types.payloadEmbed = &QmFzZTY0IQ==');

  const inlineAliasFilter = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.types.*#inline\nselect .',
  });
  assert.equal(inlineAliasFilter.ok, true, JSON.stringify(inlineAliasFilter.errors ?? []));
  assert.equal(inlineAliasFilter.text, '$.types.payloadInline = &QmFzZTY0IQ==');

  const separatorAliasFilter = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.types.*#kadot\nwhere . > ^3.0.0\nselect .',
  });
  assert.equal(separatorAliasFilter.ok, true, JSON.stringify(separatorAliasFilter.errors ?? []));
  assert.equal(separatorAliasFilter.text, '$.types.semver = ^3.14.15');

  const sansaSemanticFilter = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.types.*#sansa\nselect .',
  });
  assert.equal(sansaSemanticFilter.ok, true, JSON.stringify(sansaSemanticFilter.errors ?? []));
  assert.equal(sansaSemanticFilter.text, '$.types.selector = $.inventory.items.*.sku');

  const sansaRepresentationFilter = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.types.*%sansa\nselect .',
  });
  assert.equal(sansaRepresentationFilter.ok, true, JSON.stringify(sansaRepresentationFilter.errors ?? []));
  assert.equal(sansaRepresentationFilter.text, '$.types.selector = $.inventory.items.*.sku');

  const nullGenericFilter = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.inventory.items.*\nwhere exists(.status#null) and isNullReason(.status, "notSet")\nselect .sku',
  });
  assert.equal(nullGenericFilter.ok, true, JSON.stringify(nullGenericFilter.errors ?? []));
  assert.equal(nullGenericFilter.text, '$.inventory.items[0].sku = "A-100"');

  const nanGenericFilter = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.inventory.items.*\nwhere exists(.metric#nan) and isNaN(.metric)\nselect .sku',
  });
  assert.equal(nanGenericFilter.ok, true, JSON.stringify(nanGenericFilter.errors ?? []));
  assert.equal(nanGenericFilter.text, '$.inventory.items[2].sku = "C-300"');

  const infinityGenericFilter = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.inventory.items.*\nwhere exists(.ceiling#infinity) and isInfinity(.ceiling)\nselect .sku',
  });
  assert.equal(infinityGenericFilter.ok, true, JSON.stringify(infinityGenericFilter.errors ?? []));
  assert.equal(infinityGenericFilter.text, '$.inventory.items[3].sku = "D-250"');

  const nullLiteralComparison = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.inventory.items[0].status\nwhere . == !notSet\nselect .',
  });
  assert.equal(nullLiteralComparison.ok, false);
  assert.equal(nullLiteralComparison.errors[0].code, 'SANSA_QUERY_EVALUATE_INVALID_COMPARISON');

  const aeonishRendering = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.types.*\nselect .',
  });
  assert.equal(aeonishRendering.ok, true, JSON.stringify(aeonishRendering.errors ?? []));
  assert.match(aeonishRendering.text, /\$\.types\.mask = %ff00aa/);
  assert.match(aeonishRendering.text, /\$\.types\.octal = %70/);
  assert.match(aeonishRendering.text, /\$\.types\.payload = &QmFzZTY0IQ==/);
  assert.match(aeonishRendering.text, /\$\.types\.version = \^0\.11\.0/);
  assert.match(aeonishRendering.text, /\$\.types\.released = 2026-07-25/);
  assert.match(aeonishRendering.text, /\$\.types\.window = 09:30:00Z/);
  assert.match(aeonishRendering.text, /\$\.types\.stamp = 2026-07-25T09:30:00Z/);
  assert.match(aeonishRendering.text, /\$\.types\.zone = 2026-07-25T09:30:00Z&Australia\/Melbourne/);
  assert.match(aeonishRendering.text, /\$\.types\.count = 2/);
  assert.match(aeonishRendering.text, /\$\.types\.capacity = 8/);
  assert.match(aeonishRendering.text, /\$\.types\.ratio = 2.5/);
  assert.match(aeonishRendering.text, /\$\.types\.aliasNumber = 9/);
  assert.match(aeonishRendering.text, /\$\.types\.approved = true/);
  assert.match(aeonishRendering.text, /\$\.types\.note = "hello trimtick"/);
  assert.match(aeonishRendering.text, /\$\.types\.summary = "hello prose"/);
  assert.match(aeonishRendering.text, /\$\.types\.payloadBase64 = &QmFzZTY0IQ==/);
  assert.match(aeonishRendering.text, /\$\.types\.payloadEmbed = &QmFzZTY0IQ==/);
  assert.match(aeonishRendering.text, /\$\.types\.payloadInline = &QmFzZTY0IQ==/);
  assert.match(aeonishRendering.text, /\$\.types\.semver = \^3\.14\.15/);
  assert.match(aeonishRendering.text, /\$\.types\.selector = \$\.inventory\.items\.\*\.sku/);

  const referenceForm = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.targetClone\nwhere . == $.targetClone\nselect .',
  });
  assert.equal(referenceForm.ok, true, JSON.stringify(referenceForm.errors ?? []));
  assert.equal(referenceForm.text, '$.targetClone = ~target');

  const referenceFormKindIsNotCoerced = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.targetPointer\nwhere . == $.targetClone\nselect .',
  });
  assert.equal(referenceFormKindIsNotCoerced.ok, true, JSON.stringify(referenceFormKindIsNotCoerced.errors ?? []));
  assert.equal(referenceFormKindIsNotCoerced.count, 0);

  const cloneReferenceFilter = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.*%cloneReference\nselect .',
  });
  assert.equal(cloneReferenceFilter.ok, true, JSON.stringify(cloneReferenceFilter.errors ?? []));
  assert.equal(cloneReferenceFilter.text, '$.targetClone = ~target');

  const pointerReferenceFilter = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.*%pointerReference\nselect .',
  });
  assert.equal(pointerReferenceFilter.ok, true, JSON.stringify(pointerReferenceFilter.errors ?? []));
  assert.equal(pointerReferenceFilter.text, '$.targetPointer = ~>target');

  const followedReference = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.targetClone\nwhere follow(.) == 7\nselect follow(.)',
  });
  assert.equal(followedReference.ok, true, JSON.stringify(followedReference.errors ?? []));
  assert.equal(followedReference.text, '$.target = 7');
});

test('query web runtime applies explicit value semantics profiles', async () => {
  const source = JSON.stringify({
    root: {
      address: '$',
      representationKind: 'object',
      children: [
        {
          name: 'labels',
          address: '$.labels',
          representationKind: 'list',
          children: [
            {
              index: 0,
              address: '$.labels[0]',
              representationKind: 'object',
              children: [
                {
                  name: 'value',
                  address: '$.labels[0].value',
                  semanticType: 'string',
                  representationKind: 'string',
                  value: 'zebre',
                },
              ],
            },
            {
              index: 1,
              address: '$.labels[1]',
              representationKind: 'object',
              children: [
                {
                  name: 'value',
                  address: '$.labels[1].value',
                  semanticType: 'string',
                  representationKind: 'string',
                  value: 'éclair',
                },
              ],
            },
          ],
        },
      ],
    },
  });

  const defaultResult = await evaluateQueryForWorkbench({
    sourceKind: 'json',
    source,
    query: 'from $.labels.*\norder by .value asc\nselect .value',
    valueSemantics: 'aeon.value.string.codepoint.v1',
  });
  assert.equal(defaultResult.ok, true, JSON.stringify(defaultResult.errors ?? []));
  assert.equal(defaultResult.text, [
    '$.labels[0].value = "zebre"',
    '$.labels[1].value = "éclair"',
  ].join('\n'));
  assert.equal(defaultResult.valueSemantics, 'aeon.value.string.codepoint.v1');

  const frenchResult = await evaluateQueryForWorkbench({
    sourceKind: 'json',
    source,
    query: 'from $.labels.*\norder by .value asc\nselect .value',
    valueSemantics: 'aeon.value.string.locale.fr.v1',
  });
  assert.equal(frenchResult.ok, true, JSON.stringify(frenchResult.errors ?? []));
  assert.equal(frenchResult.text, [
    '$.labels[1].value = "éclair"',
    '$.labels[0].value = "zebre"',
  ].join('\n'));
  assert.equal(frenchResult.valueSemantics, 'aeon.value.string.locale.fr.v1');
});

testAeonRuntime('query web runtime applies value semantics profiles to ordered function projections', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.aeon', import.meta.url), 'utf8');
  const query = 'from $.labels.*\norder by .value asc\nselect upper(.value)';

  const codepointResult = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query,
    valueSemantics: 'aeon.value.string.codepoint.v1',
  });
  assert.equal(codepointResult.ok, true, JSON.stringify(codepointResult.errors ?? []));
  assert.equal(codepointResult.text, [
    '$.labels[2] = "ADAPTER"',
    '$.labels[0] = "ZEBRE"',
    '$.labels[1] = "ÉCLAIR"',
  ].join('\n'));
  assert.equal(codepointResult.valueSemantics, 'aeon.value.string.codepoint.v1');

  const frenchResult = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query,
    valueSemantics: 'aeon.value.string.locale.fr.v1',
  });
  assert.equal(frenchResult.ok, true, JSON.stringify(frenchResult.errors ?? []));
  assert.equal(frenchResult.text, [
    '$.labels[2] = "ADAPTER"',
    '$.labels[1] = "ÉCLAIR"',
    '$.labels[0] = "ZEBRE"',
  ].join('\n'));
  assert.equal(frenchResult.valueSemantics, 'aeon.value.string.locale.fr.v1');
});

testAeonRuntime('query web runtime applies exact same-base radix numeric semantics', async () => {
  const result = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source: 'price:decimal = %19.9900',
    query: 'from $.price where . == %19.99 select .',
    valueSemantics: 'radix-numeric',
  });

  assert.equal(result.ok, true, JSON.stringify(result.errors ?? []));
  assert.equal(result.count, 1);
  assert.equal(result.text, '$.price = %19.9900');
  assert.equal(result.results[0].binding.radixBase, 10);
});

testAeonRuntime('query web runtime requires base metadata for custom Radix16', async () => {
  for (const datatype of ['radix16', 'Radix16']) {
    const source = 'mask:' + datatype + ' = %F';
    const result = await evaluateQueryForWorkbench({
      sourceKind: 'aeon',
      source,
      query: 'from $.mask where . == %F select .',
      valueSemantics: 'radix-numeric',
    });
    if (datatype === 'radix16') {
      assert.equal(result.ok, true, JSON.stringify(result.errors ?? []));
      assert.equal(result.count, 1);
      assert.equal(result.results[0].binding.radixBase, 16);
    } else {
      assert.equal(result.ok, false);
      assert.match(result.errors[0].message, /requires a resolved base/u);
    }
  }
});

testAeonRuntime('query web runtime applies natural ASCII value semantics profiles', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.aeon', import.meta.url), 'utf8');
  const query = 'from $.parts.*\norder by .value asc\nselect .value';

  const codepointResult = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query,
    valueSemantics: 'aeon.value.string.codepoint.v1',
  });
  assert.equal(codepointResult.ok, true, JSON.stringify(codepointResult.errors ?? []));
  assert.equal(codepointResult.text, [
    '$.parts[2].value = "part-1"',
    '$.parts[0].value = "part-10"',
    '$.parts[1].value = "part-2"',
  ].join('\n'));

  const naturalResult = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query,
    valueSemantics: 'aeon.value.string.natural.ascii.v1',
  });
  assert.equal(naturalResult.ok, true, JSON.stringify(naturalResult.errors ?? []));
  assert.equal(naturalResult.text, [
    '$.parts[2].value = "part-1"',
    '$.parts[1].value = "part-2"',
    '$.parts[0].value = "part-10"',
  ].join('\n'));
  assert.equal(naturalResult.valueSemantics, 'aeon.value.string.natural.ascii.v1');
});

testAeonRuntime('query web runtime keeps numeric representation filters separate from numeric specials', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.aeon', import.meta.url), 'utf8');
  const numbers = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $\nselect $.inventory.items.**%number',
  });

  assert.equal(numbers.ok, true, JSON.stringify(numbers.errors ?? []));
  assert.equal(numbers.text, [
    '$.inventory.items[0].metric = 10',
    '$.inventory.items[0].qty = 1',
    '$.inventory.items[1].qty = 4',
    '$.inventory.items[2].qty = 8',
    '$.inventory.items[3].id = 3',
    '$.inventory.items[3].qty = 4',
  ].join('\n'));
  assert.doesNotMatch(numbers.text, /NaN|Infinity/);

  const specials = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $\nselect $.inventory.items.**%nan',
  });

  assert.equal(specials.ok, true, JSON.stringify(specials.errors ?? []));
  assert.equal(specials.text, '$.inventory.items[2].metric = NaN');

  const infinity = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $\nselect $.inventory.items.**%infinity',
  });

  assert.equal(infinity.ok, true, JSON.stringify(infinity.errors ?? []));
  assert.equal(infinity.text, '$.inventory.items[3].ceiling = Infinity');
});

testAeonRuntime('query web runtime evaluates parent traversal against AEON source', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.aeon', import.meta.url), 'utf8');
  const result = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.inventory.items[1].sku\nselect .^.qty',
  });

  assert.equal(result.ok, true, JSON.stringify(result.errors ?? []));
  assert.equal(result.text, '$.inventory.items[1].qty = 4');
});

testAeonRuntime('query web runtime evaluates objectFrom against AEON source', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.aeon', import.meta.url), 'utf8');
  const structuralEquality = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.table\nwhere .header == .header\nselect .header',
  });

  assert.equal(structuralEquality.ok, true, JSON.stringify(structuralEquality.errors ?? []));
  assert.equal(structuralEquality.text, '$.table.header');

  const objectFilter = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.containers#object\nselect .',
  });
  assert.equal(objectFilter.ok, true, JSON.stringify(objectFilter.errors ?? []));
  assert.equal(objectFilter.text, '$.containers');

  const objectAliasFilter = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.containers.*#obj\nselect .',
  });
  assert.equal(objectAliasFilter.ok, true, JSON.stringify(objectAliasFilter.errors ?? []));
  assert.equal(objectAliasFilter.text, '$.containers.record');

  const envelopeFilter = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.containers.*#envelope\nselect .',
  });
  assert.equal(envelopeFilter.ok, true, JSON.stringify(envelopeFilter.errors ?? []));
  assert.equal(envelopeFilter.text, '$.containers.packet');

  const compactObjectAliasFilter = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.containers.*#o\nselect .',
  });
  assert.equal(compactObjectAliasFilter.ok, true, JSON.stringify(compactObjectAliasFilter.errors ?? []));
  assert.equal(compactObjectAliasFilter.text, '$.containers.compact');

  const listFilter = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.containers.*#list\nselect .',
  });
  assert.equal(listFilter.ok, true, JSON.stringify(listFilter.errors ?? []));
  assert.equal(listFilter.text, '$.containers.series');

  const tupleFilter = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.containers.*#tuple\nselect .',
  });
  assert.equal(tupleFilter.ok, true, JSON.stringify(tupleFilter.errors ?? []));
  assert.equal(tupleFilter.text, '$.containers.pair');

  const nodeFilter = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.containers.*#node\nselect .',
  });
  assert.equal(nodeFilter.ok, true, JSON.stringify(nodeFilter.errors ?? []));
  assert.equal(nodeFilter.text, '$.containers.nodeValue');

  const objectRepresentationFilter = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.containers.*%object\nselect .',
  });
  assert.equal(objectRepresentationFilter.ok, true, JSON.stringify(objectRepresentationFilter.errors ?? []));
  assert.equal(objectRepresentationFilter.text, [
    '$.containers.record',
    '$.containers.packet',
    '$.containers.compact',
  ].join('\n'));

  const listRepresentationFilter = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.containers.*%list\nselect .',
  });
  assert.equal(listRepresentationFilter.ok, true, JSON.stringify(listRepresentationFilter.errors ?? []));
  assert.equal(listRepresentationFilter.text, '$.containers.series');

  const tupleRepresentationFilter = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.containers.*%tuple\nselect .',
  });
  assert.equal(tupleRepresentationFilter.ok, true, JSON.stringify(tupleRepresentationFilter.errors ?? []));
  assert.equal(tupleRepresentationFilter.text, '$.containers.pair');

  const nodeRepresentationFilter = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.containers.*%node\nselect .',
  });
  assert.equal(nodeRepresentationFilter.ok, true, JSON.stringify(nodeRepresentationFilter.errors ?? []));
  assert.equal(nodeRepresentationFilter.text, '$.containers.nodeValue');

  const result = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.table.content.*\nselect objectFrom($.table.header.*, .*)',
  });

  assert.equal(result.ok, true, JSON.stringify(result.errors ?? []));
  assert.equal(result.text, [
    '$.table.content[0] = {"name":"Bob","age":22}',
    '$.table.content[1] = {"name":"Alice","age":31}',
  ].join('\n'));

  const ageOnly = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.table.content.*\nselect objectFrom($.table.header[1], .[1])',
  });

  assert.equal(ageOnly.ok, true, JSON.stringify(ageOnly.errors ?? []));
  assert.equal(ageOnly.text, [
    '$.table.content[0] = {"age":22}',
    '$.table.content[1] = {"age":31}',
  ].join('\n'));

  const fieldsFrom = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.table.content.*\nselect fieldsFrom($.table.header.*, .*, "age")',
  });

  assert.equal(fieldsFrom.ok, true, JSON.stringify(fieldsFrom.errors ?? []));
  assert.equal(fieldsFrom.text, [
    '$.table.content[0] = {"age":22}',
    '$.table.content[1] = {"age":31}',
  ].join('\n'));
});

testAeonRuntime('query web runtime evaluates contains over binding sets and the current binding', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.aeon', import.meta.url), 'utf8');
  const itemResult = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: [
      'from $.inventory.items.*',
      'where any(contains(.roles.*, "min"))',
      'select { sku = .sku name = .name }',
    ].join('\n'),
  });

  assert.equal(itemResult.ok, true, JSON.stringify(itemResult.errors ?? []));
  assert.equal(itemResult.text, [
    '$.inventory.items[0] = {"sku":"A-100","name":"Adapter"}',
    '$.inventory.items[3] = {"sku":"D-250","name":"Driver"}',
  ].join('\n'));

  const roleResult = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: [
      'from $.inventory.items.*.roles.*',
      'where contains(., "min")',
      'select .',
    ].join('\n'),
  });

  assert.equal(roleResult.ok, true, JSON.stringify(roleResult.errors ?? []));
  assert.equal(roleResult.text, [
    '$.inventory.items[0].roles[0] = "admin"',
    '$.inventory.items[3].roles[0] = "admin"',
    '$.inventory.items[3].roles[1] = "admin"',
  ].join('\n'));
});

testAeonRuntime('query web runtime renders AEON-style text values', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.aeon', import.meta.url), 'utf8');
  const result = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.inventory.items.* select { sku = .sku status = fallback(.status, "missing") }',
  });

  assert.equal(result.ok, true, JSON.stringify(result.errors ?? []));
  assert.equal(result.text, [
    '$.inventory.items[0] = {"sku":"A-100","status":!notSet}',
    '$.inventory.items[1] = {"sku":"B-200","status":"active"}',
    '$.inventory.items[2] = {"sku":"C-300","status":"missing"}',
    '$.inventory.items[3] = {"sku":"D-250","status":!notApplicable}',
  ].join('\n'));
});

testAeonRuntime('query web runtime evaluates resolveChild and fallback in one projection', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.aeon', import.meta.url), 'utf8');
  const result = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: [
      'from $.inventory.items.*',
      'where .qty >= 4',
      'select { sku = .sku category = resolveChild($.inventory.categoryLabels, .category) status = fallback(.status, "missing") }',
    ].join('\n'),
  });

  assert.equal(result.ok, true, JSON.stringify(result.errors ?? []));
  assert.equal(result.text, [
    '$.inventory.items[1] = {"sku":"B-200","category":"Hardware","status":"active"}',
    '$.inventory.items[2] = {"sku":"C-300","category":"Hardware","status":"missing"}',
    '$.inventory.items[3] = {"sku":"D-250","category":"Tooling","status":!notApplicable}',
  ].join('\n'));
});

test('query web runtime activates structured address literals from JSON fixtures', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.json', import.meta.url), 'utf8');
  const result = await evaluateQueryForWorkbench({
    sourceKind: 'json',
    source,
    query: 'from $.inventory.items[1] select path($.<"params">.field)',
  });

  assert.equal(result.ok, true, JSON.stringify(result.errors ?? []));
  assert.equal(result.text, '$.inventory.items[1].sku = "B-200"');
});

test('query web runtime activates dynamic from path sources from JSON fixtures', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.json', import.meta.url), 'utf8');
  const parsed = parseQueryForWorkbench('from path($.<"params">.source) where .qty >= 4 select .sku');
  assert.equal(parsed.ok, true, JSON.stringify(parsed.errors ?? []));
  assert.match(parsed.inspect, /from: path\(\$\.<"params">\.source\)/);

  const result = await evaluateQueryForWorkbench({
    sourceKind: 'json',
    source,
    query: 'from path($.<"params">.source) where .qty >= 4 select .sku',
  });

  assert.equal(result.ok, true, JSON.stringify(result.errors ?? []));
  assert.equal(result.text, [
    '$.inventory.items[1].sku = "B-200"',
    '$.inventory.items[2].sku = "C-300"',
    '$.inventory.items[3].sku = "D-250"',
  ].join('\n'));
});

test('query web runtime keeps JSON fixture parity for table and label examples', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.json', import.meta.url), 'utf8');
  const objectFrom = await evaluateQueryForWorkbench({
    sourceKind: 'json',
    source,
    query: 'from $.table.content.* select objectFrom($.table.header.*, .*)',
  });

  assert.equal(objectFrom.ok, true, JSON.stringify(objectFrom.errors ?? []));
  assert.equal(objectFrom.text, [
    '$.table.content[0] = {"name":"Bob","age":22}',
    '$.table.content[1] = {"name":"Alice","age":31}',
  ].join('\n'));

  const unicodeOrder = await evaluateQueryForWorkbench({
    sourceKind: 'json',
    source,
    query: [
      'from $.labels.*',
      'order by .value asc',
      'select .value',
    ].join('\n'),
  });

  assert.equal(unicodeOrder.ok, true, JSON.stringify(unicodeOrder.errors ?? []));
  assert.equal(unicodeOrder.text, [
    '$.labels[2].value = "adapter"',
    '$.labels[0].value = "zebre"',
    '$.labels[1].value = "éclair"',
  ].join('\n'));

  const duplicateHeader = await evaluateQueryForWorkbench({
    sourceKind: 'json',
    source,
    query: 'from $.table.content[0] select objectFrom($.table.duplicateHeader.*, .*)',
  });

  assert.equal(duplicateHeader.ok, false);
  assert.equal(duplicateHeader.errors[0].code, 'SANSA_QUERY_EVALUATE_INVALID_FUNCTION_CALL');
  assert.match(duplicateHeader.text, /duplicate key 'name'/);
});

testAeonRuntime('query web runtime mounts AEON params as a local address space', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.aeon', import.meta.url), 'utf8');
  const result = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    paramsSource: defaultParamsSource,
    query: [
      'from path($.<"params">.source)',
      'where isValue(path($.<"params">.statusField))',
      'order by path($.<"params">.sortField) asc',
      'select path($.<"params">.field)',
    ].join('\n'),
  });

  assert.equal(result.ok, true, JSON.stringify(result.errors ?? []));
  assert.equal(result.text, '$.inventory.items[1].sku = "B-200"');
  assert.deepEqual(result.sourceDiagnostics, [
    {
      code: 'SANSA_QUERY_WORKBENCH_PARAMS_MOUNTED',
      message: 'Mounted $.<"params"> local space.',
    },
  ]);

  const scalarParam = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    paramsSource: defaultParamsSource,
    query: [
      'from $.inventory.items.*',
      'where .name == $.<"params">.name',
      'select .sku',
    ].join('\n'),
  });

  assert.equal(scalarParam.ok, true, JSON.stringify(scalarParam.errors ?? []));
  assert.equal(scalarParam.text, '$.inventory.items[0].sku = "A-100"');
});

testAeonRuntime('query web runtime reports params diagnostics', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.aeon', import.meta.url), 'utf8');
  const result = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    paramsSource: 'source:sansa = $.items[01]',
    query: 'from $.inventory.items.* select .sku',
  });

  assert.equal(result.ok, false);
  assert.match(result.errors[0].code, /^PARAMS_/);
  assert.match(result.text, /PARAMS_/);
});

test('query web example catalog is grouped and uniquely keyed', () => {
  assert.equal(firstQueryExampleName(), 'directExpansion');
  assert.deepEqual(queryExampleGroups.map((group) => group.label), [
    'Resolution',
    'Attributes',
    'Predicates',
    'Functions',
    'Ordering',
    'Value Families',
    'Value Semantics',
    'Pipeline',
    'Recipes',
    'Diagnostics',
  ]);

  const names = queryExampleGroups.flatMap((group) => group.examples.map((example) => example.name));
  assert.equal(new Set(names).size, names.length);
  assert.deepEqual(Object.keys(queryExamples), names);
});

test('query web profile picker exposes every catalogued value-semantics profile', () => {
  const html = readFileSync(new URL('../tools/query-web/index.html', import.meta.url), 'utf8');
  const profiles = new Set(queryExampleGroups.flatMap((group) => group.examples)
    .map((example) => example.valueSemantics)
    .filter(Boolean));
  for (const profile of profiles) {
    assert.match(html, new RegExp(`value="${escapeRegExp(profile)}"`), profile);
  }
});

testAeonRuntime('query web runtime exercises workbench examples', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.aeon', import.meta.url), 'utf8');
  const cases = queryExampleGroups.flatMap((group) => group.examples)
    .filter((example) => example.expected);

  for (const entry of cases) {
    const result = await evaluateQueryForWorkbench({
      sourceKind: 'aeon',
      source,
      paramsSource: defaultParamsSource,
      query: entry.query,
      valueSemantics: entry.valueSemantics ?? '',
    });

    assert.equal(result.ok, entry.expected.ok, `${entry.name}: ${JSON.stringify(result.errors ?? [])}`);
    if (entry.expected.ok) {
      assert.equal(result.count, entry.expected.count, entry.name);
    } else {
      assert.equal(result.errors[0].code, entry.expected.code, entry.name);
    }
    assert.match(result.text, new RegExp(escapeRegExp(entry.expected.includes)), entry.name);
  }
});

testAeonRuntime('query web runtime reports AEON source diagnostics', async () => {
  const result = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source: 'inventory = { items:list<object> = [] }',
    query: 'from $.inventory.items.* select .sku',
  });

  assert.equal(result.ok, false);
  assert.equal(result.errors[0].code, 'UNTYPED_VALUE_IN_STRICT_MODE');
  assert.match(result.text, /UNTYPED_VALUE_IN_STRICT_MODE:/);
});

testAeonRuntime('query web runtime preserves query diagnostic context', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.aeon', import.meta.url), 'utf8');
  const result = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    query: 'from $.inventory.items.* where .sku select .sku',
  });

  assert.equal(result.ok, false);
  assert.equal(result.errors[0].code, 'SANSA_QUERY_EVALUATE_EXPECTED_BOOLEAN');
  assert.equal(result.errors[0].phase, 'where');
  assert.equal(result.errors[0].candidateAddress, '$.inventory.items[0]');
  assert.equal(
    result.text,
    'SANSA_QUERY_EVALUATE_EXPECTED_BOOLEAN [where] at $.inventory.items[0]: Expected Boolean query value',
  );
});

testAeonRuntime('query web runtime applies validation policy', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.aeon', import.meta.url), 'utf8');
  const safe = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    policy: 'validation',
    query: 'from $.inventory.items.* where .qty >= 4 select .sku',
  });

  assert.equal(safe.ok, true, JSON.stringify(safe.errors ?? []));
  assert.equal(safe.count, 3);

  const rejected = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    policy: 'validation',
    query: 'from $.inventory.items.* select { sku = .sku qty = .qty }',
  });

  assert.equal(rejected.ok, false);
  assert.equal(rejected.errors[0].code, 'SANSA_QUERY_POLICY_VIOLATION');
  assert.equal(rejected.errors[0].phase, 'policy');
  assert.match(rejected.text, /SANSA_QUERY_POLICY_VIOLATION \[policy\]/);
});

testAeonRuntime('query web runtime can disable transform extensions', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.aeon', import.meta.url), 'utf8');
  const result = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    transformExtensions: false,
    query: 'from $.table.content.* select objectFrom($.table.header.*, .*)',
  });

  assert.equal(result.ok, false);
  assert.equal(result.errors[0].code, 'SANSA_QUERY_EVALUATE_UNSUPPORTED_EXTENSION');
  assert.equal(result.errors[0].extension, 'sansa.transform.objectFrom');
  assert.match(result.text, /SANSA_QUERY_EVALUATE_UNSUPPORTED_EXTENSION \[select\]/);
});

testAeonRuntime('query web runtime applies evaluation budgets', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.aeon', import.meta.url), 'utf8');
  const result = await evaluateQueryForWorkbench({
    sourceKind: 'aeon',
    source,
    budget: { maxFromBindings: 3 },
    query: 'from $.inventory.items.* select .sku',
  });

  assert.equal(result.ok, false);
  assert.equal(result.errors[0].code, 'SANSA_QUERY_BUDGET_EXCEEDED');
  assert.equal(result.errors[0].phase, 'from');
  assert.equal(result.errors[0].budget, 'maxFromBindings');
  assert.equal(result.errors[0].limit, 3);
  assert.equal(result.errors[0].observed, 4);
  assert.match(result.text, /SANSA_QUERY_BUDGET_EXCEEDED \[from\]/);
});

test('query web runtime formats parse diagnostics as text', () => {
  const result = parseQueryForWorkbench('from $.inventory.items.*');

  assert.equal(result.ok, false);
  assert.equal(result.errors[0].code, 'SANSA_QUERY_EXPECTED_SELECT');
  assert.match(result.text, /SANSA_QUERY_EXPECTED_SELECT index/);
});

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

testTelexRuntime('inventory Telex exposes the same direct node content as the native fixture', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.telex.aes', import.meta.url), 'utf8');
  const result = await evaluateQueryForWorkbench({
    sourceKind: 'telex', source, query: 'from $.containers.nodeValue select .[0]',
  });
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.equal(result.text, '$.containers.nodeValue[0] = "hello"');
  const legacy = await namespaceFromTelexSource('telex.aes=1\n\npath=$.page\nkind=NodeLiteral\n\npath=$.page[0]\nkind=NodeHead\nvalue=page\n');
  assert.equal(legacy.ok, false);
  assert.ok(legacy.errors.some(error => error.code === 'AES_INVALID_TAG'));
});

testAeonRuntime('legacy header fields stay outside payload and mounted parameter bindings', async () => {
  const header = 'aeon:mode="strict"\n';
  const select = (source, query, paramsSource) => evaluateQueryForWorkbench({
    sourceKind: 'aeon', source, query, paramsSource,
  });
  const miss = await select(header + 'x:number=1', 'from $.mode select .');
  assert.equal(miss.ok, true);
  assert.equal(miss.count, 0);
  const hit = await select(header + 'mode:string="body"', 'from $.mode select .');
  assert.equal(hit.text, '$.mode = "body"');
  const params = await select('x:number=1', 'from $.<"params">.mode select .', header + 'mode:string="param"');
  assert.equal(params.text, '$.<"params">.mode = "param"');
});

testAeonRuntime('legacy AEON rejects malformed UTF-16 before compiling source or parameters', async () => {
  for (const source of ['\ud800'.repeat(2000), 'name:string="\udc00"']) {
    const result = await namespaceFromAeonSource(source);
    assert.equal(result.ok, false);
    assert.deepEqual(result.errors.map(error => error.code), ['INVALID_UNICODE_SCALAR']);
  }
  const params = await evaluateQueryForWorkbench({
    sourceKind: 'json', source: '{}', query: 'from $ select .', paramsSource: 'key:string="\ud800"',
  });
  assert.equal(params.ok, false);
  assert.equal(params.errors[0].code, 'PARAMS_INVALID_UNICODE_SCALAR');
  assert.equal((await namespaceFromAeonSource('name:string="🌿"')).ok, true);
});

testAeonRuntime('legacy diagnostics keep rejected supplementary characters intact', async () => {
  for (const [source, expected] of [
    ['🌿🌺§', ['🌿', '🌺', '§']],
    ['x:string="🌷\\🌿"', ['🌿']],
  ]) {
    const result = await namespaceFromAeonSource(source);
    assert.equal(result.ok, false);
    assert.deepEqual(result.errors.map(({ span }) => source.slice(span.start.offset, span.end.offset)), expected);
    for (const [index, error] of result.errors.entries()) {
      assert.ok(error.message.includes(expected[index]));
      assert.equal(error.span.end.column - error.span.start.column, expected[index].length);
    }
    assert.ok(result.text.isWellFormed());
  }
});
