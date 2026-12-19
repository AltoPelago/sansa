# Exact known-offset materialization — snapshot 0.1

SANSA exposes the complete `Aeonic.Operations.Temporal.KnownOffset.Materialization`
capability through `evaluateAeonicKnownOffsetMaterialization` and
`evaluateAeonicKnownOffsetMaterializationText`, exported from `@altopelago/sansa`.
Select `aeonic.operations.temporal.known-offset-materialization.v1` explicitly in
logical policy or context. Both output selectors are required in policy.

```js
import {
  evaluateAeonicKnownOffsetMaterialization,
  AEONIC_TEMPORAL_KNOWN_OFFSET_MATERIALIZATION_PROFILE as profile,
} from '@altopelago/sansa';

const result = evaluateAeonicKnownOffsetMaterialization({
  operation: 'materialize',
  input: {
    value: { temporal: { category: 'knownOffsetDateTime', value: '2024-03-01T09:30+01:00' } },
    context: { profile },
    policy: { dateGranularity: 'day', clockForm: 'minute' },
  },
});
// result.literal === '2024-03-01T09:30+01:00'
// result.value is the complete canonical knownOffsetDateTimeSet bundle.
```

`dateGranularity` is `year`, `month` or `day`; `clockForm` is `hour`, `minute` or
`second`. The entire exact set must match the selected form. A minute cannot
become a second point, and one March day cannot become all of March. Gaps and
endpoint inclusion remain significant. A mismatch returns `unrepresentable_result`
without a literal or value.

The current offset frame and its spelling are retained, including `Z` versus
`+00:00`. Convert separately with `evaluateAeonicKnownOffset` when needed.
Canonical literals trim trailing fractional zeroes and retain every admitted
nonzero digit exactly. No rounding or timezone/physical elapsed-time assertion is
implicit. Origins, original offset and both sticky history markers remain in the
returned bundle; choosing a form does not overwrite them. Saving only the literal
loses that metadata. Applications decide how to persist it.

Successful results contain `outcome`, `literal`, `value` and `metadata`, with
`exact-for-policy` evaluation and `not-applied` clamping. Reuse `result.value` with
materialization, offset conversion/relations or coordinate arithmetic under each
API's own profile. Errors fail closed. This standalone API does not alter Query,
Resolve, predicates or Rust operations.

## Ingress and limits

The text API accepts logical JSON verbatim, retaining duplicate keys for rejection
and original UTF-8 bytes for admission. It works in browser workers without Node
globals. Native structured ingress requires synchronous Node proxy inspection;
use the text API when that facility is unavailable. Native admission accepts local
plain/null-prototype records and ordinary arrays, including cross-realm arrays.
It rejects proxies, accessors, subclasses and unsupported host values before their
serialization hooks run. Native numeric spellings follow JavaScript serialization;
use text ingress when original JSON number tokens matter.

Trusted options contain only `resourceLimits` and/or the dense singleton
`capabilities: ['materialization']`. Invalid trusted settings throw `TypeError`.
Logical policy/context cannot change resource limits. TypeScript consumers should
use `exactOptionalPropertyTypes` to reject explicit `undefined` optional settings
that the runtime also rejects.

The ten defaults are 65,536 request bytes, depth 32, 1,024 temporal characters,
1,024 expanded input pieces, 1,024 intermediate candidates, 1,024 output pieces,
2,048 work units, 256 fractional digits, 1,024 literal characters and 262,144 result
bytes. For P input pieces and S candidate-form pieces, matching charges P+S work
and S candidates before eligibility. Exact representability precedes output-piece,
literal-character and complete-envelope byte checks. Limits never cause widening,
rounding or partial results.

The domain is dated known offsets in local years 0001–9999 with ordinary
86,400-second coordinate days. Missing/unknown offsets, second 60, `&` contexts
and explicit clock/timescale claims remain deferred after validation. The final
complete hour/minute can retain an excluded end-of-domain boundary.

## Verification and source

The engine and guard calibrator are adapted under MIT from the public
[Aeonic source at `7691495`](https://github.com/AltoPelago/aeonic/tree/76914952b8beb6b4ea266a630d0431b37f3a6b76).
Changes bind SANSA exports/JSON helpers and replace unconditional Node imports and
Buffer byte counting with guarded native inspection and portable bounded UTF-8
counting. No unpublished Aeonic npm dependency is required.

[Frozen qualification](../conformance/aeonic-known-offset-materialization-claims.json)
records source/artifact fingerprints and actual complete provider execution.
Raw CTS reports retain false semantic/provider/stable claim flags; the source-bound
qualification is separate. The default command selects frozen snapshot 0.1.
Mutable next remains explicit and advisory.

```sh
npm run cts:aeonic-known-offset-materialization -- --cts-root /path/to/aeonite-cts/cts --specs-root /path/to/aeonite-specs
npm run cts:aeonic-known-offset-materialization -- --capability-set materialization --cts-root /path/to/aeonite-cts/cts --specs-root /path/to/aeonite-specs
npm run cts:aeonic-known-offset-materialization:capacity
```

The driver supports `AEONITE_CTS_ROOT`, the profile-specific
`AEONITE_KNOWN_OFFSET_MATERIALIZATION_SPECS_ROOT`, fallback `AEONITE_SPECS_ROOT`,
explicit `--cts-root`, `--specs-root`, `--cts`, `--capability-set` and `--report`.
It uses `PYTHON` when supplied. Independent native capacity probes cover 22 controls
across ten dimensions. Eight default thresholds are reachable; complete forms
have at most 366 pieces, so intermediate/output defaults of 1,024 are structurally
nonbinding and selected 365/366 thresholds are checked separately. These checks
are not a combined heap, process, framing, browser or chain guarantee.
