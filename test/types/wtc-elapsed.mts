import { createElapsedContext, PROFILE, type ElapsedOptions } from '@altopelago/sansa/temporal-wtc-elapsed';
import { createWtcTrustStore, type WtcAuthority } from '@altopelago/sansa/temporal-wtc';
declare const authority: WtcAuthority;
const options = {
  authority,
  profile: PROFILE,
  mapping: new Uint8Array(),
  pin: { authority: 'a', release: '1', sha256: 'pin' },
  trustStore: createWtcTrustStore(),
} satisfies ElapsedOptions;
const ctx = createElapsedContext(options);
const a = { datatype: 'wtc', text: '2024-01-01T00:00:00Z&Etc/UTC' } as const;
const diff = ctx.differenceElapsed(
  a,
  a,
  {},
  {
    deadline: 2,
    now: (phase: string) => (phase === 'beforePublish' ? 2 : 1),
  },
);
if (diff.result.outcome === 'value') {
  const shifted = ctx.shiftElapsed(a, diff.result.value);
  if (shifted.handle) {
    const tai: string = shifted.result.value.current.tai.coefficient;
    ctx.differenceElapsed(shifted.result.value, a, {}, { handles: { left: shifted.handle } });
  }
}
// @ts-expect-error Verification must have exactly one source of trust.
createElapsedContext({ ...options, verifyMapping: () => ({ verified: true }) });
// @ts-expect-error No floating-point durations.
ctx.shiftElapsed(a, 1);
// @ts-expect-error Only shift accepts a source policy.
ctx.differenceElapsed(a, a, { source: {} });
// @ts-expect-error No host-provided objects as handles.
ctx.differenceElapsed(a, a, {}, { handles: { right: {} } });
