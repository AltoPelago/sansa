import test from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import {
  BINDING,
  PROFILE,
  createCivilDayContext,
  shiftCivilDay,
  shiftCivilDayText,
} from '@altopelago/sansa/temporal-wtc-civil-day';

const source = '2024-02-28T02:30:00.2500+00:00&US/Eastern';
const request = (text = source, count = '1') => ({
  binding: BINDING,
  operation: 'shiftCivilDay',
  input: { claim: { datatype: 'wtc', text } },
  policy: { profile: PROFILE, count },
});

test('civil day shifts preserve spelling, never restore omitted offsets', () => {
  const req = request(),
    out = shiftCivilDay(req);
  assert.equal(out.derivedClaim.text, '2024-02-29T02:30:00.2500&US/Eastern');
  assert.equal(out.offsetDisposition, 'knownOffsetOmitted');
  assert.deepEqual(shiftCivilDayText(Buffer.from(JSON.stringify(req))), out);
  assert.equal(
    shiftCivilDay(request(out.derivedClaim.text, '-1')).derivedClaim.text,
    source.replace('+00:00', ''),
  );
  assert.equal(shiftCivilDay(request(source, '0')).derivedClaim.text, source);
  req.input.claim.text = 'changed';
  assert.equal(out.claim.text, source);
  assert.equal(shiftCivilDay(runInNewContext('(' + JSON.stringify(request()) + ')')).outcome, 'derived');
});

test('civil day context snapshots defaults and resets work', () => {
  const resourceLimits = { calendarWork: 0 },
    ctx = createCivilDayContext({ profile: PROFILE, resourceLimits });
  resourceLimits.calendarWork = 1;
  const req = request();
  delete req.policy.profile;
  assert.equal(shiftCivilDay(req).reason, 'invalid_policy');
  assert.equal(ctx.shiftCivilDay(req, { calendarWork: 1 }).outcome, 'derived');
  assert.equal(ctx.shiftCivilDay(req).work.calendar, '0');
  req.policy.profile = 'other';
  assert.equal(ctx.shiftCivilDay(req).reason, 'unsupported_profile');
  for (const invalid of [
    null,
    { nodes: false },
    { depth: -1 },
    { countDigits: 2 ** 31 },
    { authorityWork: 1 },
  ])
    assert.throws(() => ctx.shiftCivilDay(req, invalid), TypeError);
  assert.throws(() => createCivilDayContext({ capabilities: Array(1) }), TypeError);
  const amount = '9'.repeat(5000);
  assert.equal(
    shiftCivilDay(request(source, amount), { countDigits: 5000 }).reason,
    'target_year_out_of_range',
  );
});

test('civil day admission rejects hooks, holes and cycles without graph expansion', () => {
  let touched = 0;
  function trap() {
    touched++;
    throw Error('unexpected callback');
  }
  const cycle = {};
  cycle.self = cycle;
  const invalid = [
    {
      get binding() {
        return trap();
      },
    },
    Object.defineProperty(request().input.claim, 'text', { get: trap }),
    Object.defineProperty([], 0, { get: trap, enumerable: true }),
    Array(2),
    [1],
    cycle,
    new Proxy({}, { ownKeys: trap }),
    { toJSON: trap },
    new Map(),
    '\ud800',
  ];
  for (const value of invalid) assert.equal(shiftCivilDay(value).reason, 'invalid_request');
  assert.equal(touched, 0);
  let graph = {};
  for (let i = 0; i < 28; i++) graph = [graph, graph];
  assert.equal(shiftCivilDay(graph).reason, 'resource_limit');
});

test('civil day text syntax precedes logical guards and numbers remain prohibited', () => {
  for (const text of [
    '[0,]',
    '{"a":0,"\\u0061":1}',
    '"\\ud800"',
    '\ufeff{}',
    Buffer.from([255]),
    '['.repeat(5000),
  ])
    assert.equal(shiftCivilDayText(text, { nodes: 0 }).reason, 'invalid_request');
  for (const raw of ['1e99999', '9'.repeat(5000)]) {
    assert.equal(shiftCivilDayText(raw, { nodes: 0 }).reason, 'resource_limit');
    assert.equal(shiftCivilDayText(raw).reason, 'invalid_request');
  }
  assert.equal(
    shiftCivilDayText('{"z":3,"1":"very long"}', { logicalRequestBytes: 6 }).reason,
    'invalid_request',
  );
  assert.equal(shiftCivilDayText('['.repeat(5000) + ']'.repeat(5000)).reason, 'resource_limit');
});

test('validate the original context and fraction position before eligibility', () => {
  for (const text of [
    '2025-05-01T12:30.1&UTC/Test',
    '2025-05-01T12:60.0&X',
    '2025-05-01T12:30:00&T12:Z',
    '2025-05-01T12:30:00&Zone/T12:Z',
  ]) {
    const req = request(text, '0');
    for (const out of [shiftCivilDay(req), shiftCivilDayText(JSON.stringify(req))]) {
      assert.equal(out.reason, 'malformed_wtc', text);
      assert.equal(out.work.calendar, '0');
      assert.ok(!Object.hasOwn(out, 'derivedClaim'));
    }
  }
  const valid = '2025-05-01T12:30:00.1&T12Z';
  assert.equal(shiftCivilDay(request(valid, '0')).derivedClaim.text, valid);
  assert.equal(shiftCivilDay(request('2025-05-01T12:&Etc/UTC')).reason, 'incomplete_civil_fields');
});

test('literal UTF-16 halves cannot borrow their missing half from an escape', () => {
  for (const raw of ['"\ud800\\udc00"', '"\\ud800\udc00"', '{"\ud800\\udc00":0}']) {
    assert.equal(shiftCivilDayText(raw, { nodes: 0 }).reason, 'invalid_request');
  }
  for (const raw of ['"\\ud800\\udc00"', '"\ud800\udc00"'])
    assert.equal(shiftCivilDayText(raw, { nodes: 0 }).reason, 'resource_limit');
});

test('native brands survive prototype changes and wide input stops before key copies', () => {
  for (const exotic of [
    new Map([['count', '-1']]),
    new Date(),
    new Number(2),
    new Set(),
    Promise.resolve(),
    new Uint8Array(),
    new WeakRef({}),
    new FinalizationRegistry(() => {}),
    new URL('https://example.org/'),
    new URLSearchParams('count=-1'),
    new Intl.NumberFormat(),
    new Intl.DateTimeFormat(),
    [1].values(),
  ]) {
    const req = request();
    req.policy = Object.assign(Object.setPrototypeOf(exotic, null), req.policy);
    assert.equal(shiftCivilDay(req).reason, 'invalid_request');
  }
  const req = request();
  Object.setPrototypeOf(req.policy, null);
  assert.equal(shiftCivilDay(req).outcome, 'derived');
  for (const width of [32, 1024]) {
    const wide = Object.fromEntries(Array.from({ length: width }, (_, i) => ['k' + i, false]));
    const extra = Object.assign([], wide);
    const keys = Reflect.ownKeys;
    let copies = 0;
    try {
      Reflect.ownKeys = (value) => {
        const result = keys(value);
        if (value === wide || value === extra) copies += result.length;
        return result;
      };
      assert.equal(shiftCivilDay(wide, { nodes: 1 }).reason, 'resource_limit');
      assert.equal(shiftCivilDay(extra, { nodes: 1 }).reason, 'invalid_request');
    } finally {
      Reflect.ownKeys = keys;
    }
    assert.equal(copies, 0);
  }
});

test('a raised depth allowance preserves the native shape diagnostic', () => {
  let deep = [];
  for (let i = 0; i < 120; i++) deep = [deep];
  assert.equal(shiftCivilDay(deep, { depth: 121 }).stage, 'shape');
  assert.equal(shiftCivilDay(deep).reason, 'resource_limit');
});

test('disguised native leaves reject before later guards or a deep clone', () => {
  const req = request();
  const module = new WebAssembly.Module(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]));
  req.policy = Object.assign(Object.setPrototypeOf(module, null), req.policy);
  assert.equal(shiftCivilDay(req).stage, 'admission');
  const weak = Object.setPrototypeOf(new WeakRef({}), null);
  assert.equal(shiftCivilDay([weak, null], { nodes: 2 }).reason, 'invalid_request');
  let deep = [];
  for (let i = 0; i < 120; i++) deep = [deep];
  assert.equal(shiftCivilDay([deep, weak], { depth: 123 }).stage, 'admission');
});

test('nested native brands reject before a later sibling can exhaust admission', () => {
  const module = new WebAssembly.Module(Uint8Array.of(0, 97, 115, 109, 1, 0, 0, 0));
  for (const value of [new WeakRef({}), module, new FinalizationRegistry(() => {})]) {
    const disguised = Object.assign(Object.setPrototypeOf(value, null), { child: {} });
    assert.equal(shiftCivilDay([disguised, null], { nodes: 3 }).reason, 'invalid_request');
    assert.equal(shiftCivilDay([disguised, null], { nodes: 1 }).reason, 'resource_limit');
  }
  assert.equal(shiftCivilDay([{ child: {} }, null], { nodes: 3 }).reason, 'resource_limit');
});

test('earlier hidden accessors and later text guards respect record order', () => {
  let reads = 0;
  function hidden(target) {
    return Object.defineProperty(target, 'a', {
      get() {
        reads++;
        throw Error();
      },
    });
  }
  const earlier = Object.assign(hidden({}), { b: 'long' });
  assert.equal(shiftCivilDay(earlier, { textBytes: 2 }).reason, 'invalid_request');
  assert.equal(shiftCivilDay(hidden({ b: 'long' }), { textBytes: 2 }).reason, 'resource_limit');
  assert.equal(shiftCivilDay(earlier, { nodes: 1 }).reason, 'resource_limit');
  assert.equal(reads, 0);
});

test('a completed exotic subtree wins before a later guard without reading unchecked siblings', () => {
  for (const host of [new Intl.NumberFormat(), new Intl.DateTimeFormat(), [1].values()]) {
    const disguised = Object.assign(Object.setPrototypeOf(host, null), { child: {} });
    let calls = 0;
    const later = {
      get unsafe() {
        calls++;
        throw Error();
      },
    };
    assert.equal(shiftCivilDay([disguised, later], { nodes: 3 }).reason, 'invalid_request');
    assert.equal(shiftCivilDay([{ child: {} }, later], { nodes: 3 }).reason, 'resource_limit');
    assert.equal(calls, 0);
  }
});

test('raised depth checks completed iterators in either sibling order', () => {
  let deep = [];
  for (let i = 0; i < 120; i++) deep = [deep];
  const host = Object.assign(Object.setPrototypeOf([1].values(), null), { child: {} });
  for (const subtree of [[deep, host], [host, deep]]) {
    for (const nodes of [125, 126]) {
      const result = shiftCivilDay([subtree, null], { nodes, depth: 125 });
      assert.equal(result.reason, 'invalid_request');
      assert.equal(result.stage, 'admission');
    }
  }
});

test('completed record checks survive raised depth even when the host itself is tall', () => {
  for (const height of [32, 33, 64]) {
    let child = [];
    for (let i = 2; i < height; i++) child = [child];
    const host = Object.assign(Object.setPrototypeOf([1].values(), null), { child });
    const limits = { nodes: height + 1, depth: height + 1 };
    assert.equal(shiftCivilDay([host, null], limits).reason, 'invalid_request');
    assert.equal(shiftCivilDay([{ child }, null], limits).reason, 'resource_limit');
  }
});

test('depth capacity applies before traversal and keeps native snapshots bounded', () => {
  let deep = [];
  for (let i = 1; i < 128; i++) deep = [deep];
  assert.equal(shiftCivilDay(deep, { depth: 128 }).stage, 'shape');
  assert.equal(shiftCivilDay([deep], { depth: 128 }).reason, 'resource_limit');
  for (const depth of [129, 5005]) {
    assert.throws(() => createCivilDayContext({ resourceLimits: { depth } }), TypeError);
    assert.throws(() => shiftCivilDay(deep, { depth }), TypeError);
    assert.throws(() => shiftCivilDayText('{}', { depth }), TypeError);
  }
  let child = [];
  for (let i = 1; i < 32; i++) child = [child];
  const item = Object.assign(Object.setPrototypeOf([1].values(), null), { child });
  const branch = deep[0][0];
  for (const nodes of [161, 162]) {
    const result = shiftCivilDay([{ branch, item }, null], { depth: 128, nodes });
    assert.equal(result.stage, 'admission');
    assert.equal(result.reason, 'invalid_request');
  }
});
