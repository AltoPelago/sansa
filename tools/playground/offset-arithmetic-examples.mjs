const temporal = value => ({ temporal: { category: 'knownOffsetDateTime', value } });
const amount = value => ({ number: { category: 'finiteNumber', value } });
const context = { profile: 'aeonic.operations.temporal.known-offset-arithmetic.v1' };
const shift = (value, seconds) => ({ operation: 'shiftClock', input: { value: temporal(value), amount: amount(seconds), context } });
const difference = (left, right) => ({ operation: 'difference', input: { left: temporal(left), right: temporal(right), context } });
export const OFFSET_ARITHMETIC_EXAMPLES = [
  { id: 'offset-shift-midnight', lane: 'offsetArithmetic', title: 'Fractional midnight carry', detail: 'Add exact 0.2 coordinate seconds, preserving +01:00.', request: shift('2024-03-01T23:59:59.9+01:00', '0.2') },
  { id: 'offset-difference-fraction', lane: 'offsetArithmetic', title: 'A reusable exact difference', detail: 'Subtract across frames: exact 0.125 seconds can feed another shift or numerical arithmetic.', request: difference('2024-03-01T10:00:00.125+01:00', '2024-03-01T09:00:00Z') },
  { id: 'offset-difference-zero', lane: 'offsetArithmetic', title: 'Different frames, one coordinate', detail: 'Equivalent coordinates subtract to mathematical zero; original offset claims remain metadata.', request: difference('2024-03-01T10:00:00+01:00', '2024-03-01T09:00:00+00:00') },
  { id: 'offset-shift-month', lane: 'offsetArithmetic', title: 'Shift every compatible date', detail: 'Every March minute moves independently across midnight. No dates or gaps are widened.', request: shift('2024-03T23:59+01:00', '120') },
  { id: 'offset-shift-history', lane: 'offsetArithmetic', title: 'Preserve declared approximation', detail: 'The current shift is exact; a previously rounded amount retains its history.', request: { operation: 'shiftClock', input: { value: temporal('2024-03-01T09:00:00Z'), amount: { number: { category: 'exactNumber', coefficient: '33', exponent: '-2' }, history: 'approximation-declared' }, context } } },
  { id: 'offset-difference-period', lane: 'offsetArithmetic', title: 'A minute is not a singleton', detail: 'Scalar differences require exactly one coordinate on each side; no representative instant is invented.', request: difference('2024-03-01T09:00Z', '2024-03-01T09:00:00Z') },
  { id: 'offset-shift-unknown', lane: 'offsetArithmetic', title: 'Unknown offset stays deferred', detail: 'Unknown -00:00 never becomes a known frame automatically.', request: shift('2024-03-01T09:00:00-00:00', '1') },
  { id: 'offset-shift-boundary', lane: 'offsetArithmetic', title: 'Reject an out-of-domain result', detail: 'A failing shift produces no value or partial set.', request: shift('9999-12-31T23:59:59Z', '1') },
];
