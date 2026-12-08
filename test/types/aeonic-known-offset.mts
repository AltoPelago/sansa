import { evaluateAeonicKnownOffset, evaluateAeonicKnownOffsetText, AEONIC_TEMPORAL_KNOWN_OFFSET_PROFILE as profile,
  type AeonicKnownOffsetConvertRequest, type AeonicKnownOffsetOperand, type AeonicKnownOffsetOptions } from '@altopelago/sansa';
const value: AeonicKnownOffsetOperand = { temporal: { category: 'knownOffsetDateTime', value: '2024-03-01T10:30+01:00' } };
const request: AeonicKnownOffsetConvertRequest = { operation: 'convert', input: { value, context: { profile }, policy: { destinationOffset: 'Z' } } };
const options: AeonicKnownOffsetOptions = { capabilities: ['conversion', 'relations'], resourceLimits: { maxInputPieces: 2 } };
const first = evaluateAeonicKnownOffset(request, options);
if (first.outcome === 'value') {
  const second = evaluateAeonicKnownOffset({ operation: 'convert', input: { value: first.value, policy: { profile, destinationOffset: '+02:00' } } });
  if (second.outcome === 'value') {
    const marker: string = second.value.originalOffset; void marker;
    const relation = evaluateAeonicKnownOffset({ operation: 'compare', input: { left: first.value, right: second.value, context: { profile } } });
    if (relation.outcome === 'value') { const symbol: 'symbol' = relation.value.category; void symbol; }
  }
}
evaluateAeonicKnownOffsetText('{}', { capabilities: ['relations'] as const });
// @ts-expect-error Destination offset is mandatory.
evaluateAeonicKnownOffset({ operation: 'convert', input: { value, policy: { profile } } });
// @ts-expect-error No empty capability selection.
evaluateAeonicKnownOffset(request, { capabilities: [] });
// @ts-expect-error No duplicate capability selection.
evaluateAeonicKnownOffsetText('{}', { capabilities: ['relations', 'relations'] });
// @ts-expect-error Civil date-time bundles do not carry a known-offset frame.
evaluateAeonicKnownOffset({ operation: 'convert', input: { value: { temporal: { category: 'civilDateTime', value: '2024-03-01T09:30' } }, policy: { profile, destinationOffset: 'Z' } } });
