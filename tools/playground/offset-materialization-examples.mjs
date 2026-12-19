const profile = 'aeonic.operations.temporal.known-offset-materialization.v1';
const authored = value => ({ temporal: { category: 'knownOffsetDateTime', value } });
const request = (value, dateGranularity, clockForm) => ({ operation: 'materialize', input: {
  value, context: { profile }, policy: { dateGranularity, clockForm },
} });
const example = (id, title, detail, value, date, clock) => ({ id, lane: 'offsetMaterialization', title, detail, request: request(value, date, clock) });
export const OFFSET_MATERIALIZATION_EXAMPLES = [
  example('offset-materialize-minute', 'A complete minute', 'Materialize this exact minute in its current +01:00 frame. Keep the returned bundle for chaining.', authored('2024-03-01T09:30+01:00'), 'day', 'minute'),
  example('offset-materialize-fraction', 'Exact fractional seconds', 'Trim trailing fractional zeroes without rounding. Preserve the +00:00 spelling.', authored('2024-03-01T09:30:00.125000+00:00'), 'day', 'second'),
  example('offset-materialize-year', 'A minute on every date', 'The year form covers this minute on every date of leap year 2024. Retain all 366 pieces.', authored('2024-T09:30Z'), 'year', 'minute'),
  example('offset-materialize-history', 'Keep origins and histories', 'Selecting a literal does not clear approximation or clamping history, or replace the original offset marker.', {
    temporal: { category: 'knownOffsetDateTimeSet', offset: '+02:00', pieces: [{ kind: 'point', at: '2024-03-01T10:30:00.5' }] },
    originDateGranularity: 'month', originClockForm: 'minute', originalOffset: '+01:00',
    history: { clamping: 'clamping-declared', approximation: 'approximation-declared' },
  }, 'day', 'second'),
  example('offset-materialize-no-widening', 'A day cannot become a month', 'Exact matching refuses to widen one day to every date of March.', authored('2024-03-01T09:30Z'), 'month', 'minute'),
  example('offset-materialize-no-narrowing', 'A minute is not a second point', 'Changing the clock selector cannot discard the rest of a minute.', authored('2024-03-01T09:30Z'), 'day', 'second'),
  example('offset-materialize-end-domain', 'The last complete hour', 'The final hour retains its excluded end-of-domain boundary.', authored('9999-12-31T23Z'), 'day', 'hour'),
  example('offset-materialize-unknown', 'Unknown offset stays unknown', 'Unknown -00:00 needs a different capability; this profile returns a diagnostic.', authored('2024-03-01T09:30-00:00'), 'day', 'minute'),
];
