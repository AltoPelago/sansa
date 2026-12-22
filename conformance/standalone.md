# Standalone SANSA JavaScript qualification

Experimental subset against aeonite-org/aeonite-cts revision
`54b1614b1dbca68a4baa9b537e52882effb06ef8` and roadmap
`7fd492ce1505e2deca2dfaa7fe866f0455de1575`. Record the SANSA revision
printed by the commands alongside each run. Use Node 24 from this checkout,
with CTS and SANSA_STANDALONE_ROADMAP pointing at the respective source roots.

```sh
git rev-parse HEAD
git -C "$CTS" rev-parse HEAD
export SANSA_STANDALONE_ROADMAP
export SANSA_STANDALONE_ADAPTER="$PWD/scripts/standalone-cts-adapter.mjs"
runner="$CTS/runners/test_sansa_standalone.mjs"

for explicit in 0 1; do
  SANSA_LOCAL_EXPLICIT="$explicit" SANSA_STANDALONE_TRACK=semantic \
    SANSA_STANDALONE_IDS=n0-local,n0-empty,v0-projection,v0-equal-text,g0-forward,g0-empty,g0-repeated-start,g0a-symbol,g0b-toggle,g0b-on,g0c-enumerate,g0c-mixed,g0c-value-filter,s1-local-reorder,s1-query-order,s1-detached-rename \
    node --test "$runner" || exit 1
  SANSA_STANDALONE_ADAPTER="$PWD/scripts/standalone-s1-provider.mjs" \
    SANSA_LOCAL_EXPLICIT="$explicit" SANSA_STANDALONE_TRACK=semantic \
    SANSA_STANDALONE_IDS=s1-local-reorder,s1-query-order,s1-detached-rename \
    node --test "$runner" || exit 1
done

SANSA_STANDALONE_TRACK=execution-budget \
  SANSA_STANDALONE_IDS=n0-enumerate-0,n0-enumerate-1,n0-enumerate-2,n0-enumerate-3,n0-enumerate-empty,v0-count-0,v0-count-1,v0-count-2,v0-count-3,v0-count-empty,g0-one-hop-0,g0-one-hop-1,g0-one-hop-2,g0-one-hop-3,g0-one-hop-empty,s1-expand-0,s1-expand-1,s1-expand-2,s1-expand-3,s1-expand-empty \
  node --test "$runner" || exit 1

CTS="$CTS" node scripts/check-standalone-expansion.mjs
```

## Reading the observations

The local adapter builds an immutable local list with typed name fields. Each case
opens a fresh ordinary view with Resolve (N0), Query (V0), or Resolve,
Query and graph-step (G0 and variants, plus structural identity for S1). All use
the default AEON value profile. The runs use public package exports without
SO, external execution, permission callbacks or storage. The explicit run
supplies the same 100,000 local checks and 10,000 Transform limits as the
defaults. For G0 and S1 it also supplies explicit Graph bounds. This repeats sixteen
semantic observations. The twenty budget observations run separately.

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
provider output to the CTS oracle. Each limit mode still covers sixteen
unique semantic cases. The provider uses an ordinary prepared namespace,
a pinned snapshot, a local check allowance and managed capture. The test
host permits a typed read and disposes the handle before closing the view.
The adapter verifies that local-only capture is refused on this route.

The five S1 execution-budget cases measure admission of nonempty prefixes,
including spare capacity and an empty evidence list. Query, endpoint and
copy limits are covered separately by local implementation tests.

This selection excludes virtual and authorised views, durable retention
and provider schedules beyond prepared snapshots. Unsupported cases fail if passed to the
adapter. No full module or combined standalone qualification is implied.
