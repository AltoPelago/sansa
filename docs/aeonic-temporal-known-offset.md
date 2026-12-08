# Known-offset coordinates

`evaluateAeonicKnownOffset` and `evaluateAeonicKnownOffsetText` implement immutable
known-offset snapshot 0.1 as standalone APIs. Explicitly select
`aeonic.operations.temporal.known-offset.v1` through policy or reusable context.
Conversion and Relations are independently selectable complete capabilities.

```js
import { evaluateAeonicKnownOffset } from '@altopelago/sansa';
const first = evaluateAeonicKnownOffset({
  operation: 'convert',
  input: {
    value: { temporal: { category: 'knownOffsetDateTime', value: '2024-03-01T10:30+01:00' } },
    context: { profile: 'aeonic.operations.temporal.known-offset.v1' },
    policy: { destinationOffset: 'Z' },
  },
});
if (first.outcome === 'value') {
  // Exact [09:30:00, 09:31:00) at Z; originalOffset remains +01:00.
  const second = evaluateAeonicKnownOffset({ operation: 'convert', input: {
    value: first.value,
    policy: { profile: 'aeonic.operations.temporal.known-offset.v1', destinationOffset: '+02:00' },
  } });
}
```

Every conversion requires an explicit known destination: `Z` or a whole-minute
numeric offset in -23:59 through +23:59, excluding unknown `-00:00`. `Z` and
`+00:00` remain distinct representations. Derived sets carry one current frame,
canonical nonempty exact points/intervals, independent date/clock origins,
sticky clamping/approximation histories and an original-offset marker. Retain
that complete bundle for chaining. Hour/minute and reduced year/month authored
forms preserve all compatible coordinates and gaps. Conversion never widens to
a containing period or clears declared history.

`equal`, `compare` and `relate` compare complete covered sets after accounting
for offsets. Results are symbols: equality uses equal/notEqual; chronology uses
before/after/equal/indeterminate; set relation uses equal/contains/containedBy/
overlaps/disjoint. Endpoint inclusion matters. Relations may use wider internal
coordinates even where conversion cannot store the destination local date.
Represented dates remain in years 0001–9999; a frame-local end-of-domain marker
is legal only as an excluded interval end.

This profile uses ordinary 86,400-second coordinate days. It does not establish
physical UTC alignment, elapsed time or timezone correctness. Missing/unknown
offsets, date-less clocks, second 60, `&` contexts and explicit clock/timescale
claims are deferred with `unsupported_domain`. These remain preserved AEON
forms. Query temporal predicates and Rust are unchanged.

The text API is portable, including browser workers. Native graph admission
requires Node's synchronous `process.getBuiltinModule('node:util').types`
inspection facility; if absent it throws TypeError and callers can use the text
API. Existing SANSA APIs retain their runtime support. This keeps package/module
loading synchronous and browser-compatible while retaining proxy rejection on
the native path. Plain native data requires ordinary own data properties; proxies,
getters, holes, subclasses and unsupported values reject without coercion.
Ordinary foreign-realm arrays are accepted. Raw numeric wrappers preserve token
spelling; native JavaScript numbers use JSON.stringify spelling for byte counts.
Logical text retains its original bytes, duplicate keys and numerical tokens.

Trusted options accept `resourceLimits` and nonempty distinct `capabilities`
from conversion/relations. Invalid settings throw TypeError; logical failures
return diagnostic envelopes with no value. The nine default guards match the
frozen binding. Expanded input pieces are counted across both operands; work is
piece count, conversion candidates count input pieces, and output limits apply
after result-domain checks. Bounds and exact fractions never trigger rounding.
Logical limits do not cover engine-internal key enumeration storage, outer STDIO
framing, arbitrary process/heap/disk allocation or whole-chain application budgets.
TypeScript consumers can use `exactOptionalPropertyTypes` to reject explicitly
undefined optional settings as well as omissions with invalid values.

The local Value operations playground has a **Known offsets** lane with eight
examples, live descriptions, bounded exact-set previews, current/original frames
and both history markers. **Convert to Z** and **Compare returned bundle** prepare
compact requests containing the full returned bundle; review then run explicitly.
The worker calls the source text API without Node globals.

`npm run cts:aeonic-known-offset` selects frozen snapshot 0.1. Use
`--capability-set conversion` or `relations` for independently claimed surfaces;
`--cts` explicitly selects another manifest, including mutable next. Driver
options are `--cts-root` (the CTS cts directory), `--specs-root`, `--report` and
`--capability-set`. Environment fallbacks follow existing SANSA conventions:
AEONITE_CTS_ROOT, AEONITE_KNOWN_OFFSET_SPECS_ROOT / AEONITE_SPECS_ROOT, and PYTHON.
`npm run cts:aeonic-known-offset:capacity` separately checks 19 default thresholds.

[Qualification and evidence](../conformance/aeonic-known-offset-claims.json)
separate genuine source-bound execution from raw protocol reports. Mutable,
capacity, replay or artifact-only results cannot establish stable conformance.
Source provenance is MIT-licensed Aeonic commit
`85438ee49c9854fed701cae3f3d5b7a97c4342b3`; local names/imports, bounded UTF-8
counting and runtime-gated native inspection are the adaptations. This is an
unreleased source integration; independent QA and publication remain separate.
