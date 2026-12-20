import {
  BINDING,
  CAPABILITY,
  PROFILE,
  createCivilDayContext,
  shiftCivilDay,
  shiftCivilDayText,
  type CivilDayRequest,
} from '@altopelago/sansa/temporal-wtc-civil-day';
const ctx = createCivilDayContext({ profile: PROFILE, capabilities: [CAPABILITY] });
const input = { claim: { datatype: 'wtc', text: '2024-02-28T12:00:00&Etc/UTC' } } as const;
const request: CivilDayRequest = {
  binding: BINDING,
  operation: 'shiftCivilDay',
  input,
  policy: { count: '1' },
};
const result = ctx.shiftCivilDay(request);
if (result.outcome === 'derived') {
  shiftCivilDay({
    ...request,
    input: { claim: result.derivedClaim },
    policy: { profile: PROFILE, count: '-1' },
  });
} else {
  // @ts-expect-error Diagnostics do not produce a claim for chaining
  result.derivedClaim;
}
shiftCivilDayText(new TextEncoder().encode(JSON.stringify(request)), { calendarWork: 1 });
createCivilDayContext({ capabilities: [] });
// @ts-expect-error Repeated capability
createCivilDayContext({ capabilities: [CAPABILITY, CAPABILITY] });
// @ts-expect-error Counts are required text
ctx.shiftCivilDay({ ...request, policy: { count: 1 } });
// @ts-expect-error Clock resolution policies do not belong to shift requests
ctx.shiftCivilDay({ ...request, policy: { count: '1', disambiguation: 'earlier' } });
