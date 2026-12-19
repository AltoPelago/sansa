import { evaluateAeonicKnownOffsetMaterialization as evaluate, evaluateAeonicKnownOffsetMaterializationText as text,
  AEONIC_TEMPORAL_KNOWN_OFFSET_MATERIALIZATION_PROFILE as profile, evaluateAeonicKnownOffset,
  evaluateAeonicKnownOffsetArithmetic, type AeonicKnownOffsetMaterializationOptions } from '@altopelago/sansa';
const value = { temporal: { category: 'knownOffsetDateTime' as const, value: '2024-03-01T09:30:00.125+01:00' } };
const options: AeonicKnownOffsetMaterializationOptions = { capabilities: ['materialization'], resourceLimits: { maxOutputCharacters: 128 } };
const result = evaluate({ operation: 'materialize', input: { value, context: { profile }, policy: { dateGranularity: 'day', clockForm: 'second' } } }, options);
if (result.outcome === 'value') {
  const literal: string = result.literal; void literal;
  const category: 'knownOffsetDateTimeSet' = result.value.temporal.category; void category;
  const clock: 'year' | 'month' | 'day' = result.metadata.effectivePolicy.dateGranularity; void clock;
  evaluateAeonicKnownOffset({ operation: 'convert', input: { value: result.value, policy: { profile: 'aeonic.operations.temporal.known-offset.v1', destinationOffset: 'Z' } } });
  evaluateAeonicKnownOffsetArithmetic({ operation: 'shiftClock', input: { value: result.value,
    amount: { number: { category: 'finiteNumber', value: '0.2' } }, context: { profile: 'aeonic.operations.temporal.known-offset-arithmetic.v1' } } });
  // @ts-expect-error Materialized results are readonly.
  result.value.temporal.offset = 'Z';
} else {
  // @ts-expect-error Diagnostics do not carry literals.
  const impossible: string = result.literal; void impossible;
}
text('{}', { capabilities: ['materialization'] as const });
// @ts-expect-error Complete singleton capability only.
text('{}', { capabilities: [] });
// @ts-expect-error No duplicates.
text('{}', { capabilities: ['materialization', 'materialization'] });
// @ts-expect-error Both selectors required.
evaluate({ operation: 'materialize', input: { value, policy: { profile, dateGranularity: 'day' } } });
// @ts-expect-error A policy containing both selectors is required.
evaluate({ operation: 'materialize', input: { value, context: { profile } } });
// @ts-expect-error Offset conversion is selected separately.
evaluate({ operation: 'convert', input: { value, policy: { profile, dateGranularity: 'day', clockForm: 'second' } } });
// @ts-expect-error Typed value families remain distinct.
evaluate({ operation: 'materialize', input: { value: { number: { category: 'finiteNumber', value: '1' } }, policy: { profile, dateGranularity: 'day', clockForm: 'second' } } });
// @ts-expect-error exactOptionalPropertyTypes rejects explicit undefined trusted configuration.
const invalid: AeonicKnownOffsetMaterializationOptions = { capabilities: undefined }; void invalid;
