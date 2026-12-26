import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import {
  applyMutationPlan, createHeaderProseConsumer, evaluateQuery, lowerInstruction, planInstruction, resolveAddress,
  parseInstructionOrThrow, planMutation, validateMutationPlanTarget,
} from '../src/index.js';
import { runMutationForWorkbench } from '../tools/mutate-web/runtime.mjs';
import { evaluateQueryForWorkbench } from '../tools/query-web/runtime.mjs';

const revised = { target: 'header-prose' };

test('established text validation is independent of any datatype annotation', () => {
  function check(value, hints) {
    const plan = { operations: [{ op: 'replace', ...hints, value }] };
    return validateMutationPlanTarget(plan, revised.target).ok;
  }
  for (const hints of [{ kind: 'prose' }, { datatype: 'prose' }, { kind: 'prose', datatype: 'copy' }]) {
    for (const text of ['', 'Hello  ', '   first\n\tsecond', 'One\n\nTwo', '🔆']) assert.ok(check(text, hints));
    for (const text of ['\ud800', '  Hello', '\nHello', 'Hello\n', 'a\r\nb', 'x\n\t\ny', '  a\n b']) {
      assert.equal(check(text, hints), false);
    }
  }
  assert.ok(check('  Hello', { datatype: 'trimtick' }));
  assert.equal(check('Hello', { kind: 'string', datatype: 'prose' }), false);
  assert.equal(check('Hello', { kind: 'prose', datatype: 'string' }), false);
});

test('apply preflights the entire batch before the first adapter call', () => {
  let writes = 0;
  const root = { address: '$', children: ['x', 'y'].map(name => ({ name, address: '$.' + name })) };
  const namespace = { root, children: binding => binding.children ?? [], mutate: { replace() { writes++; } } };
  const result = planMutation([
    { op: 'replace', target: '$.x', kind: 'prose', value: 'valid' },
    { op: 'replace', target: '$.y', datatype: 'prose', value: ' invalid' },
  ], namespace);
  assert.ok(result.ok);
  const applied = applyMutationPlan(result.plan, namespace, revised);
  assert.equal(applied.errors[0].code, 'SANSA_MUTATE_TARGET_UNSUPPORTED_VALUE');
  assert.equal(writes, 0);
});

test('lowering preflights all nested intent before reading a plain payload', () => {
  const instruction = parseInstructionOrThrow(
    'create $.x with { "bad.key" = [ :symbol, |Hello|, :string, "plain" ] }', revised,
  );
  const parent = instruction.mutation.value;
  const first = { path: 'value["bad.key"][0]', kind: 'symbol', datatype: 'symbol' };
  const second = { path: 'value["bad.key"][1]', kind: 'string', datatype: 'string' };
  const getter = Object.getOwnPropertyDescriptor(parent.literal, 'value').get;
  let calls = 0;
  Object.defineProperty(parent.literal, 'value', { get() { calls++; return getter.call(this); } });
  assert.equal(lowerInstruction(instruction).errors[0].path, first.path);
  assert.equal(lowerInstruction(instruction, { authorizeLoss: [first] }).errors[0].path, second.path);
  assert.equal(calls, 0);
  const result = lowerInstruction(instruction, { authorizeLoss: [first, second] });
  assert.deepEqual(result.warnings.map(w => w.path), [first.path, second.path]);
  assert.deepEqual(result.request.value, { 'bad.key': ['Hello', 'plain'] });
  assert.equal(calls, 1);
});

test('explicit target validates a complete stream before exposing any records', () => {
  const error = new Error('invalid established prose');
  const reader = createHeaderProseConsumer({}, { importAesEvents() { throw error; } });
  assert.throws(() => reader.fromStream({ context: {}, events: [] }), error);
});

test('configured providers reject unsupported revised input or preserve claims and each carrier', {
  skip: !process.env.SANSA_AEON_AES_MODULE || !process.env.SANSA_AEON_CORE_MODULE,
}, async () => {
  const core = await import(pathToFileURL(process.env.SANSA_AEON_CORE_MODULE));
  const aes = await import(pathToFileURL(process.env.SANSA_AEON_AES_MODULE));
  // The pinned 0.21.0 integration must fail closed. A candidate checkout
  // explicitly requested via AEON_ROOT must always exercise the full contract.
  if (!process.env.AEON_ROOT && typeof core.inspectAeon !== 'function') {
    const response = await evaluateQueryForWorkbench({
      sourceKind: 'aeon', target: 'header-prose', source: ':title=>`Header`',
      query: 'from $.<"aeon">.title select .',
    });
    assert.equal(response.ok, false);
    assert.equal(response.errors[0].code, 'SANSA_QUERY_WORKBENCH_REVISED_UNAVAILABLE');
    return;
  }
  const reader = createHeaderProseConsumer(core, aes);
  const input = ':title=>`Header`\ntitle="Body"\ntext:copy=>`Hello`';
  const source = reader.fromSource(input);
  for (const address of ['$.<"aeon">', '$.<"constructor">', '$.<"aeon">.title.^.^.title']) {
    assert.deepEqual(resolveAddress(address, source).bindings, []);
    assert.equal(evaluateQuery('from ' + address + ' select .', source).results.length, 0);
  }
  assert.equal(resolveAddress('$.<"aeon">.title.^.title', source).bindings[0].value, 'Header');
  const resultPlan = planInstruction('from $.items.*\ncreate x with ["a","b"]',
    reader.fromSource('items=[{},{}]'), { ...reader.instruction, mutate: { budget: { maxOperations: 1 } } });
  assert.equal(resultPlan.ok, false);
  assert.equal(resultPlan.loweredRequest[0].value, resultPlan.loweredRequest[1].value);
  for (const datatype of ['int32', 'uint8', 'float64', 'decimal', 'triple']) {
    const denied = validateMutationPlanTarget({ operations: [{ op: 'replace', kind: 'prose', datatype, value: 'text' }] }, revised.target);
    assert.equal(denied.ok, false);
    assert.equal(denied.errors[0].targetFormat, revised.target);
    assert.equal(planInstruction('create $.x with { a = :' + datatype + ', >`hello` }', source, {
      ...reader.instruction, authorizeLoss: [{ path: 'value.a', kind: 'prose', datatype }],
    }).ok, false);
  }
  const query = 'from $.<"aeon">.title%ProseLiteral select .';
  const [record] = evaluateQuery(query, source).results;
  assert.deepEqual(source.record(record.binding), { header: '$.title', kind: 'ProseLiteral', value: 'Header' });
  assert.equal(evaluateQuery('from $.<"aeon">.title#prose select .', source).results.length, 0);
  assert.equal(evaluateQuery('from $.text where . == "Hello" select .', source).results.length, 1);
  assert.throws(() => reader.fromSource(':mode="strict"\nname="Example"', { mode: 'transport' }));
  const result = lowerInstruction('create $.x with >`  Hello // literal, create {x}\\n  World`', reader.instruction);
  assert.deepEqual(result.request, { op: 'create', parent: '$', name: 'x', kind: 'prose', value: 'Hello // literal, create {x}\nWorld' });
  const preview = {
    source: ':title=>`Head`\ntitle=>`Body`',
    requestKind: 'instruction', requestSource: 'replace $.title with >`  Hello`',
    options: { targetFormat: 'header-prose' },
  };
  const planned = await runMutationForWorkbench(preview);
  assert.equal(planned.ok, true);
  assert.equal(planned.source, preview.source);
  assert.deepEqual(planned.loweredRequest, { op: 'replace', target: '$.title', kind: 'prose', value: 'Hello' });
  const denied = await runMutationForWorkbench({ ...preview, mode: 'apply' });
  assert.equal(denied.ok, false);
  assert.equal(denied.source, preview.source);
  const stream = { context: { projection: 'aeon.document.v1' }, events: [source.record(record.binding)] };
  for (const [sourceKind, value] of [['aeon', ':title=>`Header`'], ['telex', aes.encodeTelex2(stream)],
    ['film', aes.encodeFilm2(stream)]]) {
    const response = await evaluateQueryForWorkbench({ sourceKind, target: 'header-prose', source: value, query });
    assert.equal(response.ok, true, response.text);
    assert.equal(response.text, '$.<"aeon">.title = >`Header`');
  }
});
