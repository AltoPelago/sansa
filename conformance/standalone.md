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
    SANSA_STANDALONE_IDS=n0-local,n0-empty,v0-projection,v0-equal-text \
    node --test "$runner" || exit 1
done

SANSA_STANDALONE_TRACK=execution-budget \
  SANSA_STANDALONE_IDS=n0-enumerate-0,n0-enumerate-1,n0-enumerate-2,n0-enumerate-3,n0-enumerate-empty,v0-count-0,v0-count-1,v0-count-2,v0-count-3,v0-count-empty \
  node --test "$runner"
```

## Reading the observations

The adapter builds an immutable local list with typed name fields. Each case
opens a fresh ordinary view with only Resolve (N0) or Query (V0). Both use
the default AEON value profile. The runs use public package exports without
SO, external execution, permission callbacks or storage. The explicit run
supplies the same 100,000 local checks and 10,000 Transform limits as the
defaults. It repeats the four semantic observations without adding coverage.

N0 observes addresses, absence, enumeration and navigation after close.
V0 checks candidate identity, typed selections, count, lineage and distinct
contributors. The ten budget cases cover zero, one, exact fit, spare capacity
and empty success for each operation. Resolve caps each selector, so zero
can reject the intermediate people binding before wildcard enumeration.
The refusal observation uses the actual Resolve diagnostic. Count uses
logical admission against a known length. Neither case measures physical
work. Successful usage comes from the binding count or counted occurrences.

This selection excludes Graph G0 and variants, S1, virtual and authorised
views, managed retention and provider schedules. The existing schema-based
traversal API alone cannot supply first-class Relationships and typed
evidence for these Graph claims. Unsupported cases fail if passed to the
adapter. No full module or combined standalone qualification is implied.
