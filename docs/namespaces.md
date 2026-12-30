# SANSA.Namespaces

## Addressing and interpretation

Semantic addressing does not imply semantic interpretation. Opening a view
selects an addressable structure and its capabilities. A local selector
enters a space that the host explicitly exposes within that structure.

For `client @{ns=|crm|} = "Bob"`, Resolve can find Bob at `$.client` and
the convention namespace label at `$.client.@.ns` without a GP Document
interpreter. The label supplies no mount or permission. These addresses can
all coexist and select different bindings.

| Address | Requires |
| --- | --- |
| `$.crm.client` | An ordinary body member named `crm` containing a client |
| `$.client.@.ns` | A client with an exposed attribute named `ns` |
| `$.<"crm">.client` | A host-provided local space named `crm` containing a client |

A provider view admits a local space through its selection's `mounts` and
the `localSpace(binding, name)` hook. A missing mount has no fallback to
the body. Conversely, a mount needs no label. See
[Namespaces and convention namespaces](https://aeonite.org/specs/aes-namespaces-v1.html).

## Opening a view

The experimental `@altopelago/sansa/namespaces` entry point opens one read-only view for existing Resolve, Query and Graph calls. The example below counts people in an immutable, already prepared directory. It requires no storage engine or orchestrator.

```js
import { evaluateQuery } from '@altopelago/sansa';
import { openLocalView } from '@altopelago/sansa/namespaces';

const bob = Object.freeze({ address: '$.people[0]', index: 0 });
const people = Object.freeze({ name: 'people', address: '$.people', children: Object.freeze([bob]) });
const root = Object.freeze({ address: '$', children: Object.freeze([people]) });
const locations = new Map([root, people, bob].map((binding, i) =>
  [binding, { bindingId: String(i), canonicalAddress: binding.address }]));
const selection = {
  definition: { id: 'directory', version: '1' },
  exposureRef: 'public', root: { kind: 'fresh' }, mounts: {}, profiles: {},
};
const opened = await openLocalView({
  scope: { namespaceId: 'directory', snapshotId: '12', selection },
  namespace: { root },
  capabilities: ['resolve', 'query'],
  location: binding => locations.get(binding),
});

if (!opened.ok) throw new Error(opened.code);
const { view } = opened;
try {
  const result = evaluateQuery('from $.people.* select .', view.namespace);
  if (!result.ok) throw new Error('Query failed');
  console.log(result.results.length); // 1
} finally {
  await view.close();
}
```

## Local execution

`openLocalView(prepared)` uses the same immutable input as `createNamespace`.
It requests the supplied capabilities against the prepared snapshot, with
ordinary assurance. No execution object, policy callback or service is required.
For a smaller allowance pass a second argument such as `{ maxChecks: 500 }`.
The default is 100,000 activity checks shared across acquisition and navigation
until close. Depletion reports `exhausted` and leaves close available. Checks
include repeated reads of known bindings. They bound access through this
adapter. Query and Resolve limits still apply, and the application remains
responsible for work inside its own callbacks.

Use `openView(provider, request, execution)` for provider-specific accounting
and capability negotiation. Custom providers never receive the local fallback.
See the [standalone CTS runs](../conformance/standalone.md).

## Provider obligations

Use the [Semantic Values entry point](semantic-values.md) to retain scoped identities, ordered records and coverage during a read.

`createNamespace` adapts one prepared snapshot. Build the exposed tree before opening. Fix positions after filtering and map references to their intended bindings in that tree. At a scoped root, a retained canonical address can differ from the executable selector. For example, direct Bob at root `$.team` retains `$.team.bob` but is reached by `$.bob`.

Keep bindings, callbacks and values immutable for the view lifetime. The adapter preserves binding objects. Its location callback must recognise only members of this view and return their stable binding IDs and canonical logical addresses. Reject a foreign handle with `NamespaceFault('invalid-mapping')` or return no location. Never reconstruct membership from an address supplied by the caller. The wrapper checks locations lazily and remembers ID/address pairs for the life of the view. The complete identity is `(scope.namespaceId, scope.snapshotId, bindingId)`.

For a custom provider implement `open(request, execution)` using the [declarations](../src/namespaces.d.ts). Call it through `openView`. Supply the exact private source pin and independently determined logical snapshot. Opening may be asynchronous. All navigation is synchronous. The provider releases resources if opening fails. The wrapper closes a returned view on rejection and makes later close calls idempotent. Keep raw bindings and callbacks inside the trusted host.

Ordinary opening checks selection, pin, assurance and required capabilities. Capability declarations describe support. The host must independently admit operations, contextual roots, retained inputs, graph starts and disclosure. A prepared provider refuses authorised requests. A custom provider's assurance declaration requires independent host qualification. This module does not implement policy, shared semantic collections, audit or revocation. Scope checks cannot retract objects already copied out of the view.

`Execution.checkActive()` should throw `new NamespaceFault('cancelled')` or `new NamespaceFault('exhausted')` when the operation must stop. Providers must charge their own request-time work before performing it using the host schedule. Existing Query and Resolve budgets keep their existing units. No source construction cost is inferred from the number of exposed bindings.

An open failure returns `{ ok: false, code }`. During evaluation treat any thrown fault or unsuccessful evaluator result as a failure and discard partial output. Never translate denial into ordinary absence. Release detached, permitted data before closing or retain an independently authorised capture. After close, guarded navigation and location lookup fail.

## Compare the SDK and Cassette providers

From the SANSA checkout, run `node --test test/integration/namespace-provider-parity.mjs` with the sibling AEON TypeScript SDK and Cassette TypeScript builds present under `../aeon` and `../cassette`. This opt-in test uses local build outputs and Cassette’s internal snapshot API. It adds no package dependency.

The fixture prepares the visible rows before either provider compiles them. It maps each manager identity to exactly one visible person and rejects missing or ambiguous targets. The SDK supplies a typed pointer with a path. Cassette normally follows that pointer, so the adapter reads the symbolic pointer from the same pinned session and treats the evidence as a leaf. Query `follow` and one-hop Graph traversal must reach the same binding. A later database write must leave the pinned results unchanged.

Both providers support moving Eve behind Alice while Bob still comes first. If Alice precedes Bob, AEON text compilation reports `FORWARD_REFERENCE`. Cassette can install the pointer after both records exist. The suite records this difference explicitly.

These ordinary views exercise visible evidence, separate step and name permissions, and counts including people without managers. A complete directory result covers only that directory. The fixture does not qualify an authorised provider, reverse traversal, local mounts, SO enforcement or execution budgets.

## Exercise execution budgets

Run `node --test test/namespaces-budget.test.js` for local work accounting. Run `node --test test/integration/namespace-budgets.mjs` separately for the 23 candidate N16–N19 examples. The second command needs the sibling `aeonite-org/aeonite-cts/cts` directory or an `AEONITE_CTS_ROOT` pointing at an equivalent CTS root with the candidate 0.2 manifest and suite.

The test host calls `openView` and `resolveValues` on an instrumented directory. Each example checks the public outcome separately from the protected list of charges and first refused action. Resolve enforces its own identity limit. The provider shares one work balance across opening, lookup, validation, retry and fallback.

| Prepared operation | Units required for success |
| --- | --- |
| Prove Bob is unique when he appears first | 2 identity inspections |
| Open the prepared partition and look up Bob | 2 work units |
| Use the index or scan past Alice | 1 or 2 work units respectively |
| Reject a stale index and scan the pinned snapshot | 3 work units, or 4 with a retry |

The separate request-time construction test charges one unit to open, one per physical row inspected, one per visible binding built and one for lookup. Two visible rows cost six units. Three excluded rows increase that to nine. The tests stop at every possible refusal and check which source rows and values were actually read.

This construction schedule can reveal excluded work through exhaustion. An authorised host requiring equivalent outcomes across hidden changes must use a suitable prepared partition or uniformly decline the operation. These tests exercise an ordinary fixture provider. They do not establish execution guarantees for the SDK, Cassette or SO.

## Qualify the SDK and Cassette budget adapters

Run `node --test test/integration/namespace-provider-budgets.mjs` from the SANSA checkout with the same sibling builds and candidate CTS root described above. This opt-in command runs the 23 N16–N19 cases independently for each adapter. Five additional tests per adapter cover request-time construction, a concurrent revision change, a matching refreshed index, refusals before index or revision reads and wider inputs.

The host prepares a dense list and a map from structural identity to list position. It exposes that list under `$.people` for identity inspection and named members such as `$.bob` for work schedules. The SDK adapter reads a position from the prepared child array. The Cassette adapter uses positional reads in a pinned session and checks that no snapshot remains open. Both check the native identity at the selected position. The tests compare the actual positions read with the charged actions, including on failure.

- **N16** delays the native row read until Resolve permits an identity inspection. Pulling a candidate address alone does not read that row.
- **N17** charges opening before acquisition and uses the same pool for lookup. Unsupported plans decline before compilation or acquisition.
- **N18** compares a host index with an ordered scan. With one unit, the index reaches Bob at the end of an 8- or 64-row list. The scan reads just the first row.
- **N19** uses fixture revision labels for the host index. A mismatched refresh falls back to the pinned scan. A matching refresh permits the indexed lookup. A separate test replaces the SDK namespace or commits a Cassette write after acquisition and checks that the acquired read still returns Bob.

The construction schedule adds one unit for compiling the admitted rows and building the host index. This raises the two-row boundary to seven units, or ten with three excluded rows. Compilation is a single logical action regardless of input size.

These results apply to the tested ordinary adapters. The host owns the index and retry policy. The checks do not bound engine CPU, allocation, database page reads or the work inside a compilation. They do not qualify unrestricted SDK or Cassette enumeration, a native database retry policy, or authorised SO use.
