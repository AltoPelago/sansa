import { evaluateAeonicKnownOffsetArithmetic as evaluate, evaluateAeonicKnownOffsetArithmeticText as text,
  AEONIC_TEMPORAL_KNOWN_OFFSET_ARITHMETIC_PROFILE as profile, evaluateAeonicKnownOffset, evaluateAeonicArithmetic,
  type AeonicKnownOffsetShiftAmount, type AeonicKnownOffsetArithmeticOptions } from '@altopelago/sansa';
const value = { temporal: { category: 'knownOffsetDateTime' as const, value: '2024-03-01T10:00:00.125+01:00' } };
const right = { temporal: { category: 'knownOffsetDateTime' as const, value: '2024-03-01T09:00:00Z' } };
const options: AeonicKnownOffsetArithmeticOptions = { capabilities: ['arithmetic'], resourceLimits: { maxWork: 16 } };
const difference = evaluate({ operation: 'difference', input: { left: value, right, context: { profile } } }, options);
if (difference.outcome === 'value') {
  const exact: 'exactNumber' = difference.value.number.category; void exact;
  const frame: string = difference.metadata.operandOffset.left; void frame;
  const shifted = evaluate({ operation: 'shiftClock', input: { value: right, amount: difference.value, policy: { profile } } });
  evaluateAeonicArithmetic({ operation: 'multiply', input: { left: difference.value, right: { number: { category: 'finiteNumber', value: '8' } } } });
  if (shifted.outcome === 'value') {
    const category: 'knownOffsetDateTimeSet' = shifted.value.temporal.category; void category;
    evaluateAeonicKnownOffset({ operation: 'convert', input: { value: shifted.value, policy: { profile: 'aeonic.operations.temporal.known-offset.v1', destinationOffset: 'Z' } } });
  }
}
const amount: AeonicKnownOffsetShiftAmount = { number: { category: 'exactNumber', coefficient: '1', exponent: '-1' }, history: 'none-declared' };
evaluate({ operation: 'shiftClock', input: { value, amount, context: { profile } } });
text('{}', { capabilities: ['arithmetic'] as const });
// @ts-expect-error Complete singleton capability only.
text('{}', { capabilities: [] });
// @ts-expect-error No duplicate capabilities.
evaluate({ operation: 'difference', input: { left: value, right } }, { capabilities: ['arithmetic', 'arithmetic'] });
// @ts-expect-error Conversion remains a separate API.
evaluate({ operation: 'convert', input: { value } });
// @ts-expect-error Shift amount is mandatory.
evaluate({ operation: 'shiftClock', input: { value, context: { profile } } });
// @ts-expect-error Non-terminating rational shift amounts require explicit quantization.
const rational: AeonicKnownOffsetShiftAmount = { number: { category: 'exactRational', coefficient: '1', exponent: '0', denominator: '3' }, history: 'none-declared' }; void rational;
// @ts-expect-error Exact derived amounts require a history marker.
const noHistory: AeonicKnownOffsetShiftAmount = { number: { category: 'exactNumber', coefficient: '1', exponent: '0' } }; void noHistory;
