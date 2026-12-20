# Named-zone civil-day shifts

The Node ESM subpath `@altopelago/sansa/temporal-wtc-civil-day` implements
the independent [civil-day snapshot 0.1](https://github.com/aeonite-org/aeonite-specs/blob/b18246ef915f5e7a58efe7aeac5b29dd5f4a4112/resources/aeonic-operations/v1/snapshots/0.1/aeonic-temporal-wtc-civil-day-v1.aeon).
It shifts the Gregorian date in a WTC claim. It does not measure elapsed
time, check zone registration, resolve offsets or issue assessment handles.

```js
import {
  BINDING, PROFILE, shiftCivilDay, createCivilDayContext
} from '@altopelago/sansa/temporal-wtc-civil-day';

const request = {
  binding: BINDING,
  operation: 'shiftCivilDay',
  input: { claim: { datatype: 'wtc', text: '2024-03-30T02:30:00.2500+01:00&Test/Shift' } },
  policy: { profile: PROFILE, count: '1' },
};
const result = shiftCivilDay(request);
if (result.outcome === 'derived') {
  console.log(result.derivedClaim.text); // 2024-03-31T02:30:00.2500&Test/Shift
  const context = createCivilDayContext({ profile: PROFILE });
  const back = context.shiftCivilDay({
    ...request, input: { claim: result.derivedClaim }, policy: { count: '-1' },
  });
  // The return trip restores the date. The omitted +01:00 stays absent.
} else {
  console.log(result.reason, result.stage, result.location);
}
```

Select the profile in policy or the reusable context. Every request needs
canonical integer text for the day count. Zero preserves the entire eligible
claim. Nonzero counts preserve an absent offset or explicit `-00:00` and
omit a known numeric offset. A complete day in years 0001–9999, a clock
through ordinary seconds with at most nine fractional digits and an eligible
named zone are required. Project a Z anchor separately before shifting.
Diagnostics never contain a derived claim.

Use `shiftCivilDayText` for JSON strings or UTF-8 Uint8Array data, including
duplicate-key checks. Native input is ordinary plain data. Use bounded text
for external inputs. The native binding checks visible record width before asking JavaScript
for all keys in received order. For over-budget visible widths, only
enumerable members can be traversed incrementally. If the visible keys
alone outnumber the remaining nodes, an earlier non-enumerable getter
can be missed before a later guard returns `resource_limit`. This differs
from `invalid_request` in complete key order. Neither path invokes the
getter or produces a value. Use bounded JSON text to avoid this native
diagnostic limitation. JavaScript exposes
hidden keys only in bulk, so hidden or symbol-heavy inputs can still
require host allocations. Use plain records and dense arrays. For disguised host objects,
some internal slots can only be identified by cloning. An exhausted guard
inside an unfinished object can therefore produce `resource_limit` before
its unsupported native type is detected. Cloning an unchecked object
could execute getters and is deliberately avoided. Trusted context settings include
`resourceLimits` and `capabilities` (empty for unavailable or one `CAPABILITY`).
The exported `LIMITS` apply per call. A second argument overrides individual
limits for one call. Limits are integers from 0 to 2147483647 except for container depth,
which defaults to 32 and supports 0 through 128 to bound native snapshot
stack usage. This capacity applies to both text and structured calls. Invalid settings
throw TypeError. Portable budgets do not guarantee host memory or execution time.

## Playground

Choose **WTC shifts and resolution** and **Shift into a gap**. Run, then use
**Shift again** or **Assess derived claim** and run the new request. The latter
passes the exact claim to [Sun-dial](aeonic-temporal-wtc.md) as fresh input.
Test/Shift is synthetic. A shift-only program needs no authority data. Mixed
programs replay earlier assessments with the verified demonstration authority.

## Verification

Set `AEONITE_CTS_ROOT` to the `cts` directory of
[CTS](https://github.com/aeonite-org/aeonite-cts/tree/782b6cd9fddc3d976ce29d02776d0be5e5d64410)
and `AEONITE_SPECS_ROOT` to the Specs checkout linked above. Install the
CTS runner requirements from `runners/requirements-aeonic-operations.txt`.
The CTS adapter needs Node 20.6 or later for the module observer.
Run from the SANSA checkout. The public API supports Node 20+.

```sh
npm run cts:aeonic-wtc-civil-day
npm run cts:aeonic-wtc-civil-day:next
npm run cts:aeonic-wtc-civil-day -- --integration --aeonic-root ../aeonic
```

The first command uses frozen 0.1, the second working 0.2. The optional
third command uses zic, the pinned 2025b archive and the Python resolver
from [Aeonic](https://github.com/AltoPelago/aeonic/tree/cbf1c2e6d1ea7f7bd4d1a7cfaa581b032cd6a7f8).
Only run trusted checkouts. The [claim](../conformance/aeonic-wtc-civil-day-claims.json)
binds reviewed sources and genuine frozen shift executions. Handoffs and
working runs are separate. Protocol replay alone cannot qualify a provider.

The implementation, tests and adapters adapt MIT-licensed Aeonic code
(see [license](../src/wtc/LICENSE)). The civil-day schema and defaults
under `src/wtc` are exact copies of the linked Specs snapshot, CC BY 4.0.
