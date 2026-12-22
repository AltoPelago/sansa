// Adapted from AltoPelago/aeonic at d88f7529e1ef43745e09d6b4c33dd6d2366f2422.
// Copyright (c) 2026 Patrik. MIT, see LICENSE.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BINDING,
  createStringContext,
  evaluateString,
  evaluateStringText,
  stringOperation as run,
} from '@altopelago/sansa/string';
const s = (value) => ({ category: 'string', value });
const n = (value) => ({ category: 'finiteNumber', value });
const req = { binding: BINDING, operation: 'length', input: { operands: [s('😀e\u0301')] } };
test('operations count scalar boundaries and preserve spelling', () => {
  assert.deepEqual(evaluateString(req).value, n('3'));
  assert.deepEqual(run('charAt', [s('😀e\u0301'), n('-1.00')]).value, s('\u0301'));
  assert.deepEqual(run('slice', [s('A😀B'), n('10e-1'), n('-1')]).value, s('😀'));
  assert.deepEqual(run('concat', [s('e'), s('\u0301')]).value, s('e\u0301'));
  assert.equal(run('contains', [s('e\u0301'), s('é')]).value.value, false);
  assert.equal(run('contains', [s(''), s('')]).value.value, true);
  assert.deepEqual(run('trim', [s('\x85\ufeff \u3000')]).value, s('\ufeff'));
  assert.deepEqual(run('trim', [s(' a ')], { mode: 'end' }).value, s(' a'));
});
test('exact positions and invalid inputs', () => {
  const huge = '9'.repeat(4000);
  assert.equal(run('charAt', [s(''), n('1e' + huge)]).reason, 'index_out_of_range');
  assert.equal(run('charAt', [s('A'), n('1e-' + huge)]).reason, 'invalid_index');
  assert.deepEqual(run('slice', [s('A'), n('-1e' + huge)]).value, s('A'));
  const bundle = {
    number: { category: 'exactNumber', coefficient: '-1', exponent: '0' },
    history: 'approximation-declared',
  };
  assert.deepEqual(run('charAt', [s('AB'), bundle]).value, s('B'));
  bundle.number = { category: 'exactRational', coefficient: '1', exponent: '0', denominator: '3' };
  assert.equal(run('charAt', [s('A'), bundle]).reason, 'invalid_index');
  bundle.number.coefficient = '3';
  assert.equal(run('charAt', [s('A'), bundle]).reason, 'invalid_operand');
  assert.equal(run('concat', [s('A'), n('1')]).reason, 'incompatible_operand');
});
test('admission, settings and work precede bounds or output', () => {
  const r = JSON.stringify(req);
  for (const t of ['{"x":false,"x":true}', r.replace('😀', '\\ud800'), '['.repeat(80) + ']'.repeat(80)])
    assert.equal(evaluateStringText(t).stage, 'admission');
  assert.deepEqual(evaluateStringText(r), evaluateString(req));
  const shared = s('😀');
  assert.equal(run('concat', [shared, shared], {}, { resourceLimits: { inputScalars: 1 } }).stage, 'operand');
  assert.equal(run('charAt', [shared, n('5')], {}, { resourceLimits: { stringWork: 1 } }).work, '0');
  assert.equal(run('length', [shared], {}, { resourceLimits: { resultBytes: 0 } }).work, '2');
  const ctx = createStringContext({ resourceLimits: { stringWork: 0 } });
  assert.equal(ctx.evaluate(req).stage, 'work');
  assert.equal(ctx.evaluate(req, { resourceLimits: { stringWork: 4 } }).outcome, 'value');
  assert.equal(evaluateString(req, { capabilities: [] }).reason, 'unsupported_capability');
  for (const options of [
    { capabilities: Array(1) },
    { resourceLimits: null },
    { resourceLimits: { depth: true } },
  ])
    assert.throws(() => createStringContext(options), TypeError);
});
test('native admission rejects cycles and accessors without invocation', () => {
  let calls = 0;
  const cycle = [];
  cycle.push(cycle);
  for (const bad of [
    cycle,
    {
      get x() {
        calls++;
      },
    },
    new Proxy(
      {},
      {
        ownKeys() {
          calls++;
          return [];
        },
      },
    ),
    Array(1),
  ])
    assert.equal(evaluateString(bad).reason, 'invalid_request');
  assert.equal(calls, 0);
});
test('omitted policy preserves request size at the exact byte boundary', () => {
  const args = [s('é'.repeat(32709))];
  assert.deepEqual(run('length', args).value, n('32709'));
  assert.equal(run('length', args, {}).reason, 'resource_limit');
});
test('native host slots survive prototype replacement and remain ineligible', () => {
  const target = {};
  for (const proto of [Object.prototype, null]) {
    for (const obj of [new WeakRef(target), new Intl.Collator(), new AbortController()]) {
      const request = Object.assign(Object.setPrototypeOf(obj, proto), req);
      assert.equal(evaluateString(request).reason, 'invalid_request');
      assert.equal(evaluateString({ ...req, input: { operands: [request] } }).reason, 'invalid_request');
    }
    assert.equal(evaluateString(Object.assign(Object.create(proto), req)).outcome, 'value');
  }
});

test('raised native depth cannot hide a host object behind a deep sibling', () => {
  let deep = null;
  for (let i = 0; i < 4000; i++) deep = [deep];
  const check = (host) =>
    evaluateString(
      { ...req, input: { operands: [{ category: 'other', deep, host }] } },
      { resourceLimits: { depth: 7000 } },
    );
  assert.equal(check({}).reason, 'incompatible_operand');
  for (const obj of [
    new WeakRef({}),
    new Intl.Collator(),
    new AbortController(),
    new Intl.DateTimeFormat(),
    new FinalizationRegistry(() => {}),
  ]) {
    assert.equal(check(Object.setPrototypeOf(obj, null)).stage, 'admission');
  }
});

test('stream internal slots are ineligible at both request and operand boundaries', () => {
  for (const ctor of [TextEncoderStream, TextDecoderStream, CompressionStream, DecompressionStream]) {
    const make = () => new ctor(...(ctor.name.startsWith('Text') ? [] : ['gzip']));
    for (const proto of [null, Object.prototype]) {
      const host = Object.assign(Object.setPrototypeOf(make(), proto), req);
      assert.equal(evaluateString(host).reason, 'invalid_request');
      const nested = Object.assign(Object.setPrototypeOf(make(), proto), s('ok'));
      assert.equal(run('length', [nested]).reason, 'invalid_request');
    }
  }
});

test('concat checks exact escaped envelope size before joining repeated values', () => {
  const item = s('😀\n"\\\u0000\u001f\tñ');
  const values = [item, item];
  const result = run('concat', values);
  const bytes = Buffer.byteLength(JSON.stringify(result));
  const withLimit = resultBytes => run('concat', values, undefined, { resourceLimits: { resultBytes } });
  assert.deepEqual(withLimit(bytes), result);
  assert.equal(withLimit(bytes - 1).reason, 'resource_limit');
  assert.throws(() => withLimit(268435457), TypeError);

  const repeated = Array(64).fill(s('\u0000'.repeat(2048)));
  const join = Array.prototype.join;
  let joined = false;
  try {
    Array.prototype.join = function (...args) {
      if (this.length === repeated.length) joined = true;
      return join.apply(this, args);
    };
    const result = run('concat', repeated, undefined, {resourceLimits:{
      textBytes: 1000000, logicalRequestBytes: 1000000, inputScalars: 200000,
      outputScalars: 200000, stringWork: 200000,
    }});
    assert.deepEqual(result, { outcome: 'diagnostic', stage: 'output', reason: 'resource_limit', work: '131073' });
    assert.equal(joined, false);
  } finally {
    Array.prototype.join = join;
  }
});
