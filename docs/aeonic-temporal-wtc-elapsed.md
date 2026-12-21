# Named-zone elapsed arithmetic

Use the explicit `aeon.wtc.elapsed.v1` profile for continuous SI seconds.
The ElapsedArithmetic capability requires shift and left-minus-right
difference. SANSA targets the unpublished [0.1 contract](https://github.com/aeonite-org/aeonite-specs/blob/f3070620496194fe5630502acf6b6752984d59b5/resources/aeonic-operations/v1/snapshots/0.1/aeonic-temporal-wtc-elapsed-v1.aeon)
and [frozen CTS](https://github.com/aeonite-org/aeonite-cts/blob/4c102f2b4124347415dff0149f8ecfa7ae91f23f/cts/aeonic-temporal-wtc-elapsed/v1/aeonic-temporal-wtc-elapsed-cts.v1.snapshot-0.1.json).

With a built AEON checkout (see [setup](../README.md)), run `npm run playground`, open WTC and select **A 23-hour calendar day**.
Subtracting the two noons gives 828 × 10² SI seconds. Try **Into an inserted
second** and choose its result as the next first operand. The demo uses a
fictional 2024 mapping with a positive adjustment on July 1 and a negative
adjustment on December 1. Production callers supply their own verified data.

## JavaScript

Run from the repository root with Node 20+ in module mode.

```js
import { readFileSync } from 'node:fs';
import { createWtcTransitionAuthority } from '@altopelago/sansa/temporal-wtc';
import { createElapsedContext, PROFILE } from '@altopelago/sansa/temporal-wtc-elapsed';
const authority = createWtcTransitionAuthority({
  artifact: readFileSync('src/wtc/demo-authority.json'),
  expectedDigest: 'b59138db9ab45dab1e0d666fec85085c9a2a5b5242b363ecf9771f16d85ec017'
});
const ctx = createElapsedContext({
  authority, profile: PROFILE, mapping: readFileSync('src/wtc/demo-elapsed.json'),
  pin: {authority:'demo:synthetic', release:'1', sha256:'51531c0dffb541c6980109a418fc0203c52daf38d010464e0eca5d3d6ce6bf6d'}
});
const start = {datatype:'wtc', text:'2024-06-30T23:59:59Z&Etc/UTC'};
const shift = ctx.shiftElapsed(start, {number:{category:'finiteNumber',value:'1'}});
if (shift.handle) {
  console.log(shift.result.value.current);
  console.log(ctx.differenceElapsed(shift.result.value, start, {}, {handles:{left:shift.handle}}).result);
}
```

## Choosing an operation

Use [shiftCivilDay](aeonic-temporal-wtc-civil-day.md) to keep the wall clock on a new date.
Use `shiftElapsed` to move along TAI and project back into the same named zone.
A shift by 86,400 seconds may change the local hour. Use `differenceElapsed(left, right)`
for left minus right. Its exact number bundle can feed another shift directly.
A positive leap uses the preceding ordinary second with `leap: "inserted"`.
Keep that marker, the separate fractional digits, and the offset in seconds.
The result is a derived instant. Producing an AEON literal is outside this capability.

## Inputs and trust

- Supply complete named-zone WTC readings through seconds (at most nine fractional
  digits), verified Sun-dial assessments or authorized gap materializations, or
  elapsed instants. Each operand must establish a single instant. Use explicit
  disambiguation where needed. A deleted UTC second cannot be selected.
- Supply a finite Number or normalized exact decimal in seconds. Quantize recurring
  rationals explicitly first. Approximation history stays separate from exact evaluation.
- Select `PROFILE` on the context or in the operation policy. The context installs
  a complete UTC mapping from raw JSON with a trusted pin or a synchronous
  `verifyMapping` callback that verifies the canonical envelope and returns
  `{verified:true}`. Coverage starts no earlier than 1972 and must include both
  endpoints and the full interval. The fixed epoch is 1970 TAI. Use trusted
  whole-second transition resolvers with coverage at the required endpoints.
  There is no host timezone or network fallback.
- Reuse a [Sun-dial trust store](aeonic-temporal-wtc.md) across contexts and supply
  matching native handles under `handles.source`, `handles.left` or `handles.right`.
  For portable records bind an independent trusted verifier to the record and
  evidence (`verify` returns a closed Boolean verification record). Reassessment
  requires explicit permission and established trust. It preserves TAI. To change
  occurrence, resolve the original claim afresh.
- The synchronous context accepts structured requests via `evaluate` and UTF-8
  JSON via `evaluateText`. Prefer text for external inputs. The [civil-day native
  admission limitations](aeonic-temporal-wtc-civil-day.md) also apply here. Hidden
  keys require bulk enumeration. Exhausted limits may precede a hidden getter or
  disguised host-object diagnostic. No value is returned on failure.
- [Configuration and operation limits](../src/wtc/wtc-elapsed-resource-defaults.json)
  are separate. Configure trusted capacity and per-call resource limits before
  execution. Cancellation and deadlines are cooperative. Only successful shifts
  issue an opaque handle. The playground replays up to eight steps within the worker,
  keeping handles out of the editor and history. Use the first operand selector
  for an earlier instant or assessment, or the duration selector for a difference.

## Verification

Adapted from [Aeonic](https://github.com/AltoPelago/aeonic/tree/d32fa5f42280a1f6c7ee32b8fe0c317870fbfeef)
under the [included license](../src/wtc/LICENSE). The schema files and defaults
come from the linked Specs snapshot. Regenerate the browser module with
`node scripts/wtc-elapsed-schemas.mjs --write`.

Use the revisions and Python dependencies in the [workflow](../.github/workflows/aeonic-wtc-elapsed.yml).
Set `AEONITE_CTS_ROOT` to the CTS checkout’s `cts` directory and `AEONITE_SPECS_ROOT`
to the Specs checkout. Run `npm run cts:aeonic-wtc-elapsed` for frozen 0.1
and `npm run cts:aeonic-wtc-elapsed:next` for working coverage.
The [experimental declaration](../conformance/aeonic-wtc-elapsed-claims.json)
records protocol evidence. These runs alone cannot certify a provider.
