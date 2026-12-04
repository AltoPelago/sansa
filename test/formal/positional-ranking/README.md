# Experimental standalone positional Resolve

`PositionalRank.lean` models the last filter followed by one local rank.
`bounded_eq_staged` proves that the bounded window and the reference list
produce the same ordered binding IDs and successful logical counters, or
the same first diagnostic with its limit and observed count. It checks
candidate admission, property charges and the filtered binding limit in
their existing order. The qualifying prefix supplies the initial counters
or an earlier failure. Navigation, earlier filters and capability checks
still run through the existing resolver stages.

The group window proof bounds the retained match history by the rank.
Separate lemmas cover the circular index, writes to consumed slots, the
rank output count and the final logical retained charge. The JavaScript
implementation stores one winner for a front rank and reuses each group's
consumed array slots as a ring for a back rank. It checks the entire final
filter before returning. Each group's result stays in structural order,
including repeated binding occurrences. Calls with host cancellation use
the original staged implementation and its callback checkpoints.

The Lean model uses ordered abstract candidate events after preflight.
The JavaScript checks also compare full diagnostics, original binding
identity, and host callback order, including cancellation checkpoints,
against the staged resolver. This is
functional evidence for the optimisation. Latency and retained heap still
require separate qualification. The standalone operation remains experimental.

## Verify

Use Lean 4.19.0 and Node 20 or later. From the SANSA repository root:

```sh
reference=$(mktemp -d)
git archive 953c1533e666514d3699b9a46b4b833da9bd7d1a | tar -x -C "$reference"
node test/formal/positional-ranking/verify.mjs "$(command -v lean)" "$reference"
node --test test/positional-resolve.test.js
```

The differential run invokes Lean to check the proof and compute the reference
results. It exercises both text and AST, all rank forms, duplicate and empty
groups, wraparound, competing faults, and tight logical limits. Separate JS
checks cover earlier filters, navigation guards and cancellation. The ordinary
Node test suite uses no Lean dependency.
