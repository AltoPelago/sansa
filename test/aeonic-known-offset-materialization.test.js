import test from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { evaluateAeonicKnownOffsetMaterialization as evaluate, evaluateAeonicKnownOffsetMaterializationText as text, AEONIC_TEMPORAL_KNOWN_OFFSET_MATERIALIZATION_PROFILE as profile } from '@altopelago/sansa';
import { evaluateAeonicKnownOffset as convert, AEONIC_TEMPORAL_KNOWN_OFFSET_PROFILE as conversionProfile } from '../src/aeonic-temporal-known-offset.js';
import { RationalJsonNumber } from '../src/aeonic-rational-json.js';
const authored = value => ({ temporal: { category: 'knownOffsetDateTime', value } });
const request = value => ({ operation: 'materialize', input: { value, policy: { profile, dateGranularity: 'day', clockForm: 'second' } } });
const source = authored('2024-03-01T09:30:00.1000+00:00');
const code = (result, reason, stage, path = null) => assert.deepEqual(result, { outcome: 'diagnostic', reason, context: { stage, path } });

test('materialized bundles chain through conversion and keep source claims and histories', () => {
  const input = { ...source, history: { clamping: 'clamping-declared', approximation: 'approximation-declared' }, originDateGranularity: 'year', originClockForm: 'hour' };
  const first = evaluate(request(input));
  assert.equal(first.literal, '2024-03-01T09:30:00.1+00:00');
  const converted = convert({ operation: 'convert', input: { value: first.value, policy: { profile: conversionProfile, destinationOffset: 'Z' } } });
  const second = evaluate(request(converted.value)), again = evaluate(request(second.value));
  assert.equal(second.literal, '2024-03-01T09:30:00.1Z');
  assert.deepEqual(second, again); assert.equal(second.value.originalOffset, '+00:00');
  assert.deepEqual(second.value.history, input.history); assert.equal(second.value.originClockForm, 'hour');
  assert.equal(input.temporal.value, '2024-03-01T09:30:00.1000+00:00');
});

test('native ingress rejects host hooks, proxies, subclasses and sparse data without executing them', () => {
  let effects = 0;
  const getter = { get input() { effects++; return {}; } };
  const fn = () => {}; Object.defineProperty(fn, 'toJSON', { get() { effects++; return () => request(source); } });
  const proxy = new Proxy({}, { getPrototypeOf() { effects++; throw Error('trap'); } });
  class SubArray extends Array {}
  const raw = Object.create(RationalJsonNumber.prototype); Object.defineProperty(raw, 'text', { get() { effects++; return '-0'; } });
  for (const value of [getter, fn, proxy, new SubArray(), raw, [undefined], Array(1), 1n, new Date()]) assert.throws(() => evaluate(value), TypeError);
  assert.equal(effects, 0);
});

test('ordinary cross-realm arrays, null-prototype records and exact raw tokens retain admission behavior', () => {
  const derived = evaluate(request(source)).value;
  const foreign = runInNewContext('[]'); foreign.push(...derived.temporal.pieces); derived.temporal.pieces = foreign;
  assert.equal(evaluate(request(derived)).outcome, 'value');
  assert.equal(evaluate(Object.assign(Object.create(null), request(source))).outcome, 'value');
  const logical = request({ temporal: { category: 'container', n: new RationalJsonNumber('-0') } });
  const raw = JSON.stringify(logical).replace('{"text":"-0"}', '-0'), bytes = Buffer.byteLength(raw);
  code(evaluate(logical, { resourceLimits: { maxRequestBytes: bytes } }), 'unsupported_domain', 5, '/input/value/temporal/category');
  code(evaluate(logical, { resourceLimits: { maxRequestBytes: bytes - 1 } }), 'resource_limit', 1);
  code(text('{"operation":"materialize","operation":"materialize","input":{}}'), 'invalid_operand', 2);
});

test('trusted materialization options are closed and require a dense singleton capability list', () => {
  for (const options of [{ resourceLimits: null }, { resourceLimits: { maxOutputCharacters: true } }, { resourceLimits: { typo: 1 } },
    { capabilities: [] }, { capabilities: Array(1) }, { capabilities: ['materialization', 'materialization'] }, { capabilities: undefined }]) assert.throws(() => evaluate(request(source), options), TypeError);
  assert.equal(evaluate(request(source), { capabilities: ['materialization'] }).outcome, 'value');
});

test('shared native graphs and wide records hit byte admission before unbounded expansion', () => {
  let dag = {}; for (let i = 0; i < 24; i++) dag = { a: dag, b: dag };
  code(evaluate(request({ temporal: { category: 'container', dag } })), 'resource_limit', 1);
  const cycle = {}; cycle.self = cycle; code(evaluate(cycle), 'invalid_operand', 2);
  const wide = Object.fromEntries(Array.from({ length: 10000 }, (_, i) => ['k' + i, 0]));
  code(evaluate(wide, { resourceLimits: { maxRequestBytes: 7 } }), 'resource_limit', 1);
});

test('all nine explicit date/clock selectors match complete forms without using origin metadata', () => {
  for (const date of ['2024-', '2024-03', '2024-03-01']) for (const clock of ['09', '09:30', '09:30:00.125000']) {
    const dateGranularity = date.length === 5 ? 'year' : date.length === 7 ? 'month' : 'day';
    const clockForm = clock.length === 2 ? 'hour' : clock.length === 5 ? 'minute' : 'second';
    const value = { ...authored(date + 'T' + clock + '+00:00'), originDateGranularity: 'undeclared', originClockForm: 'undeclared' };
    const result = evaluate({ operation: 'materialize', input: { value, context: { profile }, policy: { dateGranularity, clockForm } } });
    assert.equal(result.literal, date + 'T' + clock.replace(/125000$/, '125') + '+00:00');
    assert.equal(result.value.temporal.pieces.length, dateGranularity === 'year' ? 366 : dateGranularity === 'month' ? 31 : 1);
    assert.equal(result.value.originDateGranularity, 'undeclared'); assert.equal(result.value.originClockForm, 'undeclared');
    assert.equal(result.value.originalOffset, '+00:00'); assert.equal(result.metadata.evaluation, 'exact-for-policy');
  }
});

test('matching is exact across endpoint flags, missing coordinates and output guards', () => {
  const q = request(authored('2024-03-01T09:30Z')); q.input.policy.clockForm = 'minute';
  const minute = evaluate(q).value;
  const input = structuredClone(minute); input.temporal.pieces[0].includeEnd = true;
  code(evaluate({ ...q, input: { ...q.input, value: input } }), 'unrepresentable_result', 7);
  const gap = structuredClone(minute); gap.temporal.pieces = [
    { kind: 'interval', start: '2024-03-01T09:30:00', end: '2024-03-01T09:30:30', includeStart: true, includeEnd: false },
    { kind: 'interval', start: '2024-03-01T09:30:30', end: '2024-03-01T09:31:00', includeStart: false, includeEnd: false },
  ];
  code(evaluate({ ...q, input: { ...q.input, value: gap } }), 'unrepresentable_result', 7);
  const literal = evaluate(q).literal;
  code(evaluate(q, { resourceLimits: { maxOutputCharacters: literal.length - 1 } }), 'resource_limit', 7);
  assert.equal(evaluate(q, { resourceLimits: { maxOutputCharacters: literal.length } }).literal, literal);
  const year = { ...q, input: { ...q.input, policy: { profile, dateGranularity: 'year', clockForm: 'minute' } } };
  code(evaluate(year, { resourceLimits: { maxWork: 366 } }), 'resource_limit', 6);
  code(evaluate(year, { resourceLimits: { maxWork: 367 } }), 'unrepresentable_result', 7);
});

test('profile and both selectors are explicit and deferred claims never produce a literal', () => {
  const q = request(source); delete q.input.policy.profile;
  code(evaluate(q), 'invalid_policy', 3, '/input/policy/profile');
  q.input.context = { profile }; delete q.input.policy.clockForm;
  code(evaluate(q), 'invalid_policy', 3, '/input/policy/clockForm');
  q.input.policy.clockForm = 'second'; q.input.policy.unknown = 1;
  code(evaluate(q), 'invalid_policy', 3, '/input/policy/unknown');
  for (const suffix of ['-00:00', 'Z&Europe/Paris']) {
    const r = evaluate(request(authored('2024-03-01T09:30:00' + suffix)));
    assert.equal(r.reason, 'unsupported_domain'); assert.equal('value' in r, false); assert.equal('literal' in r, false);
  }
});

test('upper domain extent and arithmetic continuation retain complete frame and metadata', () => {
  const result = evaluate({ operation: 'materialize', input: { value: authored('9999-12-31T23Z'), policy: { profile, dateGranularity: 'day', clockForm: 'hour' } } });
  assert.equal(result.literal, '9999-12-31T23Z');
  assert.deepEqual(result.value.temporal.pieces[0].end, { boundary: 'endOfDomain' });
  assert.equal(result.value.temporal.pieces[0].includeEnd, false);
});
