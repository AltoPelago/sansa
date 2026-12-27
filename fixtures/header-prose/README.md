# Revised query inventory

The [source](query-inventory.aeon) changes the historical reserved descriptor at `$.types.note` to `prose`. The value is still `hello trimtick`. The separate `$.types.summary` binding retains its original `prose` declaration. Both now carry `ProseLiteral` values.

With the matching TypeScript packages built under `AEON_ROOT`, run `node scripts/header-prose-inventory.mjs` from the repository root to compare all 130 events and query the two bindings after each read. Use `--write` to regenerate the tagged-node Telex 2 and Film 2 samples. Film is stored as hexadecimal text.

Keep the [published source](../query-inventory.aeon) and [historical Telex sample](../query-inventory.telex.aes) together for the pinned provider integration.
