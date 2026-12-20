# SANSA.Semantic-Values

The experimental `@altopelago/sansa/semantic-values` module adds opt-in Resolve and Query results over an [open namespace view](namespaces.md). Ordinary `resolveAddress` and `evaluateQuery` retain their existing APIs. Keep the results and their provenance inside the host.

## Read a view

The example takes an ordinary open view and returns a detached count with coverage. The host owns the view and closes it after the read.

```js
import { queryValues, countValues } from '@altopelago/sansa/semantic-values';

export function countPeople(view) {
  const result = queryValues(view, 'from $.people.* select .', {
    budget: { maxResultRecords: 100 },
  });
  if (!result.ok) throw new Error('Query failed');
  const count = countValues(result.value, { maxInputs: 100 });
  return { count: count.value, complete: count.envelope.complete };
}
```

- `resolveValues(view, source, options?, coverage?)` runs Resolve on address text and returns a Binding Set.
- `queryValues(view, source, options?, coverage?)` runs Query on source text and returns a Result Set. Query records retain the candidate and selected value separately. A singleton binding projection can carry a `valueAddress`. A multi-binding or missing projection stays inside one record as a Binding Set. Scalars and constructed objects preserve the Query value representation.
- Success returns `{ ok: true, value, diagnostics }`. Parse and evaluation failures return `{ ok: false, errors }` with no partial set. Treat thrown provider or lifecycle faults as failures too.

## Identity and order

Each set has `occurrences` and an `envelope`. Each occurrence has a `value` and ordered `origins`. A binding value retains the actual binding, its canonical address and an identity. `sameBinding(a, b)` compares namespace ID, logical snapshot ID and binding ID. Equal scalar payloads or identical addresses in different views do not imply equal bindings.

Resolve ordinals are zero-based positions in the resolved sequence. Query assigns them to `from` candidates before filtering, stable sorting, offset and limit. Nested bindings add a zero-based `child` position. Repeated appearances of one binding retain separate origins. Each read receives a fresh process-local symbol, including when its result is empty.

`distinctBindings(set, { maxInputs, maxResults })` keeps the first representative for each binding and all contributors in encounter order. `countValues(set, { maxInputs })` counts occurrences, including duplicates. Both require a live collection from this module. Validate upstream limits as well as these local bounds. The input unit is one occurrence, and each distinct output binding costs one result. Exceeding either limit throws `NamespaceFault` with code `exhausted`. Neither operation truncates its result.

## Scope and coverage

The envelope records scope, root, optional context, source text, evaluation identity, operation history, completion status and coverage. Query records the active comparison profile ID. If the host pins `selection.profiles.valueSemantics` it must match the evaluator's profile ID. The host is responsible for trusting that profile implementation and setting the corresponding Query options.

The optional fourth argument carries known upstream coverage for this read, for example `{ complete: false, reasons: ['bounded'] }`. Omission assumes complete input. Supply disclosure-safe reasons. A restricted gap can omit reasons and receives `incomplete`. Successful evaluation over an incomplete input remains incomplete through empty selections, consolidation and count. A Query budget failure still fails atomically.

This first slice supports a single input scope. It does not implement durable capture, replay, cross-view combinations, Graph value types or SO authorisation. The envelope contains protected data. It cannot be used as an external access grant. Closing the view stops further guarded operations. It cannot retract an object previously handed to a caller.
