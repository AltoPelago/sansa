# Standalone SANSA JavaScript qualification

Experimental subset against aeonite-org/aeonite-cts revision
`193c614c948cb52ddf091301c68f2b6c99dc5371` and roadmap
`7fd492ce1505e2deca2dfaa7fe866f0455de1575`. Record the SANSA revision
printed by the commands alongside each run. Use Node 24 from this checkout,
with CTS and SANSA_STANDALONE_ROADMAP pointing at the respective source roots.

```sh
git rev-parse HEAD
git -C "$CTS" rev-parse HEAD
export SANSA_STANDALONE_ROADMAP
unset SANSA_STANDALONE_IDS
export SANSA_STANDALONE_ADAPTER="$PWD/scripts/standalone-cts-adapter.mjs"
runner="$CTS/runners/test_sansa_standalone.mjs"

for explicit in 0 1; do
  SANSA_LOCAL_EXPLICIT="$explicit" SANSA_STANDALONE_TRACK=semantic \
    node --test "$runner" || exit 1
  SANSA_STANDALONE_ADAPTER="$PWD/scripts/standalone-s1-provider.mjs" \
    SANSA_LOCAL_EXPLICIT="$explicit" SANSA_STANDALONE_TRACK=semantic \
    SANSA_STANDALONE_IDS=s1-local-reorder,s1-query-order,s1-detached-rename \
    node --test "$runner" || exit 1
done

for explicit in 0 1; do
  SANSA_LOCAL_EXPLICIT="$explicit" SANSA_STANDALONE_TRACK=execution-budget \
    node --test "$runner" || exit 1
done

CTS="$CTS" node scripts/check-standalone-expansion.mjs
```

## Reading the observations

The adapter prepares immutable local records and opens ordinary views with
the capabilities required by each operation. Graph uses Resolve and
graph-step. Path filters also use Query. S1, G1, G3, G7 Path projections, G9, G11, G12, G16, G18, G20,
G25 and G27 resolve structural
identities. The default AEON profile applies. The local route uses no SO,
storage service, external accounting or permission callback. G25 and the
supplemental S1 comparison also exercise an explicit prepared provider.

Each semantic run selects all 92 cases from the pinned snapshot. The
second supplies explicit default allowances for local checks and the
supported Graph and Transform operations. The 285 execution-budget cases
run separately.

N0 observes addresses, absence, enumeration and navigation after close.
V0 checks candidate identity, typed selections, count, lineage and distinct
contributors. The ten N0/V0 budget cases cover zero, one, exact fit, spare capacity
and empty success for each operation. Resolve caps each selector, so zero
can reject the intermediate people binding before wildcard enumeration.
The refusal observation uses the actual Resolve diagnostic. Count uses
logical admission against a known length. Neither case measures physical
work. Successful usage comes from the binding count or counted occurrences.

G0 uses plain Query to prepare the ordered starts and [local Graph](../docs/graph.md)
for independent enumeration and one-hop outgoing traversal. The adapter checks
actual source, target, evidence, typed predicate, Step and input origins.
Enumeration still returns the assertion for a start with no outgoing edges.
The five budget cases observe Path occurrences before any consolidation.

The typed cases are semantic checks. G0a preserves a symbol through
enumeration and traversal. G0b checks two distinct toggle tokens. G0c
enumerates mixed predicates separately, then exercises the structured
Relationship Query. It checks atomic failure on an unrestricted comparison
and returns original evidence indices after narrowing and equality. These
six cases add no execution-budget CTS claims. The additional typed budget
checks in `test/standalone-graph.test.js` are implementation tests only.

S1 resolves structural identities on ordinary local data and expands paths.
The three semantic cases run Path Query, extract the selected paths and
project endpoints. They check input order, fresh addresses after reorder
and the original detached name after close, including a later rename.
The separate expansion script isolates traversal observations from these
same fixtures. It does not add semantic cases to the count.

The supplemental S1 adapter runs those same three semantic inputs through
both entry points. It compares all observations before returning the explicit
provider output to the CTS oracle. Each limit mode still covers 56
unique semantic cases. The provider uses an ordinary prepared namespace,
a pinned snapshot, a local check allowance and managed capture. The test
host permits a typed read and disposes the handle before closing the view.
The adapter verifies that local-only capture is refused on this route.

The five S1 execution-budget cases measure admission of nonempty prefixes,
including spare capacity and an empty evidence list. Query, endpoint and
copy limits are covered separately by local implementation tests.

G25 compares ordinary entry points on one pinned snapshot through Query
and endpoint extraction. It checks complete empty paths, refusal of a
foreign start and refusal after closing its owning view. G26 supplies
request and view schema selections separately. A getter on each assertion
list records whether construction reads any evidence before rejection.
G27 checks Path references, start contributors and Query positions after
reordering. It checks reasons and completeness from the upstream Query
through distinct endpoints and count, including a zero after filtering.

The five G26 budget cases charge emitted Relationships across declarations.
The five G27 budget cases charge one-hop Paths from incomplete starts before
consolidation. Both use strict result limits. The G27 input gap survives
successful results. It never permits returning a truncated traversal.

This selection excludes virtual and authorised views, durable retention
and provider schedules beyond prepared snapshots. Unsupported cases fail if passed to the
adapter. No full module or combined standalone qualification is implied.

### Ordered G20 subgraphs

Five semantic cases check traversal and Query order, post-sort selection,
repetition and an incomplete empty result. Observe both ordered collections
and every contributing visit. Confirm each origin refers to the supplied
Path and source occurrence. Check the selection and coverage after counting
each collection.

Six execution cases apply `maxResults` only to the final subgraph. Measure
successful output from both collections together and inspect the actual
refused unit on failure. Seven units fail and eight suffice even when
a path repeats. This track covers logical member charges only.

### G7 depth projection

Seven semantic cases exercise stored depth, computed hop count, stable
permutations, exact numeric spelling, incomplete empty coverage, atomic
errors and ordinary Binding Query. Check each surviving candidate and
source against the original Path Set. Read scalar descriptors through
`getQueryObjectFieldMetadata`. The binding control opens a separate local
view with only Resolve and Query.

Five budget cases limit the projection alone. Three Paths survive the
filter, including two routes to Carol. Check the observed refused unit
on exhaustion or the ordered surviving ordinals on success. The empty
filter result must succeed at zero.

### G16 cross-operation checks

Snapshot 0.6 adds three semantic cases. Each uses a single
ordinary view with string, symbol and toggle predicates. The semantic
tests follow a singleton Binding Set through expansion, intact Path
selection, extraction and derived projection. They compare the two
routes to Carol and check the meaning of the output key `depth` on
both Binding and Path inputs. A separate test verifies narrowing before
equality, including the original assertion positions in the mixed set.

Twenty budget cases cap one operation at a time. Symbol enumeration
admits three assertions. Equality and repeated projection each admit two
records. Count consumes two inputs. Each operation also runs on empty
input or an empty result with a zero allowance. The adapter observes
refusals directly and derives successful use from admitted occurrences.

Run the additional local tests separately. The local budget tests distinguish
examined assertions, narrowed members, comparisons, projected records
and count inputs. They include two occurrences of the same selected Path.

```console
node --test test/standalone-projections.test.js
node --test test/standalone-projections-budget.test.js
```

For the presentation check, use the pinned roadmap checkout above and
the markdown-it 14.1.1 CLI with default table rendering. The checker
reads rendered HTML from standard input. This optional check is independent
of SANSA execution and the CTS case counts.

```console
markdown-it "$SANSA_STANDALONE_ROADMAP/sansa/proposals/SANSA.Graph.md" | node scripts/check-standalone-predicate-table.mjs
```

### G3 and G18 independent assertions

Snapshot 0.7 adds two semantic cases and 22 execution-budget cases.
The adapter uses an ordinary view with Resolve, Graph and structural
identity. These operations run without Query.
R1 and R6 assert the same Alice-to-Bob relationship with independent
evidence. G3 follows both assertions through one hop and endpoint
consolidation in both declaration orders. The single Bob binding retains
both ordered Path origins and their original start contributors.

G18 limits enumeration and one-hop results separately. One result unit
admits R1 alone. Adding either R2 or R6 requires a second unit even when
both endpoints are Bob. Strict refusal exposes the accepted and refused
units without partial results. With R1 and R3, enumeration needs two
units but one hop from Alice needs only one. R3 starts at Bob.

An additional local scan control visits R3 after R1 and requires two
examinations for one result.

Local lookup tests below also exercise repeated physical discovery.
Snapshot 0.9 adds separate physical controls alongside these logical limits.

```console
node --test test/standalone-assertions.test.js
node --test test/standalone-assertions-budget.test.js
```

### G9 repeated starts and distinct Paths

The experimental Graph Transform `distinctPaths(paths, limits)` keeps the
first Path for each start binding and ordered Step sequence. In this local
profile each Relationship has one forward, asserted interpretation with
a fixed typed predicate. A traversal shares that Relationship across visits.
Independent evidence remains distinct even when both endpoints agree.

Starting Alice twice over R1 yields two occurrences, one distinct Path and
one Bob. Each retained origin includes the original Path, its position in
the supplied sequence (`pathOrdinal`), its traversal origin (`source`), the
start ordinal and contributors. Query extraction also retains `queryOrigin`.
Grouping follows supplied order, including repeated and reordered records.

The result is a `distinctPathSet`. Use `countValues`, `endpoints` or
`distinctPaths` on it. Endpoints retain all group origins. Query and
`subgraph` currently require ungrouped Paths. To use those operations,
apply them before consolidation. Upstream coverage and reasons survive
even on empty results. All operations require a live owning view.

Traversal charges every occurrence before consolidation. The Transform
defaults to 10,000 input occurrences, 10,000 output representatives,
100,000 Step visits and 10,000 retained contributors. Set `maxInputs`,
`maxResults`, `maxSteps` and `maxContributors` independently. Every Step
of every ungrouped input counts, including repeated Paths. Reapplying the
Transform reuses frozen groups without visiting Steps and checks the
retained contributor count. Exhaustion fails without partial output.

Snapshot 0.8 adds six semantic cases and twelve logical budget cases.
The adapter checks both Alice starts, parallel assertions, shared evidence across declarations,
reordered Query extraction with repeated indices, and incomplete coverage
with and without results. It checks each contributor against its original
Path and verifies that grouping again preserves the representatives.
One-hop and distinct result limits are exercised separately. Step and
contributor budgets remain local checks.

```console
node --test test/standalone-distinct-paths.test.js
node --test test/standalone-distinct-paths-budget.test.js
```

### G9 and G18 lookup qualification

Run semantic checks separately from execution limits. The local plans are
described in [Graph](../docs/graph.md#local-lookup-plans).

```sh
node --test test/standalone-lookup.test.js
node --test test/standalone-lookup-budget.test.js
```

The semantic suite requires the same declared order, ordinals, path groups
and contributor identities under every plan. Two starts over R1 yield two
Paths and one distinct Path. Separate prefixes that meet at Bob may each
extend via R3. The budget suite independently checks exact physical boundaries.

| R1 alone | Result units | Scan examinations | Index examinations | Combined examinations | Bucket reads (indexed plans) |
|---|---:|---:|---:|---:|---:|
| G18 enumerate | 1 | 1 | 1 | 2 | 1 |
| G18 one start | 1 | 1 | 1 | 2 | 1 |
| G9 two starts | 2 | 2 | 2 | 4 | 2 |

### Shared lookup controls in snapshot 0.9

Nine semantic cases run the same three workloads under scan, index and
combined discovery. G9 retains both Alice starts and verifies each incoming
prefix through Bob to Carol. G18 preserves enumeration ordinals for R6
and R1 and verifies that the same Relationships appear in the Paths.

The separate execution-budget suite adds six logical overlap controls
and 54 physical controls. Each physical request supplies one allowance,
`maxExamined` or `maxIndexLookups`. The adapter calls enumeration or one hop
and checks the requested allowance on successful results. It returns the
observed completeness and ordered evidence IDs. A physical refusal must
be a strict exhaustion fault with no result or logical counters. Logical
refusals still require accepted and refused units.

The shared `lookupPlan` takes precedence over the optional environment
setting. For G3, G9 and G18 cases without a plan, repeat the runner commands
with `SANSA_LOCAL_LOOKUP` set to `scan`, `index` or `scan-and-index` to vary
the fallback. These runs reuse the same cases. The physical boundaries
qualify only the specified local execution plans. No external provider or
Semantic Orchestrator is needed.

### G1 exact declaration sequences in snapshot 0.10

Fifteen semantic cases exercise five workloads under scan, index and
combined lookup. Use the fixture plan directly. Resolve the selected starts
in order and retain the original Query selection for each occurrence.

The adapter calls `expand` for P1–P4 and `sequence` for exact routes. It
checks declaration positions and Step references against a separate live
enumeration with ample limits. It reads the entire Path Set, extracts
endpoints, consolidates reached bindings, builds the subgraph and queries
Carol matches. The result includes ordered contributor positions and counts.
The split declaration cases share a name and version. Reversing the route
changes the result from P3 to a complete empty set.

The 74 execution cases each limit traversal alone. Of these, 27 check
result admission and 47 check work limits. Only completed sequences use
result units. Each admitted prefix consumes retained Step work. Source
matches rejected by the declaration selector still consume examinations.
Start limits apply before consolidating repeated Alice occurrences.
For work exhaustion the adapter requires a strict fault without partial
results or logical result counters. The separate enumeration, Query and
Transform operations never supply the measured traversal result.

The native G1 tests can also be run independently.

```sh
node --test test/standalone-sequence.test.js
node --test test/standalone-sequence-budget.test.js
```

### G11 and G12 bounded execution in snapshot 0.11

Twelve semantic controls check the full Carol pair, a genuine zero and
one-hop lookup with ample limits. The 56 execution controls compare strict
and bounded policies at examination, result and frontier boundaries.
The adapter uses the fixture's plan and measures only the requested
traversal. It starts with complete Alice input in a fresh ordinary view.

Every successful traversal feeds Path Query, extraction, endpoints and
count. Check the original Path ordinals, evidence and origin links plus
completion policy, status, coverage and reasons at every stage. A limited
scan after P1 produces an incomplete zero for Carol. Combined lookup may
return Bob and still be incomplete when its index pass cannot finish.
Only strict result refusal carries accepted and refused unit counters.
A downstream failure cannot satisfy an expected traversal refusal.

The native tests also exercise inherited gaps, view lifetime, enumeration
and sequence limits. Permission filtering remains outside this profile.

```console
node --test test/standalone-bounded.test.js
node --test test/standalone-bounded-budget.test.js
```
