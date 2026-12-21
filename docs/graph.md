# Standalone Graph G0 and typed predicates

The experimental `@altopelago/sansa/graph` entry point handles directed
assertions in a prepared ordinary local view with a fresh root and
the `resolve` and `graph-step` capabilities. It uses no orchestrator,
schema registry, external execution object or policy callback. Existing
`traverseGraph` and `traverseGraphSequence` callers keep their original APIs.

Given a view with two people and one evidence binding, the application
supplies a versioned declaration and a mapping in evidence order.

```js
import { createLocalGraph } from '@altopelago/sansa/graph';
import { resolveValues, countValues } from '@altopelago/sansa/semantic-values';

export function inspect(view) {
  const graph = createLocalGraph(view, {
    id: 'people', version: '1',
    assertions: [{
      source: '$.people[0]', target: '$.people[1]', evidence: '$.edges[0]',
      predicate: { type: 'string', value: 'knows' },
    }],
  });
  const starts = resolveValues(view, '$.people[0]');
  if (!starts.ok) throw new Error('Could not resolve starts');
  const relationships = graph.enumerate();
  const paths = graph.oneHop(starts.value);
  return { relationships, paths, count: countValues(paths).value };
}
```

The caller owns the view and keeps the prepared data immutable until close.
Every address must identify exactly one binding at that canonical address.
The mapping supplies the asserted predicate. The caller must change the
declaration version when its meaning or mapping changes. Each evidence
binding supplies one assertion under this declaration with an empty
occurrence key. Reusing the evidence fails. Parallel assertions with different
evidence survive even when the source, predicate and target agree.

Enumeration returns a Relationship Set in declaration order. One hop accepts
a complete Binding Set owned by this view. It scans all assertions for each
start in order. Each Path has one forward asserted Step pointing to the
enumerated Relationship. Its origin holds the start position and incoming
contributors, including repeated starts. Self-loops are admitted. The
envelope records the original starts or evidence population, declaration,
scope, evaluation and limits. Closing the view stops further operations.
These in-process values retain live bindings and provide no export guarantee.

## Typed predicates and Relationship Query

Declarations default to `predicateTypes: ['string']`. Opt into `symbol` or
`toggle` explicitly. This local profile uses `aeon.value.default.v1`.
It rejects an incompatible pinned value profile, unknown or duplicate
domains, malformed payloads and unsupported toggle tokens. Symbol equality
compares the exact payload. Toggles retain `yes`, `no`, `on` or `off`.
Validation covers every assertion before any narrowing.

The separately versioned `sansa.graph.relationship-equality.v1` operation
requires the view's Query capability. Its structured request implements
`from relationships where predicate == literal select .` over a supplied
Relationship Set. It uses the shared scalar equality operation. The API
adds no syntax to the ordinary Query parser.

```js
import { createLocalGraph, queryRelationships } from '@altopelago/sansa/graph';

export function matchingFriends(view, assertions) {
  const graph = createLocalGraph(view, {
    id: 'contacts', version: '1', predicateTypes: ['string', 'symbol'], assertions,
  });
  const strings = graph.enumerate({ predicateType: 'string' });
  return queryRelationships(strings, { equals: { type: 'string', value: 'knows' } });
}
```

A literal must belong to a declared domain. On an unrestricted set, an
incompatible comparison returns `{ ok: false, error: 'incompatible-comparison' }`
and no partial records, even after earlier matches. Invalid declarations,
missing capabilities and budget faults throw. Success returns a live
`relationshipResultSet` in `value`. Each record preserves the candidate
itself as the selection. Its origin ordinal is the Query input position.
The source origin ordinal identifies the original assertion before
narrowing. The result envelope retains the restriction, literal, profile,
input evaluation and limits.

## Limits

Construction resolves the mapping once, independently of requests. It
admits at most 10,000 assertions by default (`maxRelationships`). Both
operations default to 10,000 emitted occurrences (`maxResults`). One hop
also permits 10,000 start occurrences (`maxStarts`) and 100,000 inspected
start–relationship pairs (`maxExamined`), including misses. Supply finite
nonnegative safe integers in the options argument of the relevant call.
Local view checks apply throughout. Exhaustion throws without returning a
partial collection. A result limit fault reports `used` and `refused`.

Enumeration checks each candidate against its own `maxExamined` allowance
(default 100,000) before filtering. Only matching relationships consume
`maxResults`. Even an empty result can exhaust the scan allowance.
Query independently admits up to 10,000 input occurrences (`maxInputs`)
and 10,000 matching Result Records (`maxResults`) by default. Supply
overrides alongside `equals`. A nonmatch still consumes input capacity.

See [standalone qualification](../conformance/standalone.md) for the exact
scope. General Graph Query, Graph Transform, additional types, reverse traversal,
expansion and cross-view retention remain outside this slice.
