import { OFFSET_MATERIALIZATION_EXAMPLES } from './offset-materialization-examples.mjs';
import { OFFSET_ARITHMETIC_EXAMPLES } from './offset-arithmetic-examples.mjs';
import { KNOWN_OFFSET_EXAMPLES } from './known-offset-examples.mjs';
import { ANCHOR_EXAMPLES } from './anchor-examples.mjs';
import { CLOCK_EXAMPLES } from './clock-examples.mjs';
import { DATETIME_EXAMPLES } from './datetime-examples.mjs';
import { TEMPORAL_EXAMPLES } from './temporal-examples.mjs';
import { parseStrictJson, exceedsJsonDepth } from '../../src/aeonic-json.js';
export const ARITHMETIC_LIMITS = Object.freeze({ requestBytes: 262144, outputPolicyBytes: 16384, policyDepth: 8, resultBytes: 1048576, timeoutMs: 4000 });
export const ARITHMETIC_LANES = Object.freeze({
  offsetMaterialization: { title: 'Offset materialization', snapshot: '0.1', profile: 'aeonic.operations.temporal.known-offset-materialization.v1' },
  offsetArithmetic: { title: 'Offset arithmetic', snapshot: '0.1', profile: 'aeonic.operations.temporal.known-offset-arithmetic.v1' },
  offset: { title: 'Known offsets', snapshot: '0.1', profile: 'aeonic.operations.temporal.known-offset.v1' },
  anchor: { title: 'Date anchoring', snapshot: '0.1', profile: 'aeonic.operations.temporal.civil-anchor.v1' },
  clock: { title: 'Civil clocks', snapshot: '0.1', profile: 'aeonic.operations.temporal.civil-clock.v1' },
  datetime: { title: 'Civil date-times', snapshot: '0.1', profile: 'aeonic.operations.temporal.civil-datetime.v1' },
  temporal: { title: 'Civil dates', snapshot: '0.1', profile: 'aeonic.operations.temporal.civil-date.v1' },
  finite: { title: 'Finite arithmetic', snapshot: '0.1', profile: 'aeonic.operations.arithmetic.exact.v1' },
  rational: { title: 'Rational & rounding', snapshot: '0.2', profile: 'aeonic.operations.arithmetic.rational.v1' },
});
export function utf8Bytes(text, allowance) {
  let bytes = 0;
  for (const character of text) {
    const point = character.codePointAt(0);
    bytes += point <= 0x7f ? 1 : point <= 0x7ff ? 2 : point <= 0xffff ? 3 : 4;
    if (bytes > allowance) break;
  }
  return bytes;
}
export function validateArithmeticInput(input, limits = ARITHMETIC_LIMITS) {
  if (!input || typeof input !== 'object' || Array.isArray(input)
      || Object.keys(input).some(key => !['lane', 'requestText', 'outputPolicyText'].includes(key))
      || !Object.hasOwn(input, 'lane') || !Object.hasOwn(input, 'requestText')
      || typeof input.lane !== 'string' || !Object.hasOwn(ARITHMETIC_LANES, input.lane) || typeof input.requestText !== 'string') {
    throw new TypeError('Expected a finite/rational/civil-date/civil-date-time/civil-clock/anchoring capability and logical JSON request text.');
  }
  if (['temporal', 'datetime', 'clock', 'anchor', 'offset', 'offsetArithmetic', 'offsetMaterialization'].includes(input.lane) && Object.hasOwn(input, 'outputPolicyText')) throw new TypeError('Temporal capabilities require explicit separate operations; numerical convenience policy is unavailable.');
  const policy = Object.hasOwn(input, 'outputPolicyText') ? input.outputPolicyText : '';
  if (typeof policy !== 'string') throw new TypeError('Output policy must be JSON text.');
  if (policy.length > limits.outputPolicyBytes || utf8Bytes(policy, limits.outputPolicyBytes) > limits.outputPolicyBytes) {
    throw new RangeError('Playground output policy exceeds 16 KiB.');
  }
  if (input.requestText.length + policy.length > limits.requestBytes
      || utf8Bytes(input.requestText, limits.requestBytes) + utf8Bytes(policy, limits.outputPolicyBytes) > limits.requestBytes) {
    throw new RangeError('Playground request and output policy exceed 256 KiB.');
  }
}
const authored = value => ({ number: { category: 'finiteNumber', value } });
const exact = (coefficient, exponent = '0', denominator) => ({ number: {
  category: denominator ? 'exactRational' : 'exactNumber', coefficient, exponent,
  ...(denominator ? { denominator } : {}),
}, history: 'none-declared' });
const context = lane => ({ profile: ARITHMETIC_LANES[lane].profile });
const binary = (lane, operation, left, right) => ({ operation, input: { left, right, context: context(lane) } });
const grid = { increment: { category: 'exactNumber', coefficient: '1', exponent: '-2' }, rounding: 'half-even' };
export const ARITHMETIC_EXAMPLES = [
  { id: 'finite-sum', lane: 'finite', title: 'An exact decimal sum', detail: 'Calculate 0.1 + 0.2, then choose a Number representation.', request: binary('finite', 'add', authored('0.1'), authored('0.2')) },
  { id: 'finite-combined', lane: 'finite', title: 'A Number in one call', detail: 'Calculate and materialize decimal 0.3. Both steps keep their metadata.', request: binary('finite', 'add', authored('0.1'), authored('0.2')), output: { family: 'decimal' } },
  { id: 'third', lane: 'rational', title: 'One third, exactly', detail: 'Keep 1/3 exact. Multiply the returned bundle by 3 to recover 1.', request: binary('rational', 'divide', authored('1'), authored('3')) },
  { id: 'cancel', lane: 'rational', title: 'A rational becomes whole', detail: '(1/3) × 3 normalizes to an exact decimal result before materialization.', request: binary('rational', 'multiply', exact('1', '0', '3'), authored('3')) },
  { id: 'half', lane: 'rational', title: 'Add a third and a sixth', detail: 'All four binary operations accept rational operands. The sum is exact 0.5.', request: binary('rational', 'add', exact('1', '0', '3'), exact('5', '-1', '3')) },
  { id: 'combined-third', lane: 'rational', title: 'An explicitly rounded third', detail: 'Calculate, quantize to 0.01 using half-even, then materialize 0.33 in one call.', request: binary('rational', 'divide', authored('1'), authored('3')), output: { family: 'decimal', quantize: grid } },
  { id: 'negative-tie', lane: 'rational', title: 'Half-even at a negative tie', detail: 'At increment 0.1, -1.25 rounds to -1.2. Try any of the seven explicit modes.', request: { operation: 'quantize', input: { value: authored('-1.25'), context: context('rational'), policy: { ...grid, increment: { category: 'exactNumber', coefficient: '1', exponent: '-1' } } } } },
  { id: 'nickel', lane: 'rational', title: 'A 0.05 rounding grid', detail: 'The increment defines integer multiples through zero; it does not prescribe output scale.', request: { operation: 'quantize', input: { value: authored('0.175'), context: context('rational'), policy: { ...grid, increment: { category: 'exactNumber', coefficient: '5', exponent: '-2' } } } } },
  { id: 'zero-divisor', lane: 'rational', title: 'Division by zero', detail: 'The selected exact profile returns a diagnostic with no value.', request: binary('rational', 'divide', authored('1'), authored('0')) },
  { id: 'unrepresentable', lane: 'rational', title: 'A rational is not a Number literal', detail: 'Exact 1/3 cannot be materialized as a finite Number. Explicit quantization is a separate decision.', request: { operation: 'materialize', input: { value: exact('1', '0', '3'), context: context('rational'), policy: { family: 'decimal' } } } },
  { id: 'compact', lane: 'rational', title: 'A compact million-place exponent', detail: 'An already-on-grid value stays compact instead of expanding a million digits.', request: { operation: 'quantize', input: { value: authored('1e1000000'), context: context('rational'), policy: { ...grid, increment: { category: 'exactNumber', coefficient: '1', exponent: '0' } } } } },
];
export const VALUE_EXAMPLES = [...ARITHMETIC_EXAMPLES, ...TEMPORAL_EXAMPLES, ...DATETIME_EXAMPLES, ...CLOCK_EXAMPLES, ...ANCHOR_EXAMPLES, ...KNOWN_OFFSET_EXAMPLES, ...OFFSET_ARITHMETIC_EXAMPLES, ...OFFSET_MATERIALIZATION_EXAMPLES];
export function continueArithmetic(value, lane, operation, selection) {
  if (lane === 'offsetMaterialization') {
    if (operation !== 'materialize') throw new TypeError('Materialization uses its own explicit operation.');
    return prepareOffsetMaterialization(value, selection);
  }
  if (lane === 'offsetArithmetic') {
    if (value?.temporal?.category !== 'knownOffsetDateTimeSet' || !['shiftClock', 'difference'].includes(operation)) throw new TypeError('Continue with a complete known-offset set.');
    return { operation, input: { ...(operation === 'shiftClock' ? { value: structuredClone(value), amount: authored('0.2') }
      : { left: structuredClone(value), right: { temporal: { category: 'knownOffsetDateTime', value: '2024-03-01T09:00:00Z' } } }), context: context(lane) } };
  }
  if (lane === 'offset') {
    if (value?.temporal?.category !== 'knownOffsetDateTimeSet' || !['convert', 'compare'].includes(operation)) throw new TypeError('A known-offset continuation needs the complete frame and bundle.');
    const input = operation === 'convert'
      ? { value: structuredClone(value), policy: { destinationOffset: 'Z' } }
      : { left: structuredClone(value), right: { temporal: { category: 'knownOffsetDateTime', value: '2024-03-01T09:30Z' } } };
    return { operation, input: { ...input, context: context(lane) } };
  }
  if (lane === 'clock') {
    if (!value?.temporal || !['civilClock', 'civilClockSet'].includes(value.temporal.category) || !['shiftClock', 'step', 'materialize'].includes(operation)) throw new TypeError('A clock continuation needs a complete civil-clock bundle.');
    const input = { value: structuredClone(value), context: context(lane) };
    if (operation === 'shiftClock') input.amount = authored('0.2');
    else input.policy = operation === 'step' ? { clockForm: 'hour', count: '1' } : { clockForm: 'second' };
    return { operation, input };
  }
  if (lane === 'datetime') {
    if (!value?.temporal || !['civilDateTime', 'civilDateTimeSet'].includes(value.temporal.category) || !['shift', 'shiftClock', 'step', 'materialize'].includes(operation)) throw new TypeError('A date-time continuation needs a complete date-time bundle.');
    const input = { value: structuredClone(value), context: context(lane) };
    if (operation === 'shiftClock') input.amount = authored('0.2');
    else input.policy = operation === 'shift' ? { unit: 'month', count: '1' } : { dateGranularity: 'month', clockForm: 'minute', ...(operation === 'step' ? { count: '1' } : {}) };
    return { operation, input };
  }
  if (lane === 'temporal') {
    if (!value?.temporal || !['shift', 'step', 'materialize'].includes(operation)) throw new TypeError('A temporal continuation needs a complete date bundle.');
    return { operation, input: { value: structuredClone(value), context: context(lane), policy:
      operation === 'shift' ? { unit: 'month', count: '1' } : { granularity: 'month', ...(operation === 'step' ? { count: '1' } : {}) } } };
  }
  if (!Object.hasOwn(ARITHMETIC_LANES, lane) || !['multiply', 'quantize', 'materialize'].includes(operation)
      || (operation === 'quantize' && lane !== 'rational')) throw new TypeError('Unsupported continuation.');
  const bundle = structuredClone(value);
  if (operation === 'multiply') return binary(lane, 'multiply', bundle, authored('3'));
  return { operation, input: { value: bundle, context: context(lane), policy: operation === 'quantize' ? structuredClone(grid) : { family: 'decimal' } } };
}
export function arithmeticDisplay(number) {
  if (number.category === 'finiteNumber') return number.value;
  return number.coefficient + ' × 10^' + number.exponent + (number.category === 'exactRational' ? ' / ' + number.denominator : '');
}

export function temporalDisplay(value) {
  if (value.category === 'symbol') return '|' + value.value + '|';
  if (value.temporal.category === 'civilDate') return value.temporal.value;
  const ranges = value.temporal.ranges;
  return ranges.slice(0, 4).map(r => r.start === r.end ? r.start : r.start + ' … ' + r.end).join(' ∪ ')
    + (ranges.length > 4 ? ' … (' + ranges.length + ' ranges)' : '');
}
export function describeArithmeticInput(lane, requestText) {
  try {
    validateArithmeticInput({ lane, requestText });
    if (exceedsJsonDepth(requestText, 32)) return 'Review the request. The selected API validates it when run.';
    const request = parseStrictJson(requestText), input = request?.input, policy = input?.policy;
    const label = bundle => {
      const v = ['temporal', 'datetime', 'clock', 'anchor', 'offset', 'offsetArithmetic', 'offsetMaterialization'].includes(lane) ? bundle?.temporal ?? bundle?.number : bundle?.number;
      if (['civilDate', 'civilDateTime', 'civilClock', 'knownOffsetDateTime'].includes(v?.category) || v?.category === 'finiteNumber') return typeof v.value === 'string' ? v.value.slice(0, 60) : 'the operand';
      if (v?.category === 'knownOffsetDateTimeSet') return 'the exact bundle at ' + String(v.offset).slice(0, 6);
      if (['civilDateTimeSet', 'civilClockSet'].includes(v?.category)) return 'the exact point/interval bundle';
      if (v?.category === 'civilDateSet') return 'the exact date-range bundle';
      if (v?.category === 'exactNumber') return text(v.coefficient) + ' × 10^' + text(v.exponent);
      return 'the derived value';
    };
    if (!input || typeof request.operation !== 'string') return 'Review the request. The selected API validates it when run.';
    const op = request.operation, text = v => typeof v === 'string' ? v.slice(0, 60) : 'unspecified';
    if (lane === 'offsetMaterialization' && op === 'materialize') return 'Materialize ' + label(input.value) + ' as an exact ' + text(policy?.dateGranularity) + '/' + text(policy?.clockForm) + ' form in its current offset frame. Preserve complete coverage, origins and histories.';
    if (lane === 'offsetArithmetic') {
      if (op === 'shiftClock') return 'Shift ' + label(input.value) + ' by ' + label(input.amount) + ' coordinate seconds in its current offset frame. Preserve exact coverage and histories.';
      if (op === 'difference') return 'Subtract ' + label(input.right) + ' from ' + label(input.left) + '. Both must cover one coordinate; return exact coordinate seconds, not physical elapsed time.';
    }
    if (lane === 'offset' && op === 'convert') return 'Convert ' + label(input.value) + ' to ' + text(policy?.destinationOffset) + '. Preserve exact coverage, original offset and histories; coordinate conversion does not establish physical UTC alignment.';
    if (lane === 'anchor' && op === 'anchor') return 'Anchor ' + label(input.clock) + ' to ' + label(input.anchor) + '. Day 0 uses that date; preserve carry, exact boundaries and both histories.';
    if (lane === 'clock') {
      if (op === 'shiftClock') return 'Shift ' + label(input.value) + ' by ' + label(input.amount) + ' civil-coordinate seconds. Preserve relative days, exact fractions and history.';
      if (op === 'step') return 'Step ' + label(input.value) + ' by ' + text(policy?.count) + ' complete ' + text(policy?.clockForm) + ' forms, retaining relative days.';
      if (op === 'materialize') return 'Materialize ' + label(input.value) + ' as an exact day-zero ' + text(policy?.clockForm) + ' clock. Carry cannot be discarded.';
    }
    if (lane === 'datetime') {
      if (op === 'shiftClock') return 'Shift ' + label(input.value) + ' by ' + label(input.amount) + ' civil-coordinate seconds. Preserve exact fractions and history.';
      if (op === 'shift') return 'Shift ' + label(input.value) + ' by ' + text(policy?.count) + ' ' + text(policy?.unit) + ', preserving every clock subset.';
      if (op === 'step') return 'Step ' + label(input.value) + ' by ' + text(policy?.count) + ' complete ' + text(policy?.dateGranularity) + '/' + text(policy?.clockForm) + ' forms.';
      if (op === 'materialize') return 'Materialize ' + label(input.value) + ' as an exact ' + text(policy?.dateGranularity) + '/' + text(policy?.clockForm) + ' form.';
    }
    if (lane === 'temporal') {
      if (op === 'shift') return 'Shift ' + label(input.value) + ' by ' + text(policy?.count) + ' ' + text(policy?.unit) + '. Preserve exact coverage for chaining.';
      if (op === 'step') return 'Step ' + label(input.value) + ' by ' + text(policy?.count) + ' complete ' + text(policy?.granularity) + ' periods.';
      if (op === 'materialize') return 'Materialize ' + label(input.value) + ' as an exact ' + text(policy?.granularity) + ' date.';
    }
    if (['equal', 'compare', 'relate', 'add', 'subtract', 'multiply', 'divide'].includes(op)) return text(op) + ': ' + label(input.left) + ' and ' + label(input.right) + '. The selected API determines the result.';
    return text(op) + ': ' + label(input.value) + '. Review the explicit policy before running.';
  } catch { return 'Review the request. The selected API validates it when run.'; }
}

export function dateTimeDisplay(value) {
  if (value.category === 'symbol') return '|' + value.value + '|';
  if (value.temporal.category === 'civilDateTime') return value.temporal.value;
  const pieces = value.temporal.pieces;
  return pieces.slice(0, 3).map(p => p.kind === 'point' ? p.at
    : (p.includeStart ? '[' : '(') + p.start + ' … ' + (typeof p.end === 'string' ? p.end : 'end of domain') + (p.includeEnd ? ']' : ')')).join(' ∪ ')
    + (pieces.length > 3 ? ' … (' + pieces.length + ' pieces)' : '');
}
export function dateTimeFacts(result) {
  const rows = [['Current clamping', result.metadata.clamping]];
  const add = (prefix, history, origin) => rows.push([prefix + 'date origin', origin.dateGranularity], [prefix + 'clock origin', origin.clockForm],
    [prefix + 'clamping history', history.clamping], [prefix + 'approximation history', history.approximation]);
  if (result.value.category === 'symbol') for (const side of ['left', 'right']) {
    add(side === 'left' ? 'Left ' : 'Right ', result.metadata.operandHistory[side], result.metadata.operandOrigin[side]);
  } else add('', result.value.history, { dateGranularity: result.value.originDateGranularity, clockForm: result.value.originClockForm });
  return rows;
}


export function clockDisplay(value) {
  if (value.category === 'symbol') return '|' + value.value + '|';
  if (value.temporal.category === 'civilClock') return value.temporal.value;
  const coordinate = c => 'day ' + (c.day === '0' || c.day.startsWith('-') ? c.day : '+' + c.day) + ' · ' + c.time;
  const pieces = value.temporal.pieces;
  return pieces.slice(0, 3).map(p => p.kind === 'point' ? coordinate(p.at)
    : (p.includeStart ? '[' : '(') + coordinate(p.start) + ' … ' + coordinate(p.end) + (p.includeEnd ? ']' : ')')).join(' ∪ ')
    + (pieces.length > 3 ? ' … (' + pieces.length + ' pieces)' : '');
}
export function clockFacts(result) {
  if (result.value.category === 'symbol') return ['left', 'right'].flatMap(side => {
    const prefix = side === 'left' ? 'Left ' : 'Right ';
    return [[prefix + 'clock origin', result.metadata.operandOrigin[side]], [prefix + 'approximation history', result.metadata.operandHistory[side]]];
  });
  return [['Clock origin', result.value.originClockForm], ['Approximation history', result.value.history]];
}

// Cross-lane actions prepare requests only. Each receiving API still validates
// exact coverage and requires its own explicitly selected profile.
export function prepareAnchoring(value) {
  const category = value?.temporal?.category;
  const anchor = { temporal: { category: 'civilDate', value: '2024-02-28' } };
  const clock = { temporal: { category: 'civilClock', value: '09:30:00' } };
  if (['civilDate', 'civilDateSet'].includes(category)) return { operation: 'anchor', input: { anchor: structuredClone(value), clock, context: context('anchor') } };
  if (['civilClock', 'civilClockSet'].includes(category)) return { operation: 'anchor', input: { anchor, clock: structuredClone(value), context: context('anchor') } };
  throw new TypeError('Anchoring needs a complete date or clock bundle.');
}
export function continueAnchoredDateTime(value) {
  if (value?.temporal?.category !== 'civilDateTimeSet') throw new TypeError('Continue with a complete anchored date-time bundle.');
  return continueArithmetic(value, 'datetime', 'shiftClock');
}

export function knownOffsetDisplay(value) {
  if (value.category === 'symbol') return '|' + value.value + '|';
  return dateTimeDisplay(value) + ' @ ' + value.temporal.offset;
}
export function knownOffsetFacts(result) {
  const rows = dateTimeFacts(result);
  if (result.value.category === 'symbol') {
    for (const side of ['left', 'right']) rows.push([side === 'left' ? 'Left original offset' : 'Right original offset', result.metadata.operandOriginalOffset[side]]);
  } else rows.push(['Current offset', result.value.temporal.offset], ['Original offset', result.value.originalOffset]);
  return rows;
}

export function prepareOffsetShiftAmount(value) {
  if (!['exactNumber', 'finiteNumber'].includes(value?.number?.category)) throw new TypeError('Use a finite numerical bundle as a shift amount.');
  return { operation: 'shiftClock', input: { value: { temporal: { category: 'knownOffsetDateTime', value: '2024-03-01T09:00:00Z' } }, amount: structuredClone(value), context: context('offsetArithmetic') } };
}
export function offsetArithmeticFacts(result) {
  if (result.value.temporal) return knownOffsetFacts(result);
  const rows = [['Current clamping', result.metadata.clamping], ['Approximation history', result.value.history]];
  for (const side of ['left', 'right']) {
    const prefix = side === 'left' ? 'Left ' : 'Right ';
    rows.push([prefix + 'current offset', result.metadata.operandOffset[side]], [prefix + 'original offset', result.metadata.operandOriginalOffset[side]],
      [prefix + 'date origin', result.metadata.operandOrigin[side].dateGranularity], [prefix + 'clock origin', result.metadata.operandOrigin[side].clockForm],
      [prefix + 'clamping history', result.metadata.operandHistory[side].clamping], [prefix + 'approximation history', result.metadata.operandHistory[side].approximation]);
  }
  return rows;
}

export function prepareOffsetMaterialization(value, selection = { dateGranularity: 'day', clockForm: 'second' }) {
  if (value?.temporal?.category !== 'knownOffsetDateTimeSet') throw new TypeError('Materialize the complete known-offset set, with its frame and metadata.');
  return { operation: 'materialize', input: { value: structuredClone(value), context: context('offsetMaterialization'),
    policy: { dateGranularity: selection.dateGranularity, clockForm: selection.clockForm } } };
}
