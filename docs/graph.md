# Standalone Graph traversal and typed predicates

The experimental `@altopelago/sansa/graph` entry point handles directed
assertions in a prepared ordinary local view with a fresh root and
the `resolve` and `graph-step` capabilities. The local entry uses no
orchestrator, schema registry, external execution object or policy callback. Existing
`traverseGraph` and `traverseGraphSequence` callers keep their original APIs.

An explicit `openView(createNamespace(prepared), request, execution)`
can supply the same ordinary data. Pin the snapshot, request the capabilities
for the whole operation (including Query and structural identity for S1),
and supply the prepared execution schedule. Graph accepts the same
unrestricted declaration in both views. A declaration version identifies
the mapping and requires no schema version. Resolve starts within each view.
Even two views of the same snapshot cannot exchange start collections.
Complete empty starts yield a complete empty Path Set. For detached name reads on
the explicit route use [managed capture](semantic-values.md).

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
The default mapping requires each address to identify exactly one binding at that canonical address.
The mapping supplies the asserted predicate. The caller must change the
declaration version when its meaning or mapping changes. Each evidence
binding supplies one assertion under this declaration with an empty
occurrence key. Reusing the evidence within that declaration fails. Parallel assertions with different
evidence survive even when the source, predicate and target agree.

Enumeration returns a Relationship Set in declaration order. By default one hop requires
a complete Binding Set owned by this view. The default plan scans all assertions for each
start in order. Each Path has one forward asserted Step pointing to the
enumerated Relationship. Its origin holds the start position and incoming
contributors, including repeated starts. Self-loops are admitted. The
envelope records the original starts or evidence population, declaration,
scope, evaluation and limits. Closing the view stops further operations.
These in-process values retain live bindings and provide no export guarantee.

## Coverage of the starting population

By default, `oneHop`, `expand` and `sequence` reject an incomplete Binding Set. When
working with a known subset, opt in on each traversal with
`allowIncompleteStarts: true`. The supplied starts must still belong to
the same live view. Mark upstream gaps at Resolve or Query with reasons
that are safe to disclose.

```js
const starts = resolveValues(view, '$.alice', {}, {
  complete: false, reasons: ['limited-source'],
});
if (!starts.ok) throw new Error('Could not resolve starts');
const paths = graph.expand(starts.value, { depth: 2, allowIncompleteStarts: true });
const result = countValues(paths);
```

Here `result.value` counts paths from the supplied starts. Even if it is
zero, `result.envelope.complete` remains false. The envelope preserves the
upstream reasons through Path Query, extraction, endpoints, consolidation
and counting. This opt-in only admits a pre-existing gap. It leaves local
execution strict by default.

## Bounded execution

`enumerate`, `oneHop`, `expand` and `sequence` accept an explicit
`completion: 'bounded'` option. The default is `'strict'`. The envelope
records the chosen policy in `completion`. Check `complete` for actual
coverage before drawing conclusions from a count or an empty collection.

```js
const subset = graph.expand(starts.value, {
  depth: 2, completion: 'bounded', maxExamined: 1, allowIncompleteStarts: true,
});
const total = countValues(subset);
if (!total.envelope.complete) console.log('Observed paths only', total.value);
```

On the first refused examination, index lookup, result, frontier entry,
visited node or retained Step, bounded execution stops. It returns the
ordered prefix already emitted with `status: 'completed'`, `complete: false`
and the reason `limited` appended once after any upstream reasons.
It never emits an intermediate sequence prefix or an unordered index
buffer. A stop can therefore yield no results, or even all matches if
the remaining work would only have rediscovered them. Using exactly the
allowance without a refusal introduces no gap.

Request admission (`maxStarts` and `maxDepth`), mapping validation, view
checks and cycle errors remain strict. Query and Transform propagate gaps
but still fail on their own limits or evaluation errors. This local policy
covers ordinary views only and does not implement permission filtering.

## Optional schema constraints

An unrestricted declaration works without a schema version. To restrict
one, supply `schemaVersions` as a nonempty array of distinct nonempty strings.
Versions compare exactly. The declaration's own `version`, namespace
definition version and snapshot ID never supply a schema version.

```js
const graph = createLocalGraph(view, [
  friends,
  { ...contacts, schemaVersions: ['2'] },
], { schemaVersion: '2' });
```

Here `friends` and `contacts` are local declarations. An application can
also pin `selection.profiles.schemaVersion` when opening either kind of
ordinary view. If both selections exist, they must agree (`incompatible`).
A constrained declaration with a missing or unmatched version fails with
`unsupported`. An invalid constraint fails with `invalid-mapping`. Construction
checks the entire list for applicability before reading assertion arrays,
even when the caller intends to supply no starts.

Supply a single declaration or a nonempty ordered array. Each distinct local
declaration object defines a separate interpretation for this graph. Repeating
the same object is invalid. Two declarations may interpret one evidence binding.
Enumeration and traversal process declarations in request order and assertions
in their declared order. A Path can cross declarations. Each Relationship
retains its own declaration. Result envelopes carry the ordered `declarations`,
the selected `schemaVersion` when present and the singular `declaration` only
for a single declaration. Use `declarations` on general collection types.
The raw traversal APIs retain their existing schema requirements.

## Local lookup plans

Choose a plan once with `createLocalGraph(view, declarations, { lookupPlan })`.
The choice affects physical work. Completed operations preserve mapping order,
original enumeration ordinals and each start's contributors across plans.
Each call has its own evaluation identity.

| Plan | Enumeration | One hop and expansion |
|---|---|---|
| `scan` (default) | Inspect every assertion | Inspect every assertion per prefix |
| `index` | Read the full index or the requested predicate type | Read the current source binding's bucket per prefix |
| `scan-and-index` | Read both routes | Read both routes for each prefix |

Both indexed plans prepare local postings once from validated relationships.
Each assertion contributes one ordinal to each of three lists (all, type and
source), bounded by `maxRelationships`. The index visits postings in reverse
mapping order and buffers at most one bucket to restore declared order.
The combined plan exercises overlapping discovery. It remembers scan hits
only for the current enumeration or prefix. Each prepared ordinal identifies
one forward Step in this directed profile. Separate declarations or evidence
have separate ordinals even when the triples agree.

Each operation has its own `maxIndexLookups` (default 100,000). Charge one
lookup per bucket requested, including empty buckets, and one `maxExamined`
unit per visited posting or scan row, including rediscoveries and misses.
Allowances span all prefixes and hops. Rediscovery consumes no extra result,
frontier or retained Step units. Only completed plans promise equivalent
output. Neither completion policy switches plans on exhaustion.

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

## Structural identity and expansion

Use `mapping: 'local-identity-v1'` when sibling order can change. The
ordinary prepared view must also advertise `structural-identity` and
supply its identity hook. For this mapping each endpoint and evidence
selector starts at the absolute root and ends in one direct child identity.
Member and position selectors can locate the parent. An explicitly
positional parent still changes meaning if its own siblings move.

```js
import { createLocalGraph } from '@altopelago/sansa/graph';
import { resolveValues } from '@altopelago/sansa/semantic-values';

export function expandContacts(view) {
  const alice = '$.people.\\alice\\';
  const bob = '$.people.\\bob\\';
  const carol = '$.people.\\carol\\';
  const predicate = { type: 'symbol', value: 'knows' };
  const graph = createLocalGraph(view, {
    id: 'contacts', version: '2', mapping: 'local-identity-v1',
    predicateTypes: ['symbol'],
    assertions: [
      { source: alice, target: bob, predicate, evidence: '$.edges.\\e1\\' },
      { source: bob, target: carol, predicate, evidence: '$.edges.\\e2\\' },
    ],
  });
  const starts = resolveValues(view, alice);
  if (!starts.ok) throw new Error('Could not resolve starts');
  return graph.expand(starts.value, { depth: 2, cyclePolicy: 'omit' });
}
```

The Relationship keeps its authored `selectors` separately from each
resolved binding and canonical address. Missing or ambiguous identities
fail construction. A successful selector lookup is cached only for this
construction. `maxIdentityInspections` defaults to 10,000 child identities
across the entire mapping, including nonmatches. The separate call that
resolves the starts has its own Resolve limits. Rebuild the graph and
resolve starts again for each new view. A repeated key across views makes
no guarantee about historical continuity.

Expansion returns every nonempty prefix through the positive requested
depth, in breadth-first order. It emits extensions in mapping order for
each prefix and preserves repeated starts and parallel routes. The example
returns Alice → Bob followed by Alice → Bob → Carol. The cycle policy
applies to the current prefix including its starting binding. The default
`omit` drops only the cyclic extension. `error` throws `GraphCycleError`
without returning a partial set. Even depth one applies this policy.
Use `oneHop` to include self-edges.

## Exact declaration sequences

To return only Alice → Bob → Carol in the preceding example, use the
same graph and starts with the following call.

```js
const paths = graph.sequence(starts.value, {
  declarationIndices: [0, 0],
  cyclePolicy: 'omit',
  maxResults: 1,
});
```

Each zero-based position selects one declaration in the order passed to
`createLocalGraph`. A single declaration has position zero. Repeating a
position is allowed. This distinguishes declarations even if their IDs,
versions and evidence coincide. The nonempty list determines the exact
depth. An empty list, hole or invalid position fails with `invalid-mapping`,
including when starts are empty. The envelope retains the frozen sequence
of prepared declarations, requested depth, cycle policy and original starts.

Only a completed Path consumes a result unit. A dead end emits nothing.
Every lookup and candidate still consumes its usual physical allowance,
including candidates rejected by the declaration choice. Check that choice
before the cycle policy. A length-one sequence applies the same cycle policy
as expansion. Intermediate prefixes consume frontier, visited-node and
retained-step allowances. For the G1 example, the four prefixes retain
1 + 1 + 2 + 2 Step references while only the two completions use results.

Run standalone G1 semantic and execution checks separately.

```sh
node --test test/standalone-sequence.test.js
node --test test/standalone-sequence-budget.test.js
```

## Path Query and endpoints

Use a live Path Set from a view with Query capability.

```js
import { queryPaths, extractPaths, endpoints } from '@altopelago/sansa/graph';

function matchingEnds(paths) {
  const result = queryPaths(paths,
    'from paths where end.name == "Carol" order by depth select .');
  if (!result.ok) return result;
  return { ok: true, value: endpoints(extractPaths(result.value)) };
}
```

`PATH_QUERY` identifies this single clause pattern. Supply one ASCII identifier
after `end.` and a double-quoted string literal. The adapter accepts at most
4,096 UTF-16 code units. Unsupported syntax throws `unsupported` even for an
empty input. Ordinary Query evaluates the comparison at each endpoint under
the input value profile. An evaluation error returns Query errors without
partial records. Bare `depth` orders by hop count. A field called `end.depth`
belongs to the dataset.

An optional `inputOrder` supplies a full permutation of zero-based occurrence
indices. Each Query defaults to its immediate input order, even if an
earlier Query specified a permutation. Ties preserve this input order. Each Result Record retains the
original Path as both candidate and selection. Its origin ordinal identifies
the position in the supplied order. `extractPaths` keeps that origin alongside
the start lineage. `endpoints` yields one binding per Path in order, including
repeated endpoints. Each endpoint origin retains its original Path in
`path`, including the ordered steps. Apply `distinctBindings` explicitly to consolidate them.

Each operation independently accepts `maxInputs` and `maxResults`, both
defaulting to 10,000 occurrences. A failed limit throws `exhausted`.
All three operations require a live owning view.

## Stored and computed depth

Use `projectPathDepths` for the experimental G7 projection. It takes the
same live Path Set, optional input permutation and limits as `queryPaths`.

```js
import { projectPathDepths } from '@altopelago/sansa/graph';

export function deepLocations(paths) {
  return projectPathDepths(paths, `
    from paths
    where end.depth > 4000
    order by depth
    select {
      location = end.name
      oceanDepth = end.depth
      depth = depth
    }
  `);
}
```

`end.depth` reads a stored field. Bare `depth` counts Steps. In
`depth = depth` the left side names the output field. For an endpoint
named Carol with a stored depth of 4900, a direct path and a two-hop path
produce two objects with the same `oceanDepth` and depths of 1 and 2.

`PATH_DEPTH_PROJECTION` supports this clause and field layout with a
nonnegative safe integer threshold in decimal without leading zeros.
Query v1 evaluates the filter at each endpoint. After result admission
and stable sorting, it reads the two projected endpoint scalars. A missing
or ambiguous scalar fails the query without partial records. The projection
keeps the original Path in `candidate` and a derived object in
`selected.value`. Use `getQueryObjectFieldMetadata(selected.value)` from
`@altopelago/sansa/query-metadata` to inspect endpoint types and exact
numeric spellings. A container in the ordering comparison is rejected
without walking its descendants. The live `pathProjectionSet` supports `countValues`.
For path extraction, use `queryPaths` with `select .`. Binding queries
continue to read stored depth as `.depth`.

## Ordered subgraphs

`subgraph(paths)` takes a live Path Set. It works directly on traversal
output or on paths extracted from a Query. For example, bring deeper paths
to the front while preserving ties in input order.

```js
import { queryPaths, extractPaths, subgraph } from '@altopelago/sansa/graph';

export function deepestFirst(paths) {
  const result = queryPaths(paths, 'from paths order by depth desc select .');
  if (!result.ok) throw new Error('Path ordering failed');
  return subgraph(extractPaths(result.value));
}
```

`PATH_ORDER_QUERY` identifies this unfiltered form. It accepts `desc`,
`asc` or no direction (ascending). To select specific records,
`extractPaths(result.value, { indices: [1, 3, 0] })` uses zero-based
positions **after sorting**. Indices may repeat. Each selection keeps its
original Path, Query input ordinal and traversal start origin.
The extraction envelope keeps a frozen copy of explicit `indices`,
including an empty selection. Omission selects every record. Path and
Relationship Queries keep the preceding scope in `inputEnvelope` so that
earlier filters, permutations and selections survive even a zero count.

The result has two live collections. For each path in supplied order,
visit its start, then each Step's Relationship and destination.

- `nodes` retains the first binding for each location in this view.
- `relationships` retains the first encounter of each compiled assertion.
  Parallel assertions with equal endpoints and predicates remain distinct.

The two orders are independent. A later visit appends an origin without
moving the member. Each origin retains the Path, its zero-based
`pathOrdinal` in the supplied Path Set, and `position` (zero for its start,
then one per Step for both the Relationship and destination). The original
start ordinal remains in `ordinal`. A subsequent Relationship Query keeps
all contributing origins. Both collections retain coverage and reasons,
including when empty, and require the original view for further operations.

| Subgraph option | Default | What it counts |
|---|---:|---|
| `maxInputs` | 10,000 | Supplied Path occurrences |
| `maxResults` | 10,000 | Distinct nodes and Relationships in one combined allowance |
| `maxContributors` | 210,000 | All visits, including repeats, one per start and two per Step |

Four nodes and four Relationships consume eight result units. Seven fails
with `exhausted` and no partial graph. Repeating a path consumes input and
contributor allowances without adding result units.

## Limits

Construction resolves the mapping once, independently of requests. It
admits up to 10,000 declarations (`maxDeclarations`), 10,000 total schema
version entries (`maxSchemaVersions`) and 10,000 total assertions
(`maxRelationships`) by default. All declarations share the structural
selector cache and identity inspection allowance. Enumeration and traversal
operations default to 10,000 emitted occurrences (`maxResults`). All three traversal modes
also permit 10,000 start occurrences (`maxStarts`) and 100,000 inspected
prefix–relationship pairs (`maxExamined`), including misses. Supply finite
nonnegative safe integers in the options argument of the relevant call.
Local view checks apply throughout. By default exhaustion throws without returning a
partial collection. A result limit fault reports `used` and `refused`.

Enumeration checks each candidate against its own `maxExamined` allowance
(default 100,000) before filtering. Only matching relationships consume
`maxResults`. Even an empty result can exhaust the scan allowance.
Query independently admits up to 10,000 input occurrences (`maxInputs`)
and 10,000 matching Result Records (`maxResults`) by default. Supply
overrides alongside `equals`. A nonmatch still consumes input capacity.

Expansion and exact sequences record requested depth separately from the execution ceiling.
The following limits apply independently. A frontier never loses entries
silently. A refusal stops the operation under the selected completion policy.

| Option | Default | Unit |
|---|---:|---|
| `maxDepth` | 32 | Maximum requested depth |
| `maxFrontier` | 10,000 | Entries in each frontier to be expanded, including initial starts |
| `maxVisitedNodes` | 10,000 | Distinct reached bindings, excluding starts until reached |
| `maxRetainedSteps` | 100,000 | Sum of admitted prefix lengths, including intermediate prefixes and shared Step references |

For the example, two emitted prefixes require three retained Step references
and four examined prefix–relationship pairs under the default scan.

See [standalone qualification](../conformance/standalone.md) for the exact
scope. Additional Graph Query and Transform operations, additional types, reverse traversal
and cross-view retention remain outside this slice.
