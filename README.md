# SANSA

The [header and prose candidate](docs/header-prose.md) adds opt-in complete AES queries, literal-preserving instructions, and validation before mutation. The JavaScript candidate requires matching AEON Core and AES builds.

The experimental [SANSA.Namespaces module](docs/namespaces.md) opens read-only views for Resolve, Query and one-hop Graph traversal.
The experimental [SANSA.Semantic-Values module](docs/semantic-values.md) preserves binding identity, occurrence order and coverage when reading an open view.

Shared Semantic Address NameSpace Abstraction (SANSA) address, resolve, query, instruction, and mutation-planning model.

This package is the first implementation package for SANSA Address, SANSA Resolve, and SANSA.Query, with experimental SANSA.Instruction parsing/lowering and an experimental structured-plan API for SANSA.Mutate. It parses and renders SANSA address expressions, resolves those expressions against a host-supplied namespace adapter, parses the SANSA.Query clause and expression surfaces, and evaluates a bounded query subset over host-neutral bindings. It also exposes the Shared AEON Value Semantics minimum consumer contract used by Query for concrete value predicates, equality, ordering behavior, and string profile hooks. The experimental Instruction API parses human-authored change intents, lowers them into structured Mutate requests, and can bridge into mutation planning. The experimental Mutate API plans exact create, replace, remove, insert, and same-container move operations, preserves datatype/kind value intent, enforces operation/precondition/value budgets, validates target-surface representability through a separate post-plan API, and applies plans only through host-supplied mutation hooks. It does not inspect host values directly beyond host-exposed binding metadata, apply host-specific authorization, provide transactions, decide schema legality, or assign semantics to qualifiers.

Implementation capability metadata is recorded in [docs/capabilities.json](docs/capabilities.json). The package currently advertises `AEON.ValueSemantics`, `SANSA.Addressing`, `SANSA.Resolve`, `SANSA.Query`, Query budget controls, the experimental `validation` Query policy, experimental `SANSA.Transform` library extensions for `objectFrom` and `fieldsFrom`, experimental `SANSA.Instruction` parse/lower/plan bridging, an experimental `SANSA.Mutate` plan API, and the workbench-only experimental `sansa.mutate.policy.planFilter` slice.

CTS snapshot claims are recorded in [conformance/cts-claims.json](conformance/cts-claims.json).

## 0.15 stable release

SANSA 0.15.0 is published on npm and as the Rust runtime crate, retaining the
accepted RC3 scope: read-only child identities, capable-provider property
Resolve/direct Query, ordinary empty keys, Unicode fixes and bounded JavaScript
wildcard expansion. Exact stable registry artifacts, signatures/source provenance
and clean consumers are verified. Read the
[migration and support boundaries](docs/migration-0.15.0.md) before upgrading.
Coordinated AEON stable publication and downstream adoption remain separate;
select an explicitly compatible provider graph. Newline warnings/local positions
remain deferred to tentative AEON 0.17.1. Experimental APIs and snapshot claims
retain their separate status; a stable package does not promote those profiles.


The experimental JavaScript [Aeonic comparison entry points](docs/aeonic-comparison.md)
implement frozen comparison snapshot 0.1's baseline through
`evaluateAeonicComparison` and `evaluateAeonicComparisonText`. They return
symbolic outcomes and staged fail-closed diagnostics, with a separate
[comparison claim](conformance/aeonic-comparison-claims.json). Historical
value-semantics profiles and Query behavior retain their existing contracts.

The separate experimental JavaScript [Aeonic arithmetic API](docs/aeonic-arithmetic.md)
adds exact finite-number operations and explicit materialization against arithmetic
snapshot 0.1. It returns exact value/history bundles and fail-closed diagnostics.

The separately selected [rational arithmetic API](docs/aeonic-rational-arithmetic.md)
adds exact division, rational chaining, seven explicit quantization modes and
snapshot 0.2 conformance. Finite/rational convenience helpers can calculate and
materialize in one call with explicit policies and per-step metadata. Try the
linked [arithmetic playground](tools/playground/arithmetic.html) from the source
playground. These are experimental JavaScript APIs; Query and Rust retain their
own capability boundaries.

The separately selected [civil-date API](docs/aeonic-temporal-civil-date.md) adds
`evaluateAeonicTemporal` and `evaluateAeonicTemporalText` against frozen snapshot
0.1. Exact date-range bundles preserve origin and clamping history for chaining;
Relations and Calendar are independently complete capabilities. The source
playground includes twelve civil-date examples and explicit bundle continuations.
These are experimental JavaScript APIs; Query's temporal completion-set relations,
Rust and timezone/WTC resolution keep their separate boundaries.

The standalone [civil date-time API](docs/aeonic-temporal-civil-datetime.md)
adds `evaluateAeonicCivilDateTime` and `evaluateAeonicCivilDateTimeText` against
frozen snapshot 0.1. Exact point/interval sets preserve excluded endpoints, both
origins and clamping/approximation histories. Independently complete Relations
and Arithmetic cover symbolic relations, calendar/clock shifts, complete-form
stepping and exact materialization. Try **Civil date-times** in the value
operations playground. Explicit profile selection is required; this adds no
Query/Rust integration, timezone resolution or package release.


The standalone [known-offset coordinate arithmetic API](docs/aeonic-temporal-known-offset-arithmetic.md)
adds exact frame-preserving shifts and singleton differences against snapshot 0.1.
Differences return reusable exact Number/history bundles. The **Offset arithmetic**
playground lane supports numerical and temporal continuation; offset conversion
remains an explicit operation in its own lane. Query and Rust are unchanged.

The standalone [known-offset API](docs/aeonic-temporal-known-offset.md) adds
explicit offset conversion and symbolic exact-set relations against snapshot 0.1.
The Value operations playground preserves current/original frames and history
through returned-bundle continuations. This coordinate profile makes no physical
UTC or timezone-resolution claim.

The standalone [date-anchoring API](docs/aeonic-temporal-civil-anchor.md) adds
`evaluateAeonicCivilAnchor` and `evaluateAeonicCivilAnchorText` against frozen
anchoring snapshot 0.1. It translates signed clock day carry onto one exact date,
returning a date-time bundle with both origins and histories preserved. The Value
operations playground includes Date anchoring and explicit cross-lane continuation.

The standalone [civil-clock API](docs/aeonic-temporal-civil-clock.md) adds
`evaluateAeonicCivilClock` and `evaluateAeonicCivilClockText` against frozen
snapshot 0.1. Signed relative days and exact point/interval sets survive midnight
and chaining, with symbolic relations and approximation history. Try **Civil
clocks** in the value operations playground. Explicit profile/clock selectors
control stepping and materialization; no date or timezone is supplied.


Use the [string API](docs/aeonic-string.md) at `@altopelago/sansa/string` for scalar length, indexing, slicing, concatenation, literal search and trimming. Choose **Strings** in the local playground.

Use [exact elapsed output](docs/aeonic-temporal-wtc-elapsed.md#exact-elapsed-output) to format a verified instant as local or UTC-anchored WTC.

The [elapsed API](docs/aeonic-temporal-wtc-elapsed.md) shifts a resolved instant
by exact SI seconds or subtracts instants across zones. It requires pinned
time data. Try **A 23-hour calendar day** in the WTC playground.

The [civil-day API](docs/aeonic-temporal-wtc-civil-day.md) shifts a complete
named-zone claim without a timezone lookup. Try **Shift into a gap** and
**Assess derived claim** to resolve the resulting wall time separately.

The [Sun-dial WTC API](docs/aeonic-temporal-wtc.md) resolves named-zone claims,
materializes confirmed gaps and exports explicit targets. Try **WTC shifts and resolution**
in the playground with a synthetic authority.

The standalone [known-offset materialization API](docs/aeonic-temporal-known-offset-materialization.md)
selects an exact AEON date-time literal while retaining the complete bundle,
current offset spelling, origins and histories. Explicit date/clock selectors
must match the whole extent; conversion is a separate operation. The Value
operations playground supports materialization and full-bundle continuations.

## Current Scope

- root selectors: `$`, `?`
- member selectors: `.name`, `.["quoted.name"]`
- positional selectors: `[0]`, `[2..5]`, `[2..]`, `[..5]`
- parent selector: `.^`
- attribute address-space selector: `.@`
- local address-space selector: `.<"namespace">`
- expansion selectors: `.*`, `.**`
- filters: `#type`, `%kind`
- name pattern selector: `.("pattern")`
- qualified address literals with top-level qualifier unions
- structural resolve over host bindings with exact selectors, parent traversal, position ranges, expansion selectors, name patterns, semantic type filters, and representation kind filters
- deterministic preorder descendant expansion with explicit attribute and local address-space traversal
- SANSA.Query parsing for `from`, `where`, `order by`, `offset`, `limit`, and `select`
- query comment stripping, clause-order validation, and canonical query rendering
- SANSA.Query expression parsing for resolution expressions, literals, comparisons, Boolean operators, membership, cardinality operators, function-call shape, and projection shape
- SANSA.Query evaluation for `from`, Boolean `where`, `order by`, `offset`, `limit`, and `select` over literals, resolution expressions, comparisons, Boolean operators, membership, cardinality predicates, built-in string functions, function-like operators, and projection expressions
- experimental SANSA.Mutate structured planning for exact `create`, `replace`, `remove`, ordered `insert`, and same-container `move`
- experimental SANSA.Mutate value-intent preservation and operation, precondition, and value budgets
- experimental SANSA.Mutate target-surface validation for AEON, JSON-compatible, Telex scalar replacement, and custom target representability checks
- experimental workbench-only SANSA.Mutate policy plan filter for trusted consumer authorization tests
- experimental mutation apply through explicit host mutation hooks with stale-target checks
- experimental SANSA.Instruction parsing, candidate-relative lowering, and mutation-planner bridging for conservative mutation verbs

Host implementations decide which qualifier surface they accept. This parser accepts the SANSA qualifier grammar and preserves it structurally.

Host implementations also decide which address spaces they expose during resolution. Attribute and local address-space traversal are entered explicitly with `.@` and `.<"namespace">`. They fail explicitly unless the host exposes those capabilities through the resolve namespace adapter or binding model.

Resolve returns ordered Binding Sets. Supported selectors that miss on one branch contribute no bindings for that branch; unsupported or forbidden operations fail explicitly. The resolver preserves duplicate traversal occurrences and does not deduplicate by address. Parent traversal from the effective resolution root resolves empty by default, but callers can request stricter policy diagnostics with `failOnParentFromEffectiveRoot: true` or forbid parent traversal entirely with `parentTraversal: "forbid"`.

Name patterns use `?` for one Unicode code point and `*` for zero or more Unicode code points. Within the decoded pattern payload, `\?`, `\*`, and `\\` match literal question mark, asterisk, and backslash characters respectively.

The current API and AST contract is documented in [docs/api-contract.md](docs/api-contract.md).

The CTS runner covers address parsing, resolve behavior, query parsing, and query evaluation:

```bash
npm run cts
npm run cts:value-semantics
npm run cts:resolve
npm run cts:query
npm run cts:query:experimental
npm run cts:instruction
npm run cts:mutate
```

The default Query CTS lane runs core conformance and skips experimental extension cases. `cts:query:experimental` includes experimental extension coverage.
The value-semantics runner targets the mutable `value-semantics-cts-v1-snapshot-0.2` development manifest, including the explicit same-base and cross-base radix numeric profiles. Pass `--cts <manifest>` to run an older compatibility target explicitly.
The Instruction and Mutate CTS lanes are experimental and are not included in `npm run cts` while SANSA.Instruction and SANSA.Mutate remain proposal-stage. The Mutate lane includes structured planning, apply, target-surface, and experimental policy plan-filter cases.

## Source playground

Property selectors have opt-in read-only Resolve and direct Query support
in the JavaScript/TypeScript and Rust cores. Hosts must implement the authoritative
facet. Current-row `.&key("x")` retains its originating scope; explicit `?` starts
a boundary at the row. Mutation and literal activation remain closed. See the [provider/host support matrix](docs/property-selector-support.md) and [implementation limits](docs/property-resolve-implementation.md).

Run the website-derived playground directly against this checkout's SANSA source:

```bash
npm run playground -- --aeon-root /path/to/aeon
```

Open `http://127.0.0.1:4174/tools/playground/`. A matching, built AEON checkout
provides the document runtime and SDK adapter; sibling checkouts are detected
automatically. No SANSA bundle, package release or PHP server is needed. Edit
`src/index.js` and reload to test changes. See [playground setup and scope](tools/playground/README.md).

Child identities are also admitted explicitly in read-only Query sources and
address expressions. For example, `from $.items.\first\` followed by
`select .\label\` returns the original bindings with structural candidate/value
paths. `resolve.maxIdentityInspections` is shared across the entire Query call.
Dynamic identity activation requires its own explicit constrained policy;
references, Instruction, mutation and SO retain their separate boundaries. See [candidate semantics](docs/child-identity-candidate.md).

## Query Tool

The package includes a standalone query tool for exercising SANSA.Query against
AEON source, portable Telex AES, reader-only Film AES, or a host-neutral JSON
namespace fixture:

```bash
npm run query -- --query 'from $.inventory.items.* where contains(.sku, "B") select .sku'
```

The default CLI fixture is [fixtures/query-inventory.json](fixtures/query-inventory.json),
which keeps `sansa-query` self-contained after package install. `.aeon` fixture
support is optional and uses an AEON TypeScript Core runtime when one is
available. `.telex.aes` fixture support uses the optional
`@altopelago/aeon-aes` runtime and projects complete portable records directly
into a SANSA namespace without rebuilding an AEON parser AST.
`.film.aes` fixtures use the same portable-record namespace after complete Film
and AES validation. Film support is query-only; SANSA does not expose a Film
mutation target or writer.

Namespace adapters may optionally expose
`structurallyEqual(leftBinding, rightBinding)`. SANSA uses this hook only for
`==` and `!=` between one binding on each side when both bindings are
containers of the same representation kind. A Boolean result is authoritative;
returning `undefined`, or omitting the hook, retains SANSA's generic structural
materialization and comparison. The hook receives the active value-semantics
profile and must decline profiles it cannot implement. This lets retained
binary document models compare native container handles without making their
storage topology part of SANSA.Query.

The CLI adapters do not expose the property facet: property expressions can parse,
but evaluation returns `SANSA_RESOLVE_UNSUPPORTED_PROPERTY_SCOPE`. Use a capable
SDK namespace or the [source playground](#source-playground) for property evaluation.
See the [host boundaries](docs/property-selector-support.md#hosts-are-separate-entry-points).

For browser-based technical testing, run the Query Workbench:

```bash
npm run query:web
```

Then open `http://127.0.0.1:4173/tools/query-web/`.

The same local server also exposes the experimental Mutate Workbench:

```bash
npm run mutate:web
```

Then open `http://127.0.0.1:4173/tools/mutate-web/`.

The Mutate Workbench accepts AEON source or complete portable Telex AES plus either structured mutation-request JSON or
proposal-stage SANSA Instruction source, then uses the same plan/apply preview
surface. It also includes an experimental target selector so planned mutations
can be checked against AEON, JSON-compatible, or Telex representation surfaces before
apply/render. JSON responses include `targetProfile` metadata that names the
selected representability boundary. Its phase model is intentionally explicit: parse Instruction
source when present, lower to exact structured mutation operations, plan through
SANSA.Mutate, run optional consumer policy, run optional target-surface
validation, then preview or apply through host mutation hooks.
Telex apply currently supports replacement of existing scalar events only. It
re-emits a complete Telex stream without reconstructing AEON source, preserves
event order, path, structural identity, datatype components, and separate
attribute events, and clears stale `origin`/`span` coordinates on the changed
event. Structural operations remain explicit target-surface failures until a
portable path-rewrite contract is defined.
The optional policy panel is a workbench-only prototype of the experimental
`sansa.mutate.policy.planFilter` slice for trusted consumer authorization tests;
its current boundary is documented in
[docs/mutate-policy.md](docs/mutate-policy.md).

Both the CLI and browser workbench can select an explicit query value-semantics
profile, such as the default codepoint profile, the Natural ASCII numeric-region
profile, the French locale profile, the explicit same-base `radix-numeric`
profile, or the exact `radix-numeric-cross-base` profile, to test comparison,
ordering, and case-mapping behavior under different consumer contexts.
Radix representation scale is independently available through
`radixScale(value)` in queries and `radixScaleOf(payload, base?)` in the API;
for example, `%19.9900` has scale 4 even when a numeric profile treats it as
equal to `%19.99`.
Conservative temporal completion-set relations are available through
`temporalRelation(left, right)` in queries and `compareTemporalClaims(left,
right)` in the API. Date literals may use year (`2026-`), month (`2026-07`),
or day (`2026-07-25`) granularity; coarser forms contain compatible finer
forms under those completion-set semantics.

Full CLI, workbench, Query semantics, and recipe details live in
[docs/query-tool.md](docs/query-tool.md).

Library use of Query `path(...)` requires explicit dynamic-address authority.
Use `addressActivation: "trusted"` only when the caller already controls the
query, Address values, and exposed namespace. Cross-boundary consumers should
provide constrained structural roots, selector capabilities, and result bounds;
reading an Address value does not authorize resolving it. Child identities require
the explicit constrained `childIdentity` feature and [scope checks](docs/child-identity-activation.md); trusted mode does not enable them.

## Instruction Tool

The package includes an experimental instruction tool for exercising
SANSA.Instruction parse, lower, and plan behavior:

```bash
npm run instruction -- --mode parse --instruction 'replace $.inventory.items[1].qty with :int32 10'
npm run instruction -- --mode lower --instruction $'from $.inventory.items.*\nwhere .sku == "B-200"\nreplace .qty with :int32, 10'
npm run instruction -- --mode plan --instruction $'because "manual correction"\nby "Bob"\nfrom $.inventory.items.*\nwhere .sku == "B-200"\nreplace .qty with :int32, 10'
```

The default fixture is [fixtures/query-inventory.json](fixtures/query-inventory.json).
Instruction `because` and `by` clauses are preserved as claimed source
provenance only; authorization, actor identity, and audit evidence remain host
responsibilities.
Full details live in [docs/instruction-tool.md](docs/instruction-tool.md).

## Release Notes

Release history lives in [CHANGELOG.md](CHANGELOG.md).
The [release process](RELEASING.md) uses betas while work lands and RCs after
scope completion, coordinated through the shared AEON 0.17.0 checklist.

## API

```js
import {
  evaluateQuery,
  evaluateValueSemanticsOperation,
  applyMutationPlan,
  lowerInstruction,
  parseAddress,
  parseInstruction,
  planInstruction,
  planMutation,
  parseQuery,
  parseQueryExpression,
  renderAddress,
  resolveAddress,
  validateMutationPlanTarget
} from "@altopelago/sansa";

const result = parseAddress('$.inventory:csv[","]');

if (result.ok) {
  console.log(result.address.canonical);
  console.log(renderAddress(result.address));
}

const root = {
  address: "$",
  children: [
    {
      name: "inventory",
      address: "$.inventory",
      children: [
        { name: "sku", address: "$.inventory.sku", semanticType: "string", representationKind: "string" }
      ]
    }
  ]
};

const resolved = resolveAddress("$.inventory.*#string", { root });

if (resolved.ok) {
  console.log(resolved.bindings.map((binding) => binding.address));
}

const query = parseQuery('from $.inventory.items.*\nwhere .qty >= 1\nselect .sku');

if (query.ok) {
  console.log(query.query.canonical);
}

const expression = parseQueryExpression('any(.roles.* == "admin")');

if (expression.ok) {
  console.log(expression.expression.type);
}

const evaluated = evaluateQuery('from $.inventory.items.*\nselect .sku', { root });

if (evaluated.ok) {
  console.log(evaluated.results.length);
  console.log(evaluated.results[0]?.address);
}

const ordinary = evaluateValueSemanticsOperation("isValue", {
  value: { category: "finiteNumber", value: "42" }
});

if (ordinary.ok) {
  console.log(ordinary.value);
}

const mutation = planMutation({ op: "replace", target: "$.inventory.sku", value: "B-200" }, {
  root,
  mutate: {
    replace(target, value) {
      target.value = value;
      return { binding: target };
    }
  }
});

if (mutation.ok) {
  const targetSurface = validateMutationPlanTarget(mutation.plan, "aeon");

  if (targetSurface.ok) {
    const applied = applyMutationPlan(mutation.plan, {
      root,
      mutate: {
        replace(target, value) {
          target.value = value;
          return { binding: target };
        }
      }
    });
    console.log(applied.ok);
  }
}

const instructionPlan = planInstruction(
  'replace $.inventory.sku with "B-200"',
  { root }
);

if (instructionPlan.ok) {
  console.log(instructionPlan.plan.operations.length);
}
```

Each query result carries the source candidate `address` when the namespace exposes one. The projected selection or object lives in `result.value`.
