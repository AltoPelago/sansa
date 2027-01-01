import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { firstMutateExampleId, mutateExampleGroups, mutateExamples } from '../tools/mutate-web/examples.mjs';
import { runMutationForWorkbench } from '../tools/mutate-web/runtime.mjs';
import { loadAeonAesRuntime, namespaceFromAeonSource } from '../tools/query-web/runtime.mjs';

const MUTATE_WORKBENCH_PHASES = new Set(['parse', 'lower', 'plan', 'policy', 'target', 'apply']);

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
  const result = await loadAeonAesRuntime();
  telexRuntimeProbe = result.ok
    ? { ok: true }
    : { ok: false, message: result.message ?? 'Telex runtime unavailable' };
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

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

test('mutate web example catalog is grouped and uniquely keyed', () => {
  assert.equal(firstMutateExampleId(), 'replace-sku');
  assert.ok(mutateExampleGroups.length > 0);
  assert.equal(
    mutateExampleGroups.reduce((count, group) => count + group.examples.length, 0),
    mutateExamples.length,
  );

  const ids = mutateExamples.map((example) => example.id);
  assert.equal(new Set(ids).size, ids.length);

  for (const example of mutateExamples) {
    assert.match(example.id, /^[a-z0-9-]+$/);
    assert.equal(typeof example.label, 'string');
    assert.ok(example.label.length > 0);
    assert.equal(typeof example.group, 'string');
    assert.ok(example.variants.structured || example.variants.instruction);
    for (const variant of Object.values(example.variants)) {
      assert.ok(Object.hasOwn(variant, 'request'));
      assert.equal(typeof variant.expected?.ok, 'boolean');
      if (variant.expected?.ok === false) {
        assert.ok(
          MUTATE_WORKBENCH_PHASES.has(variant.expected.phase),
          `${example.id} failing examples must declare a documented phase`,
        );
      }
      if (variant.options?.targetFormat !== undefined) {
        assert.ok(['aeon', 'json'].includes(variant.options.targetFormat));
      }
    }
  }

  const byId = new Map(mutateExamples.map((example) => [example.id, example]));
  assert.equal(byId.get('target-aeon-container-generic-ok')?.variants.instruction.options.targetFormat, 'aeon');
  assert.equal(byId.get('target-json-parameterized-object-fail')?.variants.instruction.options.targetFormat, 'json');
  assert.equal(byId.get('target-json-node-fail')?.variants.instruction.options.targetFormat, 'json');
  assert.equal(byId.get('target-json-quoted-field-node-fail')?.variants.instruction.options.targetFormat, 'json');
  assert.equal(byId.get('target-json-reference-fail')?.variants.instruction.options.targetFormat, 'json');
  assert.equal(byId.get('target-aeon-known-kind-mismatch-fail')?.variants.structured.options.targetFormat, 'aeon');
  assert.equal(byId.get('create-object-quoted-field')?.group, 'Typed Values');
  assert.equal(byId.get('create-kind')?.group, 'Attributes and Kinds');
  assert.equal(byId.get('target-aeon-known-kind-mismatch-fail')?.group, 'Target Surfaces');
  assert.equal(byId.get('instruction-duplicate-object-field-fail')?.group, 'Instruction Diagnostics');
  assert.equal(byId.get('instruction-lower-target-miss')?.variants.instruction.expected.phase, 'lower');
  assert.equal(byId.get('instruction-lower-anchor-miss')?.variants.instruction.expected.phase, 'lower');
  assert.equal(byId.get('target-json-reference-fail')?.group, 'Target Surfaces');
  assert.equal(byId.get('policy-explicit-deny-sku')?.group, 'Policy Boundaries');
});

testAeonRuntime('prose and trimtick writers preserve decoded gutters, edge newlines, and escapes', async () => {
  const values = ['\nhello', '\n\nhello', '  hello\n world\n hello', '\t hello\n\t world\n\t hello', 'first\n\nsecond', 'first\n  second', 'path\\`tick\r\n\tend', '', ' \t '];
  const operations = ['prose', 'trimtick'].flatMap((datatype) => values.map((value, index) => ({
    op: 'create', parent: '$', name: `${datatype}${index}`, datatype, value,
  })));
  const source = 'saved:prose = >`\\n  saved\\n`\nprobe:string = "old"\n';
  const before = await namespaceFromAeonSource(source);
  const result = await runMutationForWorkbench({ source, mode: 'apply', requestSource: JSON.stringify({ operations }) });
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  const reparsed = await namespaceFromAeonSource(result.source);
  assert.equal(reparsed.ok, true, JSON.stringify(reparsed.errors));
  const byName = new Map(reparsed.namespace.root.children.map((entry) => [entry.name, entry]));
  assert.equal(byName.get('saved').value, before.namespace.root.children.find((entry) => entry.name === 'saved').value);
  for (const operation of operations) assert.equal(byName.get(operation.name).value, operation.value, operation.name);
  for (const datatype of ['prose', 'trimtick']) for (const value of ['hello\n', '\n\n', 'first\n \t\nlast']) {
    const rejected = await runMutationForWorkbench({ source, mode: 'apply', requestSource: JSON.stringify({ op: 'create', parent: '$', name: 'bad', datatype, value }) });
    assert.equal(rejected.ok, false, `${datatype}:${JSON.stringify(value)}`);
    assert.equal(rejected.phase, 'target');
    assert.equal(rejected.errors[0].code, 'SANSA_MUTATE_TARGET_UNSUPPORTED_VALUE');
  }
});

testAeonRuntime('mutate web runtime exercises declared catalog expectations', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.aeon', import.meta.url), 'utf8');
  for (const example of mutateExamples) {
    for (const [kind, variant] of Object.entries(example.variants)) {
      const expected = variant.expected;
      const result = await runMutationForWorkbench({
        source,
        mode: 'plan',
        requestKind: kind,
        requestSource: kind === 'instruction' ? variant.request : JSON.stringify(variant.request),
        options: variant.options ?? {},
      });
      const label = `${example.id}:${kind}`;
      assert.equal(result.ok, expected.ok, `${label}\n${JSON.stringify(result.errors ?? [])}`);
      if (Object.hasOwn(expected, 'phase')) assert.equal(result.phase, expected.phase, label);
      if (expected.code !== undefined) assert.equal(result.errors?.[0]?.code, expected.code, label);
      if (expected.targetFormat !== undefined) {
        assert.equal(result.errors?.[0]?.targetFormat, expected.targetFormat, label);
      }
      if (expected.datatype !== undefined) assert.equal(result.errors?.[0]?.datatype, expected.datatype, label);
      if (expected.budget !== undefined) assert.equal(result.errors?.[0]?.budget, expected.budget, label);
      if (expected.operationIndex !== undefined) {
        assert.equal(result.errors?.[0]?.operationIndex, expected.operationIndex, label);
      }
      if (expected.ruleIndex !== undefined) assert.equal(result.errors?.[0]?.ruleIndex, expected.ruleIndex, label);
      if (expected.operationCount !== undefined) {
        assert.equal(result.plan?.operations?.length, expected.operationCount, label);
      }
      for (const snippet of expected.textIncludes ?? []) {
        assert.match(result.text ?? '', new RegExp(escapeRegExp(snippet)), label);
      }
      for (const snippet of expected.sourceIncludes ?? []) {
        assert.match(result.source ?? '', new RegExp(escapeRegExp(snippet)), label);
      }
    }
  }
});

testAeonRuntime('mutate web runtime exercises declared catalog apply expectations', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.aeon', import.meta.url), 'utf8');
  for (const example of mutateExamples) {
    for (const [kind, variant] of Object.entries(example.variants)) {
      if (variant.applyExpected === undefined) continue;
      const expected = variant.applyExpected;
      const result = await runMutationForWorkbench({
        source,
        mode: 'apply',
        requestKind: kind,
        requestSource: kind === 'instruction' ? variant.request : JSON.stringify(variant.request),
        options: variant.options ?? {},
      });
      const label = `${example.id}:${kind}`;
      assert.equal(result.ok, expected.ok, `${label}\n${JSON.stringify(result.errors ?? [])}`);
      if (expected.operationStatuses !== undefined) {
        assert.deepEqual(
          (result.result?.operationResults ?? []).map((entry) => entry.status),
          expected.operationStatuses,
          label,
        );
      }
      for (const snippet of expected.textIncludes ?? []) {
        assert.match(result.text ?? '', new RegExp(escapeRegExp(snippet)), label);
      }
      for (const snippet of expected.sourceIncludes ?? []) {
        assert.match(result.source ?? '', new RegExp(escapeRegExp(snippet)), label);
      }
      for (const snippet of expected.sourceExcludes ?? []) {
        assert.doesNotMatch(result.source ?? '', new RegExp(escapeRegExp(snippet)), label);
      }
      if (result.ok && result.source !== undefined) {
        const rendered = await namespaceFromAeonSource(result.source);
        assert.equal(rendered.ok, true, `${label}\n${JSON.stringify(rendered.errors ?? [])}`);
      }
    }
  }
});

testAeonRuntime('mutate web runtime plans structured mutation requests', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.aeon', import.meta.url), 'utf8');
  const result = await runMutationForWorkbench({
    source,
    mode: 'plan',
    requestSource: JSON.stringify({
      operations: [
        { op: 'replace', target: '$.inventory.items[0].sku', value: 'A-101' },
      ],
      preconditions: [
        { expression: '$.inventory.items[0].sku == "A-100"' },
      ],
      provenance: { source: 'test' },
    }),
  });

  assert.equal(result.ok, true, JSON.stringify(result.errors ?? []));
  assert.equal(result.plan.operations[0].op, 'replace');
  assert.equal(result.plan.operations[0].target.canonicalAddress, '$.inventory.items[0].sku');
  assert.deepEqual(result.plan.sourceProvenance, { source: 'test' });
  assert.match(result.text, /operations: 1/);
});

testAeonRuntime('mutate web runtime plans instruction requests', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.aeon', import.meta.url), 'utf8');
  const result = await runMutationForWorkbench({
    source,
    mode: 'plan',
    requestKind: 'instruction',
    requestSource: [
      'because "manual correction"',
      'by "Bob"',
      'from $.inventory.items.*',
      'where .sku == "B-200"',
      'replace .qty with :int32, 10',
    ].join('\n'),
  });

  assert.equal(result.ok, true, JSON.stringify(result.errors ?? []));
  assert.equal(result.requestKind, 'instruction');
  assert.equal(result.plan.operations[0].op, 'replace');
  assert.equal(result.plan.operations[0].target.canonicalAddress, '$.inventory.items[1].qty');
  assert.equal(result.plan.operations[0].datatype, 'int32');
  assert.equal(result.plan.sourceProvenance.reason, 'manual correction');
  assert.equal(result.plan.sourceProvenance.claimedAuthor, 'Bob');
  assert.equal(result.plan.operations[0].provenance, undefined);
  assert.deepEqual(result.loweredRequest, {
    op: 'replace',
    target: '$.inventory.items[1].qty',
    datatype: 'int32',
    kind: 'number',
    value: 10,
  });
  assert.match(result.text, /operations: 1/);
  assert.match(result.text, /because "manual correction"/);
  assert.match(result.text, /by "Bob"/);
});

testAeonRuntime('mutate web runtime applies mutations to an isolated source tree', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.aeon', import.meta.url), 'utf8');
  const result = await runMutationForWorkbench({
    source,
    mode: 'apply',
    requestSource: JSON.stringify({
      op: 'replace',
      target: '$.inventory.items[0].sku',
      value: 'A-101',
    }),
    options: { requireAtomic: true },
  });

  assert.equal(result.ok, true, JSON.stringify(result.errors ?? []));
  assert.equal(result.result.operationResults[0].status, 'applied');
  assert.equal(result.result.operationResults[0].targetAddress, '$.inventory.items[0].sku');
  assert.match(result.source, /sku@\{origin:string = "catalog"\}:string = "A-101"/);
  assert.match(result.source, /^consent:toggle = yes/);
  assert.doesNotMatch(result.source, /^\$:object = \{/);
  assert.match(result.text, /applied: 1/);
  assert.doesNotMatch(result.text, /sku@\{origin:string = "catalog"\}:string = "A-101"/);

  const rendered = await namespaceFromAeonSource(result.source);
  assert.equal(rendered.ok, true, JSON.stringify(rendered.errors ?? []));
});

testTelexRuntime('mutate web runtime replaces Telex scalar events and preserves portable event order', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.telex.aes', import.meta.url), 'utf8');
  const loaded = await loadAeonAesRuntime();
  assert.equal(loaded.ok, true, loaded.message);
  const before = loaded.module.parseTelex(source);
  const result = await runMutationForWorkbench({
    sourceKind: 'telex',
    source,
    mode: 'apply',
    requestSource: JSON.stringify({
      op: 'replace',
      target: '$.types.version',
      datatype: 'csv["."]',
      value: '0.12.0',
    }),
  });

  assert.equal(result.ok, true, JSON.stringify(result.errors ?? []));
  assert.equal(result.sourceKind, 'telex');
  assert.equal(result.targetProfile.id, 'telex');
  const after = loaded.module.parseTelex(result.source);
  assert.deepEqual(after.records.map((record) => record.path ?? record.header), before.records.map((record) => record.path ?? record.header));
  const version = after.records.find((record) => record.path === '$.types.version');
  assert.equal(version.kind, 'SeparatorLiteral');
  assert.equal(version.datatype, 'csv');
  assert.deepEqual(version.generics, []);
  assert.deepEqual(version.clarifiers, [{ kind: 'StringLiteral', value: '.' }]);
  assert.equal(version.value, '0.12.0');
  assert.equal(result.result.operationResults[0].affectedBinding.datatype, 'csv');
  assert.deepEqual(result.result.operationResults[0].affectedBinding.generics, []);
  assert.deepEqual(result.result.operationResults[0].affectedBinding.clarifiers, [{ kind: 'StringLiteral', value: '.' }]);
  assert.equal(loaded.module.validateTelex(after).valid, true);
});

testTelexRuntime('mutate web runtime retains a derived semantic type for untyped Telex scalars', async () => {
  const source = [
    'telex.aes=1',
    '',
    'path=$.label',
    'kind=StringLiteral',
    'value=old',
    '',
  ].join('\n');
  const result = await runMutationForWorkbench({
    sourceKind: 'telex',
    source,
    mode: 'apply',
    requestSource: JSON.stringify({ op: 'replace', target: '$.label', value: 'new' }),
  });

  assert.equal(result.ok, true, JSON.stringify(result.errors ?? []));
  assert.equal(result.result.operationResults[0].affectedBinding.datatype, undefined);
  assert.equal(result.result.operationResults[0].affectedBinding.semanticType, 'string');
});

testTelexRuntime('mutate web runtime replaces symbolic Telex scalars without string coercion', async () => {
  const source = [
    'telex.aes=1',
    '',
    'path=$.stage',
    'kind=SymbolicLiteral',
    'datatype=symbol',
    'value=pending',
    '',
  ].join('\n');
  const result = await runMutationForWorkbench({
    sourceKind: 'telex',
    source,
    mode: 'apply',
    requestSource: JSON.stringify({ op: 'replace', target: '$.stage', kind: 'symbol', value: 'approved' }),
  });

  assert.equal(result.ok, true, JSON.stringify(result.errors ?? []));
  assert.equal(result.result.operationResults[0].affectedBinding.semanticType, 'symbol');
  assert.equal(result.result.operationResults[0].affectedBinding.scalarKind, 'symbol');
  assert.match(result.source, /kind=SymbolicLiteral/);
  assert.match(result.source, /value=approved/);
});

testTelexRuntime('mutate web runtime retains identity and attributes but clears stale source coordinates', async () => {
  const digest = 'a'.repeat(64);
  const source = [
    'telex.aes=1',
    'profile=aes.complete.v1',
    '',
    'path=$.a',
    'kind=StringLiteral',
    'datatype=string',
    'identity=occurrence-a',
    'value=old',
    `origin=sha256:${digest}`,
    'span=0:3',
    '',
    'path=$.a.@.x',
    'kind=NumberLiteral',
    'datatype=int',
    'identity=attribute-x',
    'value=1',
    `origin=sha256:${digest}`,
    'span=4:5',
    '',
  ].join('\n');
  const result = await runMutationForWorkbench({
    sourceKind: 'telex',
    source,
    mode: 'apply',
    requestSource: JSON.stringify({ op: 'replace', target: '$.a', value: 'new' }),
  });

  assert.equal(result.ok, true, JSON.stringify(result.errors ?? []));
  const loaded = await loadAeonAesRuntime();
  const records = loaded.module.parseTelex(result.source).records;
  const binding = records.find((record) => record.path === '$.a');
  const attribute = records.find((record) => record.path === '$.a.@.x');
  assert.equal(binding.identity, 'occurrence-a');
  assert.equal(binding.origin, undefined);
  assert.equal(binding.span, undefined);
  assert.equal(result.result.operationResults[0].affectedBinding.identity, 'occurrence-a');
  assert.equal(result.result.operationResults[0].affectedBinding.origin, undefined);
  assert.equal(result.result.operationResults[0].affectedBinding.span, undefined);
  assert.equal(attribute.identity, 'attribute-x');
  assert.equal(attribute.origin, `sha256:${digest}`);
  assert.equal(attribute.span, '4:5');
});

testTelexRuntime('mutate web runtime rejects ambiguous Telex structural rewrites', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.telex.aes', import.meta.url), 'utf8');
  const create = await runMutationForWorkbench({
    sourceKind: 'telex',
    source,
    mode: 'plan',
    requestSource: JSON.stringify({ op: 'create', parent: '$.types', name: 'newValue', value: 'x' }),
  });
  assert.equal(create.ok, false);
  assert.equal(create.phase, 'target');
  assert.equal(create.errors[0].code, 'SANSA_MUTATE_TARGET_UNSUPPORTED_OPERATION');

  const node = await runMutationForWorkbench({
    sourceKind: 'telex',
    source,
    mode: 'plan',
    requestSource: JSON.stringify({ op: 'replace', target: '$.containers.nodeValue', value: 'x' }),
  });
  assert.equal(node.ok, false);
  assert.equal(node.phase, 'target');
  assert.equal(node.errors[0].code, 'SANSA_MUTATE_TARGET_UNSUPPORTED_FEATURE');
});

testTelexRuntime('mutate web runtime rejects partial Telex before mutation planning', async () => {
  const source = [
    'telex.aes=1',
    'profile=aes.partial.v1',
    '',
    'path=$.missing.child',
    'kind=StringLiteral',
    'value=value',
    '',
  ].join('\n');
  const result = await runMutationForWorkbench({
    sourceKind: 'telex',
    source,
    mode: 'plan',
    requestSource: JSON.stringify({ op: 'replace', target: '$.missing.child', value: 'new' }),
  });

  assert.equal(result.ok, false);
  assert.equal(result.phase, 'parse');
  assert.equal(result.errors[0].code, 'SANSA_MUTATE_WORKBENCH_PARTIAL_AES_UNSUPPORTED');
});

testAeonRuntime('mutate web runtime applies instruction requests', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.aeon', import.meta.url), 'utf8');
  const result = await runMutationForWorkbench({
    source,
    mode: 'apply',
    requestKind: 'instruction',
    requestSource: [
      'from $.inventory.items.*',
      'where .sku == "B-200"',
      'replace .qty with :int32, 10',
    ].join('\n'),
  });

  assert.equal(result.ok, true, JSON.stringify(result.errors ?? []));
  assert.equal(result.requestKind, 'instruction');
  assert.equal(result.result.operationResults[0].targetAddress, '$.inventory.items[1].qty');
  assert.match(result.source, /sku@\{origin:string = "catalog"\}:string = "B-200"/);
  assert.match(result.source, /qty:int32 = 10/);
  assert.match(result.text, /applied: 1/);

  const rendered = await namespaceFromAeonSource(result.source);
  assert.equal(rendered.ok, true, JSON.stringify(rendered.errors ?? []));
});

testAeonRuntime('mutate web runtime renders untyped temporal instruction replacements by literal family', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.aeon', import.meta.url), 'utf8');
  const result = await runMutationForWorkbench({
    source,
    mode: 'apply',
    requestKind: 'instruction',
    requestSource: [
      'from $.inventory.items[0]',
      'where .sku == "A-100"',
      'replace .sku with 2026-10-10',
    ].join('\n'),
  });

  assert.equal(result.ok, true, JSON.stringify(result.errors ?? []));
  assert.equal(result.loweredRequest.kind, 'date');
  assert.equal(result.result.operationResults[0].affectedBinding.semanticType, 'date');
  assert.equal(result.result.operationResults[0].affectedBinding.representationKind, 'date');
  assert.match(result.source, /sku@\{origin:string = "catalog"\}:date = 2026-10-10/);
  assert.doesNotMatch(result.source, /sku:string = 2026-10-10/);

  const rendered = await namespaceFromAeonSource(result.source);
  assert.equal(rendered.ok, true, JSON.stringify(rendered.errors ?? []));
});

testAeonRuntime('mutate web runtime applies representative instruction example forms', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.aeon', import.meta.url), 'utf8');
  const examples = [
    {
      instruction: [
        'from $.inventory.items[0]',
        'where .sku == "A-100"',
        'replace .sku with "A-101"',
      ].join('\n'),
      match: /sku@\{origin:string = "catalog"\}:string = "A-101"/,
    },
    {
      instruction: [
        'from $.inventory.items.*',
        'where .sku == "A-100"',
        'require .qty == 1',
        'replace .qty with :int32, 10',
      ].join('\n'),
      match: /qty:int32 = 10/,
    },
    {
      instruction: [
        'from $.inventory.items.*',
        'where .sku == "C-300"',
        'create status with "pending"',
      ].join('\n'),
      match: /status:string = "pending"/,
    },
    {
      instruction: 'create $.types.color.@.selector with :sansa, $.inventory.items.*',
      match: /color@\{selector:sansa = \$\.inventory\.items\.\*\}:hex = #ff00aa/,
    },
    {
      instruction: 'create $.types.brand with :brandColor, #ff00aa',
      match: /brand:brandColor = #ff00aa/,
    },
    {
      instruction: 'insert last in $.inventory.items[1].roles with "admin"',
      match: /roles:list<string> = \[\s*"user"\s*"admin"\s*\]/,
    },
    {
      instruction: 'append $.inventory.items[1].roles with "admin"',
      match: /roles:list<string> = \[\s*"user"\s*"admin"\s*\]/,
    },
    {
      instruction: 'move $.inventory.items[0].roles[0] after $.inventory.items[0].roles[1] in $.inventory.items[0].roles',
      match: /roles:list<string> = \[\s*"user"\s*"admin"\s*\]/,
    },
    {
      instruction: 'remove $.inventory.items[2].metric',
      reject: /metric:nan<number> = NaN/,
    },
    {
      instruction: 'create $.types.versionCopyInstruction with :version, ^0.11.0',
      match: /versionCopyInstruction:version = \^0\.11\.0/,
    },
    {
      instruction: 'create $.types.absentCopyInstruction with :null<string>, !notApplicable',
      match: /absentCopyInstruction:null<string> = !notApplicable/,
    },
    {
      instruction: 'create $.cloneCopyInstruction with :number, ~target',
      match: /cloneCopyInstruction:number = ~target/,
    },
    {
      instruction: 'create $.types.settingsInstruction with :object, { enabled = true }',
      match: /settingsInstruction:object = \{\s*enabled:boolean = true\s*\}/,
    },
    {
      instruction: 'create $.types.settingsCommaInstruction with :object, { enabled = true, status = false }',
      match: /settingsCommaInstruction:object = \{\s*enabled:boolean = true\s*status:boolean = false\s*\}/,
    },
    {
      instruction: 'create $.types.aliasesInstruction with :list<string>, ["adapter", "driver"]',
      match: /aliasesInstruction:list<string> = \[\s*"adapter"\s*"driver"\s*\]/,
    },
    {
      instruction: 'create $.types.settingsGenericInstruction with :object<node>, { enabled = true }',
      match: /settingsGenericInstruction:object<node> = \{\s*enabled:boolean = true\s*\}/,
    },
    {
      instruction: 'create $.types.pairingInstruction with :tuple, ("sku", 7)',
      match: /pairingInstruction:tuple = \(\s*"sku"\s*7\s*\)/,
    },
    {
      instruction: 'create $.types.badgeInstruction with :node, <badgeInstruction("new", 3)>',
      match: /<badgeInstruction:node\(\s*"new"\s*3\s*\)>/,
    },
    {
      instruction: 'insert before $.inventory.items[1] in $.inventory.items with :object, { sku = "B-150" name = "Brace" qty = 4 category = "hardware" }',
      match: /sku:string = "B-150"/,
    },
    {
      instruction: 'append in $.inventory.items[1].roles with :string, "admin,editor"',
      match: /roles:list<string> = \[\s*"user"\s*"admin,editor"\s*\]/,
    },
    {
      instruction: 'move $.inventory.items[0] last in $.inventory.items',
      match: /items:list<object> = \[[\s\S]*sku@\{origin:string = "catalog"\}:string = "B-200"[\s\S]*sku@\{origin:string = "catalog"\}:string = "A-100"/,
    },
  ];

  for (const example of examples) {
    const result = await runMutationForWorkbench({
      source,
      mode: 'apply',
      requestKind: 'instruction',
      requestSource: example.instruction,
    });

    assert.equal(result.ok, true, `${example.instruction}\n${JSON.stringify(result.errors ?? [])}`);
    assert.equal(result.requestKind, 'instruction');
    assert.match(result.text, /applied: 1/);
    if (example.match) assert.match(result.source, example.match);
    if (example.reject) assert.doesNotMatch(result.source, example.reject);

    const rendered = await namespaceFromAeonSource(result.source);
    assert.equal(rendered.ok, true, `${example.instruction}\n${JSON.stringify(rendered.errors ?? [])}`);
  }
});

testAeonRuntime('mutate web runtime reports invalid mutation JSON', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.aeon', import.meta.url), 'utf8');
  const result = await runMutationForWorkbench({
    source,
    mode: 'plan',
    requestSource: '{',
  });

  assert.equal(result.ok, false);
  assert.equal(result.phase, 'parse');
  assert.equal(result.errors[0].code, 'SANSA_MUTATE_WORKBENCH_INVALID_MUTATION_JSON');
});

testAeonRuntime('mutate web runtime reports instruction diagnostics', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.aeon', import.meta.url), 'utf8');
  const result = await runMutationForWorkbench({
    source,
    mode: 'plan',
    requestKind: 'instruction',
    requestSource: 'from $.inventory.items.*\nreplace .missing with "x"',
  });

  assert.equal(result.ok, false);
  assert.equal(result.requestKind, 'instruction');
  assert.equal(result.phase, 'lower');
  assert.equal(result.errors[0].code, 'SANSA_INSTRUCTION_TARGET_MISS');
  assert.match(result.text, /SANSA_INSTRUCTION_TARGET_MISS \[lower\]/);
});

testAeonRuntime('mutate web runtime reports instruction parse value diagnostics clearly', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.aeon', import.meta.url), 'utf8');
  const duplicate = await runMutationForWorkbench({
    source,
    mode: 'plan',
    requestKind: 'instruction',
    requestSource: 'create $.types.settingsWorkbench with :object, { enabled = true enabled = false }',
  });

  assert.equal(duplicate.ok, false);
  assert.equal(duplicate.requestKind, 'instruction');
  assert.equal(duplicate.phase, 'parse');
  assert.equal(duplicate.errors[0].code, 'SANSA_INSTRUCTION_PARSE_FAILED');
  assert.equal(duplicate.errors[0].phase, 'parse');
  assert.equal(duplicate.errors[0].cause.code, 'SANSA_INSTRUCTION_DUPLICATE_OBJECT_FIELD');
  assert.match(duplicate.text, /SANSA_INSTRUCTION_PARSE_FAILED \[parse\]/);
  assert.match(duplicate.text, /cause SANSA_INSTRUCTION_DUPLICATE_OBJECT_FIELD index \d+/);

  const functionValue = await runMutationForWorkbench({
    source,
    mode: 'plan',
    requestKind: 'instruction',
    requestSource: 'replace $.inventory.items[0].sku with lower("A")',
  });

  assert.equal(functionValue.ok, false);
  assert.equal(functionValue.phase, 'parse');
  assert.equal(functionValue.errors[0].cause.code, 'SANSA_INSTRUCTION_INVALID_VALUE_LITERAL');
  assert.match(functionValue.text, /Instruction value must be a literal payload/);
  assert.match(functionValue.text, /cause SANSA_INSTRUCTION_INVALID_VALUE_LITERAL index \d+/);
});

testAeonRuntime('mutate web runtime reports create against non-container parents', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.aeon', import.meta.url), 'utf8');
  const result = await runMutationForWorkbench({
    source,
    mode: 'plan',
    requestSource: JSON.stringify({
      op: 'create',
      parent: '$.types.color',
      name: 'status',
      value: 'active',
    }),
  });

  assert.equal(result.ok, false);
  assert.equal(result.phase, 'plan');
  assert.equal(result.targetProfile.id, 'aeon');
  assert.equal(result.errors[0].code, 'SANSA_MUTATE_PARENT_NOT_CONTAINER');
  assert.match(result.text, /plan: mutation request could not be planned/);
  assert.match(result.text, /Create parent \$\.types\.color is not a container binding/);
});

testAeonRuntime('mutate web runtime creates attributes through attribute-space parents', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.aeon', import.meta.url), 'utf8');
  const result = await runMutationForWorkbench({
    source,
    mode: 'apply',
    requestSource: JSON.stringify({
      op: 'create',
      parent: '$.types.color.@',
      name: 'selector',
      datatype: 'sansa',
      value: '$.inventory.items.*',
    }),
  });

  assert.equal(result.ok, true, JSON.stringify(result.errors ?? []));
  assert.equal(result.plan.operations[0].datatype, 'sansa');
  assert.match(result.source, /color@\{selector:sansa = \$\.inventory\.items\.\*\}:hex = #ff00aa/);
  assert.match(result.text, /applied: 1/);

  const rendered = await namespaceFromAeonSource(result.source);
  assert.equal(rendered.ok, true, JSON.stringify(rendered.errors ?? []));
});

testAeonRuntime('mutate web runtime creates typed AEON containers', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.aeon', import.meta.url), 'utf8');
  const result = await runMutationForWorkbench({
    source,
    mode: 'apply',
    requestSource: JSON.stringify({
      operations: [
        { op: 'create', parent: '$.types', name: 'settings', datatype: 'object', value: { enabled: true } },
        { op: 'create', parent: '$.types', name: 'aliases', datatype: 'list<string>', value: ['adapter', 'driver'] },
        { op: 'create', parent: '$.types', name: 'pairing', datatype: 'tuple', value: ['sku', 7] },
        { op: 'create', parent: '$.types', name: 'badge', datatype: 'node', value: { tag: 'badge', children: ['new', 3] } },
      ],
    }),
  });

  assert.equal(result.ok, true, JSON.stringify(result.errors ?? []));
  assert.match(result.source, /settings:object = \{/);
  assert.match(result.source, /aliases:list<string> = \[/);
  assert.match(result.source, /pairing:tuple = \(/);
  assert.match(result.source, /<badge:node\(/);
  assert.match(result.source, /<nodeValue:node\(/);

  const rendered = await namespaceFromAeonSource(result.source);
  assert.equal(rendered.ok, true, JSON.stringify(rendered.errors ?? []));
});

testAeonRuntime('mutate web runtime applies kind as representation separately from datatype', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.aeon', import.meta.url), 'utf8');
  const result = await runMutationForWorkbench({
    source,
    mode: 'apply',
    requestSource: JSON.stringify({
      op: 'create',
      parent: '$.types',
      name: 'brand',
      datatype: 'brandColor',
      kind: 'hex',
      value: 'ff00aa',
    }),
  });

  assert.equal(result.ok, true, JSON.stringify(result.errors ?? []));
  assert.equal(result.plan.operations[0].datatype, 'brandColor');
  assert.equal(result.plan.operations[0].kind, 'hex');
  assert.match(result.source, /brand:brandColor = #ff00aa/);

  const rendered = await namespaceFromAeonSource(result.source);
  assert.equal(rendered.ok, true, JSON.stringify(rendered.errors ?? []));
});

testAeonRuntime('mutate web runtime materializes typed scalar literal families', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.aeon', import.meta.url), 'utf8');
  const result = await runMutationForWorkbench({
    source,
    mode: 'apply',
    requestSource: JSON.stringify({
      operations: [
        { op: 'create', parent: '$.types', name: 'brandColor', datatype: 'brandColor', kind: 'hex', value: 'ff00aa' },
        { op: 'create', parent: '$.types', name: 'maskCopy', datatype: 'radix[16]', value: 'ff00aa' },
        { op: 'create', parent: '$.types', name: 'encoded', datatype: 'encoding', value: 'QmFzZTY0IQ==' },
        { op: 'create', parent: '$.types', name: 'versionCopy', datatype: 'version', kind: 'sep', value: '0.11.0' },
        { op: 'create', parent: '$.types', name: 'stageCopy', datatype: 'symbol', kind: 'symbol', value: 'in review|blocked' },
        { op: 'create', parent: '$.types', name: 'selectorCopy', datatype: 'sansa', value: '$.inventory.items.*' },
        { op: 'create', parent: '$.types', name: 'releaseCopy', datatype: 'date', value: '2026-07-26' },
        { op: 'create', parent: '$.types', name: 'consentCopy', datatype: 'toggle', value: 'yes' },
        { op: 'create', parent: '$.types', name: 'noteCopy', datatype: 'trimtick', value: 'path\\`tick' },
        { op: 'create', parent: '$.types', name: 'absentCopy', datatype: 'null<string>', kind: 'null', value: 'notApplicable' },
        { op: 'create', parent: '$.types', name: 'metricCopy', datatype: 'nan<number>', kind: 'nan', value: null },
        { op: 'create', parent: '$.types', name: 'ceilingCopy', datatype: 'infinity<number>', kind: 'infinity', value: '-Infinity' },
        { op: 'create', parent: '$', name: 'cloneCopy', datatype: 'number', kind: 'cloneReference', value: 'target' },
        { op: 'create', parent: '$', name: 'pointerCopy', datatype: 'number', kind: 'pointerReference', value: 'target' },
      ],
    }),
  });

  assert.equal(result.ok, true, JSON.stringify(result.errors ?? []));
  const bindingsByAddress = new Map(result.result.operationResults.map((entry) => [
    entry.resultingAddress,
    entry.affectedBinding,
  ]));
  assert.equal(bindingsByAddress.get('$.types.absentCopy').semanticType, 'null<string>');
  assert.equal(bindingsByAddress.get('$.types.absentCopy').representationKind, 'null');
  assert.equal(bindingsByAddress.get('$.types.absentCopy').scalarKind, 'null');
  assert.equal(bindingsByAddress.get('$.types.absentCopy').nullReason, 'notApplicable');
  assert.equal(bindingsByAddress.get('$.types.metricCopy').value, 'NaN');
  assert.equal(bindingsByAddress.get('$.types.metricCopy').scalarKind, 'nan');
  assert.equal(bindingsByAddress.get('$.types.ceilingCopy').value, '-Infinity');
  assert.equal(bindingsByAddress.get('$.cloneCopy').representationKind, 'cloneReference');
  assert.equal(bindingsByAddress.get('$.cloneCopy').scalarKind, 'referenceForm');
  assert.equal(bindingsByAddress.get('$.types.stageCopy').semanticType, 'symbol');
  assert.equal(bindingsByAddress.get('$.types.stageCopy').representationKind, 'symbol');
  assert.equal(bindingsByAddress.get('$.types.stageCopy').scalarKind, 'symbol');
  assert.equal(bindingsByAddress.get('$.types.stageCopy').value, 'in review|blocked');
  assert.deepEqual(bindingsByAddress.get('$.cloneCopy').value, {
    type: 'CloneReference',
    canonical: '~target',
  });
  assert.match(result.source, /brandColor:brandColor = #ff00aa/);
  assert.match(result.source, /maskCopy:radix\[16\] = %ff00aa/);
  assert.match(result.source, /encoded:encoding = &QmFzZTY0IQ==/);
  assert.match(result.source, /versionCopy:version = \^0\.11\.0/);
  assert.match(result.source, /stageCopy:symbol = \|in review\\\|blocked\|/);
  assert.match(result.source, /selectorCopy:sansa = \$\.inventory\.items\.\*/);
  assert.match(result.source, /releaseCopy:date = 2026-07-26/);
  assert.match(result.source, /noteCopy:trimtick = >`path\\{3}`tick`/);
  assert.match(result.source, /consentCopy:toggle = yes/);
  assert.match(result.source, /absentCopy:null<string> = !notApplicable/);
  assert.match(result.source, /metricCopy:nan<number> = NaN/);
  assert.match(result.source, /ceilingCopy:infinity<number> = -Infinity/);
  assert.match(result.source, /cloneCopy:number = ~target/);
  assert.match(result.source, /pointerCopy:number = ~>target/);

  const rendered = await namespaceFromAeonSource(result.source);
  assert.equal(rendered.ok, true, JSON.stringify(rendered.errors ?? []));
});

testAeonRuntime('mutate web runtime rejects scalar values that cannot render as requested kinds', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.aeon', import.meta.url), 'utf8');
  const result = await runMutationForWorkbench({
    source,
    mode: 'apply',
    requestSource: JSON.stringify({
      op: 'create',
      parent: '$.types',
      name: 'consentCopy',
      datatype: 'toggle',
      value: 'maybe',
    }),
  });

  assert.equal(result.ok, false);
  assert.equal(result.phase, 'target');
  assert.equal(result.errors[0].code, 'SANSA_MUTATE_TARGET_UNSUPPORTED_VALUE');
  assert.equal(result.errors[0].targetFormat, 'aeon');
  assert.equal(result.errors[0].valuePath, 'operations[0].value');
  assert.match(result.text, /target aeon, value operations\[0\]\.value/);
  assert.match(result.text, /Toggle literals must be one of yes, no, on, or off/);
  assert.doesNotMatch(result.source, /consentCopy:toggle/);
});

testAeonRuntime('mutate web runtime forwards value budget options', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.aeon', import.meta.url), 'utf8');
  const result = await runMutationForWorkbench({
    source,
    mode: 'plan',
    requestSource: JSON.stringify({
      op: 'replace',
      target: '$.inventory.items[0].sku',
      value: 'ABCDEFGHIJ',
    }),
    options: { maxStringLength: 4 },
  });

  assert.equal(result.ok, false);
  assert.equal(result.errors[0].code, 'SANSA_MUTATE_BUDGET_EXCEEDED');
  assert.equal(result.errors[0].phase, 'plan');
  assert.equal(result.errors[0].budget, 'maxStringLength');
  assert.equal(result.errors[0].limit, 4);
  assert.equal(result.errors[0].observed, 10);
});

testAeonRuntime('mutate web runtime enforces experimental mutation policy allow rules', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.aeon', import.meta.url), 'utf8');
  const policy = {
    default: 'deny',
    rules: [
      {
        allow: true,
        operations: ['replace'],
        target: '$.inventory.items.*.qty',
        datatypes: ['number', 'int32'],
      },
    ],
  };
  const result = await runMutationForWorkbench({
    source,
    mode: 'plan',
    requestKind: 'instruction',
    requestSource: [
      'from $.inventory.items.*',
      'where .sku == "B-200"',
      'replace .qty with :int32, 10',
    ].join('\n'),
    options: { policySource: JSON.stringify(policy) },
  });

  assert.equal(result.ok, true, JSON.stringify(result.errors ?? []));
  assert.equal(result.plan.operations[0].target.canonicalAddress, '$.inventory.items[1].qty');
});

testAeonRuntime('mutate web runtime policy authorizes instruction operations with require preconditions', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.aeon', import.meta.url), 'utf8');
  const policy = {
    default: 'deny',
    rules: [
      {
        allow: true,
        operations: ['replace'],
        target: '$.inventory.items.*.qty',
        datatypes: ['number', 'int32'],
      },
    ],
  };
  const result = await runMutationForWorkbench({
    source,
    mode: 'plan',
    requestKind: 'instruction',
    requestSource: [
      'from $.inventory.items.*',
      'where .sku == "A-100"',
      'require .qty == 1',
      'replace .qty with :int32, 10',
    ].join('\n'),
    options: { policySource: JSON.stringify(policy) },
  });

  assert.equal(result.ok, true, JSON.stringify(result.errors ?? []));
  assert.equal(result.plan.operations[0].target.canonicalAddress, '$.inventory.items[0].qty');
  assert.equal(result.plan.preconditions[0].target.canonicalAddress, '$.inventory.items[0]');
  assert.match(result.text, /preconditions: 1/);
});

testAeonRuntime('mutate web runtime denies mutations outside the experimental policy surface', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.aeon', import.meta.url), 'utf8');
  const policy = {
    default: 'deny',
    rules: [
      {
        allow: true,
        operations: ['replace'],
        target: '$.inventory.items.*.qty',
        datatype: 'number',
      },
    ],
  };
  const result = await runMutationForWorkbench({
    source,
    mode: 'apply',
    requestSource: JSON.stringify({
      op: 'create',
      parent: '$.types',
      name: 'policyDeniedStatus',
      value: 'active',
    }),
    options: { policySource: JSON.stringify(policy) },
  });

  assert.equal(result.ok, false);
  assert.equal(result.phase, 'policy');
  assert.equal(result.errors[0].code, 'SANSA_MUTATE_POLICY_DENIED');
  assert.equal(result.errors[0].operationIndex, 0);
  assert.match(result.text, /SANSA_MUTATE_POLICY_DENIED \[policy\] operation 0/);
  assert.doesNotMatch(result.source, /policyDeniedStatus:string = "active"/);
});

testAeonRuntime('mutate web runtime supports explicit experimental policy deny rules', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.aeon', import.meta.url), 'utf8');
  const policy = {
    default: 'allow',
    rules: [
      {
        allow: false,
        operations: ['replace'],
        target: '$.inventory.items.*.sku',
      },
    ],
  };
  const result = await runMutationForWorkbench({
    source,
    mode: 'plan',
    requestSource: JSON.stringify({
      op: 'replace',
      target: '$.inventory.items[0].sku',
      value: 'A-101',
    }),
    options: { policySource: JSON.stringify(policy) },
  });

  assert.equal(result.ok, false);
  assert.equal(result.errors[0].code, 'SANSA_MUTATE_POLICY_DENIED');
  assert.equal(result.errors[0].ruleIndex, 0);
  assert.match(result.text, /SANSA_MUTATE_POLICY_DENIED \[policy\] operation 0 rule 0/);
});

testAeonRuntime('mutate web runtime requires explicit experimental policy decisions', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.aeon', import.meta.url), 'utf8');
  const policy = {
    default: 'deny',
    rules: [
      {
        operations: ['replace'],
        target: '$.inventory.items.*.sku',
      },
    ],
  };
  const result = await runMutationForWorkbench({
    source,
    mode: 'plan',
    requestSource: JSON.stringify({
      op: 'replace',
      target: '$.inventory.items[0].sku',
      value: 'A-101',
    }),
    options: { policySource: JSON.stringify(policy) },
  });

  assert.equal(result.ok, false);
  assert.equal(result.phase, 'policy');
  assert.equal(result.errors[0].code, 'SANSA_MUTATE_POLICY_INVALID');
  assert.equal(result.errors[0].ruleIndex, 0);
  assert.equal(result.errors[0].policyField, 'allow');
  assert.equal(result.errors[0].policyScope, 'rule');
  assert.match(result.text, /\(field allow, scope rule\)/);
  assert.match(result.text, /allow as true or false/);
});

testAeonRuntime('mutate web runtime rejects unsupported policy rewrite fields', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.aeon', import.meta.url), 'utf8');
  const policy = {
    default: 'deny',
    rules: [
      {
        allow: true,
        operations: ['replace'],
        target: '$.inventory.items.*.status',
        values: ['pending'],
        rewrite: { value: 'active' },
      },
    ],
  };
  const result = await runMutationForWorkbench({
    source,
    mode: 'apply',
    requestSource: JSON.stringify({
      op: 'replace',
      target: '$.inventory.items[1].status',
      value: 'pending',
    }),
    options: { policySource: JSON.stringify(policy) },
  });

  assert.equal(result.ok, false);
  assert.equal(result.phase, 'policy');
  assert.equal(result.errors[0].code, 'SANSA_MUTATE_POLICY_INVALID');
  assert.equal(result.errors[0].ruleIndex, 0);
  assert.equal(result.errors[0].policyField, 'rewrite');
  assert.equal(result.errors[0].policyScope, 'rule');
  assert.match(result.text, /rule 0 \(field rewrite, scope rule\)/);
  assert.match(result.text, /field 'rewrite' is not supported/);
});

testAeonRuntime('mutate web runtime rejects claimed provenance as policy authority', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.aeon', import.meta.url), 'utf8');
  const policy = {
    default: 'deny',
    rules: [
      {
        allow: true,
        operations: ['replace'],
        target: '$.inventory.items.*.qty',
        datatypes: ['number', 'int32'],
        by: 'Bob',
      },
    ],
  };
  const result = await runMutationForWorkbench({
    source,
    mode: 'plan',
    requestKind: 'instruction',
    requestSource: [
      'because "manual correction"',
      'by "Bob"',
      'from $.inventory.items.*',
      'where .sku == "B-200"',
      'replace .qty with :int32, 10',
    ].join('\n'),
    options: { policySource: JSON.stringify(policy) },
  });

  assert.equal(result.ok, false);
  assert.equal(result.phase, 'policy');
  assert.equal(result.errors[0].code, 'SANSA_MUTATE_POLICY_INVALID');
  assert.equal(result.errors[0].ruleIndex, 0);
  assert.equal(result.errors[0].policyField, 'by');
  assert.equal(result.errors[0].policyScope, 'rule');
  assert.match(result.text, /rule 0 \(field by, scope rule\)/);
  assert.match(result.text, /field 'by' is not supported/);
});

testAeonRuntime('mutate web runtime reports invalid experimental mutation policy input', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.aeon', import.meta.url), 'utf8');
  const result = await runMutationForWorkbench({
    source,
    mode: 'plan',
    requestSource: JSON.stringify({
      op: 'replace',
      target: '$.inventory.items[0].sku',
      value: 'A-101',
    }),
    options: { policySource: '{' },
  });

  assert.equal(result.ok, false);
  assert.equal(result.phase, 'policy');
  assert.equal(result.errors[0].code, 'SANSA_MUTATE_POLICY_INVALID_JSON');
});

testAeonRuntime('mutate web runtime rejects unsupported top-level policy fields', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.aeon', import.meta.url), 'utf8');
  const policy = {
    default: 'deny',
    actor: 'Bob',
    rules: [
      {
        allow: true,
        operations: ['replace'],
        target: '$.inventory.items.*.qty',
      },
    ],
  };
  const result = await runMutationForWorkbench({
    source,
    mode: 'plan',
    requestSource: JSON.stringify({
      op: 'replace',
      target: '$.inventory.items[0].qty',
      value: 10,
    }),
    options: { policySource: JSON.stringify(policy) },
  });

  assert.equal(result.ok, false);
  assert.equal(result.phase, 'policy');
  assert.equal(result.errors[0].code, 'SANSA_MUTATE_POLICY_INVALID');
  assert.equal(result.errors[0].ruleIndex, undefined);
  assert.equal(result.errors[0].policyField, 'actor');
  assert.equal(result.errors[0].policyScope, 'topLevel');
  assert.match(result.text, /\(field actor, scope topLevel\)/);
  assert.match(result.text, /field 'actor' is not supported/);
});

testAeonRuntime('mutate web runtime rejects non-string policy address matchers', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.aeon', import.meta.url), 'utf8');
  const policy = {
    default: 'deny',
    rules: [
      {
        allow: true,
        operations: ['replace'],
        target: ['$.inventory.items.*.qty'],
      },
    ],
  };
  const result = await runMutationForWorkbench({
    source,
    mode: 'plan',
    requestSource: JSON.stringify({
      op: 'replace',
      target: '$.inventory.items[0].qty',
      value: 10,
    }),
    options: { policySource: JSON.stringify(policy) },
  });

  assert.equal(result.ok, false);
  assert.equal(result.phase, 'policy');
  assert.equal(result.errors[0].code, 'SANSA_MUTATE_POLICY_INVALID');
  assert.equal(result.errors[0].operationIndex, 0);
  assert.equal(result.errors[0].ruleIndex, 0);
  assert.equal(result.errors[0].policyField, 'target');
  assert.equal(result.errors[0].policyScope, 'matcher');
  assert.match(result.text, /operation 0 rule 0 \(field target, scope matcher\)/);
  assert.match(result.text, /address matchers must be non-empty strings/);
});

testAeonRuntime('mutate web runtime policy matches quoted and escaped address roles', async () => {
  const source = [
    'inventory:object = {',
    '  "quote\\"key":string = "quoted"',
    '  "display object":object = {',
    '    status:string = "old"',
    '  }',
    '  "display tags":list<string> = ["primary", "featured"]',
    '}',
  ].join('\n');

  const policy = {
    default: 'deny',
    rules: [
      {
        allow: true,
        operations: ['replace'],
        target: '$.inventory.["quote\\"key"]',
        datatype: 'string',
      },
      {
        allow: true,
        operations: ['create'],
        parent: '$.inventory.["display object"]',
        name: 'reviewed',
        datatype: 'boolean',
      },
      {
        allow: true,
        operations: ['insert'],
        container: '$.inventory.["display tags"]',
        anchor: '$.inventory.["display tags"][1]',
        datatype: 'string',
      },
      {
        allow: true,
        operations: ['move'],
        source: '$.inventory.["display tags"][0]',
        container: '$.inventory.["display tags"]',
        anchor: '$.inventory.["display tags"][1]',
      },
    ],
  };

  const result = await runMutationForWorkbench({
    source,
    mode: 'plan',
    requestSource: JSON.stringify({
      operations: [
        {
          op: 'replace',
          target: '$.inventory.["quote\\"key"]',
          datatype: 'string',
          value: 'escaped',
        },
        {
          op: 'create',
          parent: '$.inventory.["display object"]',
          name: 'reviewed',
          datatype: 'boolean',
          value: true,
        },
        {
          op: 'insert',
          container: '$.inventory.["display tags"]',
          placement: { kind: 'before', anchor: '$.inventory.["display tags"][1]' },
          datatype: 'string',
          value: 'sale',
        },
        {
          op: 'move',
          source: '$.inventory.["display tags"][0]',
          container: '$.inventory.["display tags"]',
          placement: { kind: 'after', anchor: '$.inventory.["display tags"][1]' },
        },
      ],
    }),
    options: { policySource: JSON.stringify(policy) },
  });

  assert.equal(result.ok, true, JSON.stringify(result.errors ?? []));
  assert.equal(result.plan.operations.length, 4);
  assert.equal(result.plan.operations[0].target.canonicalAddress, '$.inventory.["quote\\"key"]');
  assert.equal(result.plan.operations[1].parent.canonicalAddress, '$.inventory.["display object"]');
  assert.equal(result.plan.operations[2].container.canonicalAddress, '$.inventory.["display tags"]');
  assert.equal(result.plan.operations[3].source.canonicalAddress, '$.inventory.["display tags"][0]');
  assert.equal(result.plan.operations[3].container.canonicalAddress, '$.inventory.["display tags"]');
});

testAeonRuntime('mutate web runtime policy anchor matchers require anchored placement', async () => {
  const source = [
    'inventory:object = {',
    '  tags:list<string> = ["primary", "featured"]',
    '}',
  ].join('\n');
  const policy = {
    default: 'deny',
    rules: [
      {
        allow: true,
        operations: ['insert'],
        container: '$.inventory.tags',
        anchor: '$.inventory.tags[1]',
        datatype: 'string',
      },
    ],
  };

  const anchored = await runMutationForWorkbench({
    source,
    mode: 'plan',
    requestSource: JSON.stringify({
      op: 'insert',
      container: '$.inventory.tags',
      placement: { kind: 'before', anchor: '$.inventory.tags[1]' },
      datatype: 'string',
      value: 'sale',
    }),
    options: { policySource: JSON.stringify(policy) },
  });

  assert.equal(anchored.ok, true, JSON.stringify(anchored.errors ?? []));
  assert.equal(anchored.plan.operations[0].placement.anchor.canonicalAddress, '$.inventory.tags[1]');

  const unanchored = await runMutationForWorkbench({
    source,
    mode: 'plan',
    requestSource: JSON.stringify({
      op: 'insert',
      container: '$.inventory.tags',
      placement: 'last',
      datatype: 'string',
      value: 'sale',
    }),
    options: { policySource: JSON.stringify(policy) },
  });

  assert.equal(unanchored.ok, false);
  assert.equal(unanchored.phase, 'policy');
  assert.equal(unanchored.errors[0].code, 'SANSA_MUTATE_POLICY_DENIED');
  assert.equal(unanchored.errors[0].operationIndex, 0);
});

testAeonRuntime('mutate web runtime accepts empty container member names', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.aeon', import.meta.url), 'utf8');
  const result = await runMutationForWorkbench({
    source,
    mode: 'plan',
    requestSource: JSON.stringify({
      op: 'create',
      parent: '$.types',
      name: 'settings',
      datatype: 'object',
      value: { '': '' },
    }),
  });

  assert.equal(result.ok, true, JSON.stringify(result.errors ?? []));
  assert.equal(result.targetProfile.id, 'aeon');

});

testAeonRuntime('mutate web runtime rejects datatypes outside the AEON target surface', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.aeon', import.meta.url), 'utf8');
  const result = await runMutationForWorkbench({
    source,
    mode: 'plan',
    requestKind: 'instruction',
    requestSource: 'create $.types.textProbe with :string<null>, ""',
  });

  assert.equal(result.ok, false);
  assert.equal(result.phase, 'target');
  assert.equal(result.targetProfile.id, 'aeon');
  assert.equal(result.errors[0].code, 'SANSA_MUTATE_TARGET_UNSUPPORTED_DATATYPE');
  assert.equal(result.errors[0].targetFormat, 'aeon');
  assert.equal(result.errors[0].datatype, 'string<null>');
  assert.match(result.text, /target-surface: plan produced; selected target cannot represent the planned intent for target 'aeon'/);
  assert.match(result.text, /target aeon, datatype string<null>/);
  assert.match(result.text, /does not allow generic parameters on datatype 'string'/);

  const parameterizedContainer = await runMutationForWorkbench({
    source,
    mode: 'plan',
    requestKind: 'instruction',
    requestSource: 'create $.types.settingsAeonProbe with :object<node>, { enabled = true }',
    options: { targetFormat: 'aeon' },
  });

  assert.equal(parameterizedContainer.ok, true, JSON.stringify(parameterizedContainer.errors ?? []));
});

testAeonRuntime('mutate web runtime applies JSON-compatible target surface checks', async () => {
  const source = readFileSync(new URL('../fixtures/query-inventory.aeon', import.meta.url), 'utf8');
  const compatible = await runMutationForWorkbench({
    source,
    mode: 'plan',
    requestSource: JSON.stringify({
      op: 'replace',
      target: '$.inventory.items[0].sku',
      value: 'A-101',
    }),
    options: { targetFormat: 'json' },
  });

  assert.equal(compatible.ok, true, JSON.stringify(compatible.errors ?? []));
  assert.equal(compatible.targetProfile.id, 'json');

  const compatibleAlias = await runMutationForWorkbench({
    source,
    mode: 'plan',
    requestSource: JSON.stringify({
      op: 'replace',
      target: '$.inventory.items[0].sku',
      value: 'A-101',
    }),
    options: { targetFormat: 'json-compatible' },
  });

  assert.equal(compatibleAlias.ok, true, JSON.stringify(compatibleAlias.errors ?? []));
  assert.equal(compatibleAlias.targetProfile.id, 'json');

  const attribute = await runMutationForWorkbench({
    source,
    mode: 'plan',
    requestSource: JSON.stringify({
      op: 'create',
      parent: '$.types.color.@',
      name: 'selector',
      datatype: 'sansa',
      value: '$.inventory.items.*',
    }),
    options: { targetFormat: 'json' },
  });

  assert.equal(attribute.ok, false);
  assert.equal(attribute.phase, 'target');
  assert.equal(attribute.targetProfile.id, 'json');
  assert.equal(attribute.targetProfile.boundary, 'representability');
  assert.equal(attribute.errors[0].code, 'SANSA_MUTATE_TARGET_UNSUPPORTED_FEATURE');
  assert.equal(attribute.errors[0].targetFormat, 'json');
  assert.match(attribute.text, /target-surface: plan produced; selected target cannot represent the planned intent for target 'json'/);
  assert.match(attribute.text, /cannot represent AEON attribute-space mutations/);

  const typed = await runMutationForWorkbench({
    source,
    mode: 'plan',
    requestSource: JSON.stringify({
      op: 'create',
      parent: '$.types',
      name: 'selectorJsonProbe',
      datatype: 'sansa',
      value: '$.inventory.items.*',
    }),
    options: { targetFormat: 'json' },
  });

  assert.equal(typed.ok, false);
  assert.equal(typed.phase, 'target');
  assert.equal(typed.errors[0].code, 'SANSA_MUTATE_TARGET_UNSUPPORTED_DATATYPE');
  assert.equal(typed.errors[0].targetFormat, 'json');
  assert.equal(typed.errors[0].datatype, 'sansa');
  assert.match(typed.text, /target json, datatype sansa/);
  assert.match(typed.text, /Target 'json' does not support datatype 'sansa'/);

  const parameterizedObject = await runMutationForWorkbench({
    source,
    mode: 'plan',
    requestKind: 'instruction',
    requestSource: 'create $.types.settingsJsonGenericProbe with :object<node>, { enabled = true }',
    options: { targetFormat: 'json' },
  });

  assert.equal(parameterizedObject.ok, false);
  assert.equal(parameterizedObject.phase, 'target');
  assert.equal(parameterizedObject.errors[0].code, 'SANSA_MUTATE_TARGET_UNSUPPORTED_DATATYPE');
  assert.equal(parameterizedObject.errors[0].targetFormat, 'json');
  assert.equal(parameterizedObject.errors[0].datatype, 'object<node>');
  assert.match(parameterizedObject.text, /Target 'json' does not support parameterized datatype 'object<node>'/);

  const tuple = await runMutationForWorkbench({
    source,
    mode: 'plan',
    requestKind: 'instruction',
    requestSource: 'create $.types.pairingWorkbench with :tuple, ("sku", 7)',
    options: { targetFormat: 'json' },
  });

  assert.equal(tuple.ok, false);
  assert.equal(tuple.phase, 'target');
  assert.equal(tuple.errors[0].code, 'SANSA_MUTATE_TARGET_UNSUPPORTED_DATATYPE');
  assert.equal(tuple.errors[0].targetFormat, 'json');
  assert.equal(tuple.errors[0].datatype, 'tuple');
  assert.match(tuple.text, /Target 'json' does not support datatype 'tuple'/);

  const node = await runMutationForWorkbench({
    source,
    mode: 'plan',
    requestKind: 'instruction',
    requestSource: 'create $.types.badgeJsonProbe with :node, <badge("new", 3)>',
    options: { targetFormat: 'json' },
  });

  assert.equal(node.ok, false);
  assert.equal(node.phase, 'target');
  assert.equal(node.errors[0].code, 'SANSA_MUTATE_TARGET_UNSUPPORTED_DATATYPE');
  assert.equal(node.errors[0].targetFormat, 'json');
  assert.equal(node.errors[0].datatype, 'node');
  assert.match(node.text, /Target 'json' does not support datatype 'node'/);

  const reference = await runMutationForWorkbench({
    source,
    mode: 'plan',
    requestKind: 'instruction',
    requestSource: 'create $.cloneJsonProbe with :number, ~target',
    options: { targetFormat: 'json' },
  });

  assert.equal(reference.ok, false);
  assert.equal(reference.phase, 'target');
  assert.equal(reference.errors[0].code, 'SANSA_MUTATE_TARGET_UNSUPPORTED_DATATYPE');
  assert.equal(reference.errors[0].targetFormat, 'json');
  assert.equal(reference.errors[0].datatype, 'cloneReference');
  assert.match(reference.text, /Target 'json' does not support kind 'cloneReference'/);
});

testAeonRuntime('mutate web runtime applies empty member creation, replacement and removal', async () => {
  let source = 'container:object = {}';
  for (const request of [
    { op: 'create', parent: '$.container', name: '', value: { '': '' } },
    { op: 'replace', target: '$.container.[""].[""]', value: 'updated' },
    { op: 'remove', target: '$.container.[""]' },
  ]) {
    const result = await runMutationForWorkbench({ source, mode: 'apply', requestSource: JSON.stringify(request) });
    assert.equal(result.ok, true, JSON.stringify(result.errors));
    source = result.source;
    assert.equal((await namespaceFromAeonSource(source)).ok, true);
  }
  assert.doesNotMatch(source, /""/);
});

testAeonRuntime('node rendering retains direct children, IDs, attributes and quoted tags', async () => {
  const source = String.raw`<book\v\@{rank\u\:number=1}:node(\text\:string="Hi", <part\p\("nested")>)>
items:list<node> = [<"a b">, <"">]`;
  const result = await runMutationForWorkbench({
    source,
    mode: 'apply',
    requestSource: JSON.stringify({ op: 'create', parent: '$', name: 'extra', value: 42 }),
  });
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.doesNotMatch(result.source, /:undefined/);
  const rendered = await namespaceFromAeonSource(result.source, { identityAware: true });
  assert.equal(rendered.ok, true, JSON.stringify(rendered.errors));
  const [book, items] = rendered.namespace.root.children;
  assert.equal(book.identity, 'v');
  assert.equal(book.attributeSpace.children[0].identity, 'u');
  assert.deepEqual(book.children.map(child => [child.address, child.identity]), [
    ['$.book[0]', 'text'], ['$.book[1]', 'p'],
  ]);
  assert.equal(book.children[1].nodeTag, 'part');
  assert.deepEqual(items.children.map(child => child.nodeTag), ['a b', '']);
});

testAeonRuntime('named node creation derives a missing tag and rejects conflicting create and replace tags', async () => {
  const source = '<page("original")>';
  const apply = request => runMutationForWorkbench({
    source, mode: 'apply', requestSource: JSON.stringify({ datatype: 'node', ...request }),
  });
  const create = { op: 'create', parent: '$', name: 'badge' };
  const result = await apply({ ...create, value: [] });
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.match(result.source, /<badge:node>/);
  for (const op of [create, { op: 'replace', target: '$.page' }]) {
    const bad = await apply({ ...op, value: { tag: 'other' } });
    assert.equal(bad.ok, false);
    assert.match(bad.errors[0].message, /tag must match/);
    assert.doesNotMatch(bad.source, /<other/);
  }
});

testAeonRuntime('anonymous IDs do not introduce datatypes on references or containers', async () => {
  const source = String.raw`x:number = 1
items:list = [\ref\ = ~$.x, \obj\ = {}, \list\ = [], \pair\ = (1,2), \typed\:number = 2]`;
  const result = await runMutationForWorkbench({
    source, mode: 'apply',
    requestSource: JSON.stringify({ op: 'create', parent: '$', name: 'extra', value: 42 }),
  });
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  const rendered = await namespaceFromAeonSource(result.source, { identityAware: true });
  assert.equal(rendered.ok, true, JSON.stringify(rendered.errors));
  const children = rendered.namespace.root.children.find(child => child.name === 'items').children;
  assert.deepEqual(children.map(child => child.identity), ['ref', 'obj', 'list', 'pair', 'typed']);
  for (const id of ['ref', 'obj', 'list', 'pair']) assert.ok(result.source.includes(`\\${id}\\ = `), result.source);
  assert.ok(result.source.includes(String.raw`\typed\:number = 2`));
});

testAeonRuntime('conflicting node tags reject the entire batch before apply', async () => {
  for (const op of [{ op: 'create', parent: '$', name: 'bad' }, { op: 'replace', target: '$.x' }]) {
    const result = await runMutationForWorkbench({
      source: 'x:number = 1', mode: 'apply', options: { requireAtomic: true },
      requestSource: JSON.stringify({ operations: [
        { op: 'create', parent: '$', name: 'first', value: 1 },
        { ...op, kind: 'node', value: { tag: 'other' } },
      ] }),
    });
    assert.equal(result.ok, false);
    assert.doesNotMatch(result.source, /first|other/);
    assert.equal(result.phase, 'target');
    assert.equal(result.errors[0].operationIndex, 1);
    assert.equal(result.errors[0].valuePath, 'operations[1].value.tag');
  }
});

testAeonRuntime('empty member names derive an empty node tag while explicit empty payload tags fail', async () => {
  const create = value => runMutationForWorkbench({
    source: '<page>', mode: 'apply',
    requestSource: JSON.stringify({ op: 'create', parent: '$', name: '', datatype: 'node', value }),
  });
  const result = await create([]);
  assert.equal(result.ok, true);
  assert.match(result.source, /<"":node>/);
  const rendered = await namespaceFromAeonSource(result.source);
  assert.equal(rendered.namespace.root.children[1].nodeTag, '');
  const explicit = await create({ tag: '' });
  assert.equal(explicit.ok, false);
  assert.equal(explicit.phase, 'target');
});

testAeonRuntime('legacy Apply edits only the payload and retains the original header', async () => {
  const edit = (source, requestSource) => runMutationForWorkbench({
    source, requestKind: 'instruction', requestSource, mode: 'apply',
  });
  const missing = await edit('aeon:mode="strict"\nx:number=1', 'replace $.mode with "new"');
  assert.equal(missing.ok, false);
  assert.equal(missing.errors[0].code, 'SANSA_MUTATE_TARGET_MISS');
  assert.equal(missing.source, 'aeon:mode="strict"\nx:number = 1');

  for (const header of [
    'aeon:mode="strict"',
    '// 🌿\r\naeon:mode="strict"\r\naeon:title="🌷"',
    'aeon:header={mode:string="strict", nested:object={x:number=4}}',
    'aeon:header={}',
  ]) {
    const source = header + '\nmode:string="body"\nx:number=1';
    const applied = await edit(source, 'replace $.x with :number, 3');
    assert.equal(applied.ok, true, applied.text);
    assert.equal(applied.source, header + '\nmode:string = "body"\nx:number = 3');
    const next = await edit(applied.source, 'replace $.mode with "new"');
    assert.equal(next.ok, true, next.text);
    assert.equal(next.source, header + '\nmode:string = "new"\nx:number = 3');
  }
});

testAeonRuntime('a payload key named aeon stays in the payload when it becomes first', async () => {
  for (const prefix of ['', 'aeon:mode="strict"\n', 'aeon:header={mode:string="strict"}\n']) {
    const source = prefix + 'first:number=1\n"aeon":string="payload"';
    const applied = await runMutationForWorkbench({
      source, requestKind: 'instruction', requestSource: 'remove $.first', mode: 'apply',
    });
    assert.equal(applied.ok, true, applied.text);
    const readback = await namespaceFromAeonSource(applied.source);
    assert.equal(readback.ok, true, readback.text);
    assert.deepEqual(readback.namespace.root.children.map(({ address, value }) => [address, value]),
      [['$.aeon', 'payload']]);
    assert.equal(applied.source, prefix + '"aeon":string = "payload"');
  }
});
