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

Use `selectedBindings(resultSet, indices)` to build a fresh Binding Set from
singleton Query selections. Indices refer to returned rows in result order.
For example, `[1, 1, 0]` takes the second row twice and the first row once.
Each occurrence gets a fresh input position within one new evaluation.
Its `origin.source` retains the selected child’s Query origin. Consolidating
the repeated binding keeps both contributors. Invalid indices fail, and
referenced scalar, object, empty or multi-binding selections are incompatible.
An empty index list produces an empty set with the original coverage.

Omitting limits on `selectedBindings`, `distinctBindings` or `countValues`
allows 10,000 input occurrences per operation and 10,000 output bindings
where applicable. For `selectedBindings` the inputs are all Query rows and
each index consumes one result. Explicit limits must contain all applicable
fields. A count checks the known collection size in bulk. On input exhaustion
its fault reports logical admitted units in `used` and the first rejected
one-based unit in `refused`. No partial count is returned.

Resolve ordinals are zero-based positions in the resolved sequence. Query assigns them to `from` candidates before filtering, stable sorting, offset and limit. Nested bindings add a zero-based `child` position. Repeated appearances of one binding retain separate origins. Each read receives a fresh process-local symbol, including when its result is empty.

`distinctBindings(set, { maxInputs, maxResults })` keeps the first representative for each binding and all contributors in encounter order. `countValues(set, { maxInputs })` counts occurrences, including duplicates. Both require a live collection from this module. Validate upstream limits as well as these local bounds. The input unit is one occurrence, and each distinct output binding costs one result. Exceeding either limit throws `NamespaceFault` with code `exhausted`. Neither operation truncates its result.

## Scope and coverage

The envelope records scope, root, optional context, source text, evaluation identity, operation history, completion status and coverage. Query records the active comparison profile ID. If the host pins `selection.profiles.valueSemantics` it must match the evaluator's profile ID. The host is responsible for trusting that profile implementation and setting the corresponding Query options.

The optional fourth argument carries known upstream coverage for this read, for example `{ complete: false, reasons: ['bounded'] }`. Omission assumes complete input. Supply disclosure-safe reasons. A restricted gap can omit reasons and receives `incomplete`. Successful evaluation over an incomplete input remains incomplete through empty selections, consolidation and count. A Query budget failure still fails atomically.

The envelope contains protected data. It cannot be used as an external access grant. Closing the view stops further guarded operations. It cannot retract an object previously handed to a caller.

## Retain one projection in memory

Call `materializeResults(result.value, { mode, maxUnits, authorize })` before closing the view. This accepts a successful semantic Query Result Set. Keep the handle in the host. Capture copies the selected data and retains the scope, original evaluation, ordered origins and coverage. It does not retain the provider or require live navigation.

- `mode: 'values'` captures selected payloads. The protected `read()` result includes the envelope and origins. It cannot reproduce a binding projection.
- `mode: 'bindings'` also records the candidate and selected locations. `replay(source)` returns the captured records only for the original Query text. A captured empty selection is known absence. Another field, changed Query or value-only capture yields `unavailable`. Replay neither navigates the original tree nor consults a newer snapshot.
- `exportValues()` returns detached values and coverage. Binding selections are arrays even for one child. The host must approve all exported fields and coverage details. An earlier export remains usable after revocation.
- `dispose()` expires the handle. Refresh requires a new admission, view and Query.

Protected reads and replay preserve Query’s scalar descriptors. Use `getQueryValueMetadata(selected)` for scalars and `getQueryObjectFieldMetadata(selected.value)` on each projected object, including nested objects. Binding items expose `metadata` alongside the primitive. Query’s scalar lookup tries the provider, then the binding’s own `value` and `scalar` when the preceding result is undefined. Explicit nulls survive. Plain exports omit these descriptors, so an exact number and a string may export as identical text.

Supply a trusted synchronous `authorize(action, envelope)` that checks current authority. Only literal `true` permits access. The host checks `capture` before copying and before returning the handle, then `read`, `replay` or `export` on every use. Use an independent policy reference so this callback does not keep the original view alive. A released read cannot be recalled.

The current representation supports primitive binding payloads, scalar results and plain projected data with dense arrays and enumerable string keys. It rejects unsupported container bindings and accessor fields. It cannot reproduce native reference behaviour or navigate uncaptured children. Keep input data immutable. A unit covers one result record, one selected binding or one projected data node. The copier limits container nesting to 64 levels. These bounds do not limit string bytes, property enumeration or provider callback work. Exceeding the allowance throws `exhausted` without returning a partial handle.

Durable storage, cross-view combinations, Graph values and SO policy integration remain outside this implementation.

## Detached local values

For a Query result from `openLocalView`, call `detachLocalValues(resultSet,
{ maxUnits: 10000 })` while the view is live. The default is 10,000 units
under the same copying rules as managed capture. This returns frozen records,
typed values and an evaluation envelope with coverage and provenance. The
copy remains readable after close and provides no live bindings or replay.
Only use local views for data that may be copied freely.

Views opened through `openView`, including ordinary prepared providers,
still require managed capture. To save an endpoint field, run ordinary
Query on that binding and detach its result. Path Result Records themselves
are outside the local copier's supported inputs.
