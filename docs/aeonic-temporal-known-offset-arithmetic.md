# Known-offset coordinate arithmetic

`evaluateAeonicKnownOffsetArithmetic` and `evaluateAeonicKnownOffsetArithmeticText`
implement frozen snapshot 0.1. Select
`aeonic.operations.temporal.known-offset-arithmetic.v1` explicitly through policy
or context. The complete `arithmetic` capability provides `shiftClock` and
`difference`; conversion and symbolic relations retain their separate API/profile.

```js
import { evaluateAeonicKnownOffsetArithmetic, evaluateAeonicArithmetic } from '@altopelago/sansa';
const context = { profile: 'aeonic.operations.temporal.known-offset-arithmetic.v1' };
const right = { temporal: { category: 'knownOffsetDateTime', value: '2024-03-01T09:00:00Z' } };
const result = evaluateAeonicKnownOffsetArithmetic({ operation: 'difference', input: {
  left: { temporal: { category: 'knownOffsetDateTime', value: '2024-03-01T10:00:00.125+01:00' } },
  right, context,
} });
if (result.outcome === 'value') {
  // Exact coefficient "125", exponent "-3": 0.125 coordinate seconds.
  const shifted = evaluateAeonicKnownOffsetArithmetic({ operation: 'shiftClock', input: {
    value: right, amount: result.value, context,
  } });
  const number = evaluateAeonicArithmetic({ operation: 'materialize', input: {
    value: result.value, policy: { family: 'decimal' },
  } });
}
```

Shifts accept finite AEON Number bundles or normalized exact decimal bundles,
including their declared approximation history. They preserve the current offset
frame, its spelling, every possible coordinate and endpoint inclusion, original
offset, origins and clamping history. Amount approximation history is sticky;
the current operation remains exact. Zero and reversing shifts never clear it.
Non-terminating rational amounts require explicit quantization first.

Differences calculate **left minus right** after accounting for offsets. Each
operand must cover exactly one coordinate: a minute/hour, reduced date or other
multi-coordinate set produces `incompatible_operand`. No representative instant
is invented. A successful difference returns a normalized exact Number/history
bundle for further numerical calculation or shifting. Both operands' temporal
histories, origins, current and original offsets remain separate metadata; they
are not fields of the reusable Number. Mathematical zero is unsigned.

This is ordinary 86,400-second coordinate-day arithmetic. It does not establish
physical elapsed time, UTC alignment or timezone authority. Unknown/missing
offsets, date-less clocks, second 60, `&` contexts and explicit clock/timescale
claims remain deferred. Shifts reject the whole result outside local years
0001–9999; the excluded end-of-domain interval marker is retained where valid.
There is no clipping, automatic rounding, conversion, null value or partial result.
Query temporal predicates, prior arithmetic/temporal profiles and Rust are unchanged.

Text ingress is portable, including browser workers without `process` or `Buffer`.
Native graph ingress requires synchronous Node proxy inspection through
`process.getBuiltinModule('node:util').types`; otherwise it throws `TypeError`
and callers can use the text API. This follows SANSA's existing known-offset API.
Ordinary own-data JSON graphs are admitted; getters, proxies, holes, subclasses
and unsupported values reject without coercion. Foreign-realm ordinary arrays
are accepted. Raw logical numeric wrappers preserve their token spelling;
ordinary native JavaScript numbers use JSON.stringify spelling for byte counts.

Trusted options accept `resourceLimits` and exactly `capabilities: ['arithmetic']`.
Malformed settings throw `TypeError`; logical operation failures return diagnostics
with no value. The 13 default guards match the frozen binding. Temporal pieces
count across the request; numerical characters, coefficient/exponent limits and
portable workspace formulas guard exact computation separately. Work/candidate
budgets precede singleton eligibility and result-domain checks; output limits
follow. Limits apply per operation and cannot trigger automatic approximation.
They do not bound arbitrary caller objects, engine-internal enumeration storage,
outer framing, process/heap/disk allocation or whole-chain application budgets.
Use TypeScript `exactOptionalPropertyTypes` for strict optional-setting checks.

The Value operations playground's **Offset arithmetic** lane includes fractional
midnight shifts, cross-frame differences, reduced-date sets, history and diagnostic
examples. **Use as shift amount** and **Use Number in arithmetic** preserve the
entire numerical bundle; **Convert result to Z** explicitly opens Known offsets.
Descriptions follow edits. Continuation requests stay compact and preserve every
piece; review and run the prepared request explicitly. A display label never widens
coverage or qualifies every UI request as a conformance execution.

`npm run cts:aeonic-known-offset-arithmetic` selects frozen 0.1. The driver supports
`--cts-root` (CTS's `cts` directory), `--specs-root`, `--cts` (explicit manifest),
`--capability-set all|arithmetic` and `--report`. Environment fallbacks are
`AEONITE_CTS_ROOT`, `AEONITE_KNOWN_OFFSET_ARITHMETIC_SPECS_ROOT` /
`AEONITE_SPECS_ROOT`, and `PYTHON`. An explicit mutable-next manifest remains
advisory. The `:capacity` command independently tests 29 default thresholds across
all 13 dimensions. Required CI pins the merged owning snapshots on Node 20/22/24.

[Source-bound qualification](../conformance/aeonic-known-offset-arithmetic-claims.json)
is separate from raw protocol reports, whose semantic/provider/stable flags remain
false, and from capacity or mutable evidence. MIT provenance: Aeonic commit
`6bb309a7cac3472b4c49820a033f65c6d11af7ca`, adapted only for local names/imports,
bounded UTF-8 accounting and runtime-gated native inspection. Source integration
only: package release, independent integration QA and publication remain separate.
