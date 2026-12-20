# Portable Sun-dial WTC binding

This binding adopts the owning unpublished [WTC snapshot 0.1](https://github.com/aeonite-org/aeonite-specs/blob/d7dedce48917235132886970e1787db5b6512fac/resources/aeonic-operations/v1/snapshots/0.1/aeonic-temporal-wtc-v1.aeon). Resolution, Gap Materialization and Export are independently selectable complete capabilities. The [source-bound qualification](../conformance/aeonic-wtc-claims.json) binds exact reviewed source, immutable inputs and genuine native executions. Raw protocol/replay reports do not establish this qualification automatically. The Node ESM subpath is separate from Query, the root parser and Rust.

## JavaScript

Import `@altopelago/sansa/temporal-wtc` on Node 20+. Provision authority explicitly before evaluating operations:

```js
import { readFileSync } from 'node:fs';
import { createWtcTransitionAuthority, createWtcContext } from '@altopelago/sansa/temporal-wtc';
const authority = createWtcTransitionAuthority({
  artifact: readFileSync('src/wtc/demo-authority.json'),
  expectedDigest: 'b59138db9ab45dab1e0d666fec85085c9a2a5b5242b363ecf9771f16d85ec017',
});
const context = createWtcContext({ authority });
const resolved = context.evaluate({
  binding: 'aeonic.operations.temporal.wtc.v1',
  profile: 'aeon.wtc.zone-resolution.v1', operation: 'resolve',
  input: { claim: { datatype: 'wtc', text: '2024-01-01T10:00:00&Test/Constant' } },
});
const exported = context.evaluate({
  binding: 'aeonic.operations.temporal.wtc.v1',
  profile: 'aeon.wtc.zone-resolution.v1', operation: 'export',
  input: { assessment: resolved.result.assessment },
  outputPolicy: { mode: 'resolved-wtc', spelling: 'canonical', fractionScale: 'minimal' },
  permittedLosses: [],
}, { assessmentHandle: resolved.assessmentHandle });
console.log(exported.result.target.text);
```

`evaluateWtcText`/`context.evaluateText` preserve raw byte accounting and reject duplicate members. `evaluateWtcStructuredJson`/`context.evaluate` inspect plain records and dense arrays without invoking getters or serialization hooks. Shared graph occurrences count logically, with memoized summaries. Foreign ordinary JavaScript arrays are supported. Proxies are outside the plain-data guarantee. Runtime own-key inspection can allocate host descriptor/key lists for detecting prohibited hidden members; logical guards do not bound all engine allocations.

`evaluateWtcAsync`, `evaluateWtcTextAsync` and `context.evaluateAsync` use the same state machine and accounting. Async providers/verifiers require asynchronous evaluation. Host options `cancelled(phase)`, absolute monotonic `deadline`, and optional `now(phase)` support cancellation/deadline checkpoints before and after callbacks and before publication. Both controls are supported in the exposed execution styles. Blocking callbacks are not forcibly interrupted. Unexpected callback exceptions become bounded failures; no message or arbitrary payload is echoed.

## Authority and trust

`createWtcTransitionAuthority` verify supplied bytes against a separately trusted SHA-256 digest, validate a finite transition table, and build an immutable provider. The table has `kind` (`transition-table` or explicitly synthetic), `profile`, `provider`, `release`, half-open `coverage`, and `zones`. A zone has exact `initialOffsetSeconds` text and strictly increasing `{instant, offsetSeconds}` transitions, or an explicit `link`. Provisioning controls bound artifact bytes, zone/transition counts and offset characters. This is an explicit table format, not a TZif parser or automatic IANA downloader.

`registerWtcAuthority` register a trusted external logical-query provider: `pin`, `query`, a provisioning `verify` callback, explicit zone index and aliases, stable producer `identity`, and `execution` (`sync`/`async`). Its query requests/responses use the owning closed schema. Registration is privileged application configuration; it does not make arbitrary caller-supplied JSON authoritative. External verification must establish the configured producer and semantic scope independently. No operation chooses host timezone data, downloads a release or falls back to another provider.

The bundled demonstration table is synthetic, not an IANA release. Applications must provision their chosen real authority or register an appropriate external provider.

Contexts bind immutable authority/coverage, producer settings, clock interpretation and assessment defaults. Use `coverage` only to narrow verified coverage; a change creates a new context. `policies` defaults are `conflictAuthority: reject`, `disambiguation: preserve`, `gapPolicy: preserveClaim`; `clockInterpretation` defaults to `directUTC`. Other explicit clock realizations produce profile rejection. Logical resolve policies can override conflict/overlap choices without rewriting an existing assessment.

A `createWtcTrustStore` explicitly grants/revokes opaque producers. Share a store or grant the source context's `.producer` for compatible cross-context reuse. Compatible native handles reuse assessments without repeating completed resolution or external verification. Changed bindings require `allowReassess`; otherwise return `assessment_context_mismatch`. Set `assessmentSourceAvailable: false` / `assessment_source_available=False` to disable a local reassessment source for consumers.

Unrecognized portable records require explicitly configured `verifyAssessment`/`verifyReceipt` callbacks. They return closed `{accepted, evidence}` records. The callbacks must bind the expected producer, authority, context and exact complete record through trusted native registration. A materialization is verified in full, not only through its nested assessment. Null Export additionally requires a matching receipt or distinct trusted receipt verification. Neither reassessment nor an assessment handle grants null authorization. Returned data still passes canonicality, internal consistency and current resource checks before issuing handles.

## Output and resource boundaries

Every operation returns an assessment, explicitly produced target, or failure. Failures publish no new value, handle or receipt. Gap materialization is explicit: `preserveClaim`, `reject`, `null`, `previousValid` or `nextValid`. Null requires `nullType` and a valid Core custom `reason`; boundary movement requires `fractionScale` text `0`–`9`.

Export chooses one explicit mode: `preserve`, `resolved-wtc`, `omit-offset`, `omit-zone`, `omit-provenance`, or previously authorized `preserve-null`. Fresh `permittedLosses` are empty by default and never inherited from context or prior output. The allowed names are `authoredOffset`, `authoredZone`, `authorityProvenance`. Fractions remain exact; nonzero truncation is refused. Returned assessment and original claim remain distinct from the outbound target.

Resource defaults are in `src/wtc/wtc-resource-defaults.json`. Context `capacity` and `resourceLimits` are independent from semantic compatibility. Trusted per-call overrides must fit the declared capacity; null, booleans and unknown dimensions are invalid configuration. Defaults must also fit the selected capacity. Default capacity equals the finite defaults. Optional depth capacity is at most 256. Other dimensions accept exact nonnegative native integers through 2147483647; raising them is explicit trusted configuration.

Per-operation counters separate logical authority/verification work from actual callbacks. Native cache reuse can suppress provider callbacks while retaining logical charges and current response guards. Limits include request bytes/depth/nodes/text, consumed assessment size, response/candidate totals, verification input/response totals and complete output bytes. Failure reporting has the separate fixed 4096-byte reserve. None of these allowances bounds arbitrary callback CPU, memory/network use or provisioning; they are not an OS sandbox.

## Playground and conformance

Run `npm run playground`, then follow **WTC resolution**. The dedicated page shows the synthetic authority pin, exact assessments/targets, operation work and native-state observations. Up to eight steps replay in a fresh browser worker for each run; the steps reuse actual native state within that run. The browser can select an earlier state but cannot register trusted providers, import verifiers or manufacture authorization. A typed-null chain first executes real explicit Gap Materialization. Failures and byte limits remain visible.

Set AEONITE_CTS_ROOT to the pinned CTS checkout’s cts directory and AEONITE_WTC_SPECS_ROOT
to the Specs checkout. Use the commits in the claim and install the CTS runner requirements
from runners/requirements-aeonic-operations.txt. Run npm run cts:aeonic-wtc for frozen 0.1.
Append -- --next for mutable development inputs.

The engine, tests, adapter and playground are adapted from AltoPelago/aeonic
80694374b8d8429c30ee185d0a4366561224367f under the [MIT license](../src/wtc/LICENSE).
The frozen contract schema and resource defaults come from aeonite-org/aeonite-specs
d7dedce48917235132886970e1787db5b6512fac under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
The synthetic fixture and transport schema match aeonite-org/aeonite-cts
41e445b3ac75ea6582b9b2d2694e4d2946190def.
