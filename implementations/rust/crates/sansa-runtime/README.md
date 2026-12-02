# AltoPelago SANSA Runtime

`altopelago-sansa-runtime` is the host-neutral Rust implementation of SANSA.
The Rust library is imported as `sansa_runtime`.

The current release implements and directly exercises these pinned stable CTS
lanes:

- `SANSA.Addressing`
- `SANSA.Resolve`
- `SANSA.Query`
- the `AEON.ValueSemantics` minimum-consumer contract

The Rust Query surface parses the stable clause and expression grammar and
evaluates the complete stable core lane: 57 parser cases and 169 evaluator
cases. It preserves opaque host binding handles, typed scalar families,
binding sets, ordered derived-object fields, deterministic ordering,
short-circuit behavior, phase-specific budgets, and constrained dynamic
address activation. Experimental Transform cases remain excluded.

Resolve operates on opaque `Clone + Eq` binding handles through the `Namespace`
trait, so hosts retain their own document representation. The runtime does not
use JSON as its semantic model.

Temporal source and target values follow Core's year/month/day ticks, second
`60`, arbitrary fractional precision and opaque WTC contexts, not GP/schema
bounds. Clock-bearing reduced dates remain literal values; the conservative
temporal relation helper currently reports their disjoint daily completion
sets as `incomparable`. AEON target validation separately enforces reserved
`base64` decodability and fails closed on prose/trimtick payloads that cannot
survive gutter normalization. Opaque encoding families and ordinary strings
are not narrowed by those datatype-specific checks.

```rust
use sansa_runtime::address::parse_address;
use sansa_runtime::query::parse_query;

let address = parse_address("$.inventory.items[0]").expect("address parses");
assert_eq!(address.canonical, "$.inventory.items[0]");

let query = parse_query("from $.inventory.items.*\nselect .sku").expect("query parses");
assert_eq!(query.canonical, "from $.inventory.items.*\nselect .sku");

```

The proposal-stage Rust Addressing API can parse and render local ranks:

```rust
use sansa_runtime::address::{parse_positional_address, render_positional_address};

let address = parse_positional_address("$.inventory.items.*&fromLast(1)")
    .expect("positional address parses");
assert_eq!(render_positional_address(&address), "$.inventory.items.*&last");
assert!(!address.is_exact());
```

The returned `PositionalAddress` exposes validated, read-only steps and canonical
qualifier text.

The experimental `positional_resolve` module accepts local ranks in standalone
read-only Resolve. Use `resolve_positional_address` for source or
`resolve_parsed_positional_address` for a validated positional address. Implement
`PositionalNamespace` to provide ordered traversal. Its snapshot can borrow
existing storage and supply a bounded child cursor plus optional direct member
and position lookups. Ranked Resolve checks candidate, group, live buffer,
binding, and property allowances and accepts a cooperative cancellation callback.
Cursor cleanup uses Rust drop. Legacy Resolve and Query keep using `Address` and
reject local ranks.

Hosts implement `resolve::Namespace` over their own opaque binding handles,
including the defaulted value and canonical-address hooks consumed by
`evaluate::evaluate_query`.

See the [SANSA repository](https://github.com/AltoPelago/sansa) for contracts,
conformance details, and the JavaScript implementation.

The repository conformance harness is opt-in for registry consumers because it
requires an authoritative `aeonite-cts` checkout. Set `AEONITE_CTS_ROOT` to its
`cts` directory and run `cargo test --features cts`.

The crate also contains a proposal-stage, side-effect-free SANSA.Mutate planner.
`mutate::plan_mutation` directly passes all 28 cases assigned to the pinned
experimental plan surface while retaining opaque host bindings in an immutable,
current-process plan. Targets and precondition addresses share one configurable
position-index ceiling and preserve non-portability warnings; precondition
resolution also uses a finite binding ceiling.

`mutate_target::validate_mutation_plan_target` validates an immutable plan
against the experimental AEON or JSON representability surface and passes all
36 target-validation cases in the pinned snapshot. Custom hosts can implement
`MutationTargetValidator` without changing planning semantics. Planned targets
retain the host representation kind observed during resolution so post-plan
validation does not need to reread a potentially changed namespace. Validation
does not enforce schema or policy and does not apply operations; apply and
policy remain explicitly `NotImplemented`.
