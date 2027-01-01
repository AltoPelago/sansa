# Releasing SANSA

## 0.18.0-rc.1 JavaScript staging

Pack the npm candidate from this checkout. Run `npm run version:check`
and `npm pack --json`, then install the tarball in a fresh project with
scripts disabled. Check each export and its type declaration, the CLI bins
and the absence of runtime imports from the AEON workspace. The lexer and
highlight packages are development dependencies.

Use this exact npm version in the AEON parser, AEOS, SDK and Tonic. Test
`createHeaderProseConsumer` with the matching Core and AES packages once
those builds are available. The earlier implementation claims in
`conformance/cts-claims.json` stay attributed to 0.17.0. The shared version
setter also advances Rust source metadata. This step stages no Rust release
and downstream Rust consumers retain the published 0.17.0 runtime.

## 0.16.0 stable preparation

The exact 0.16.0-rc.1 registry release qualified the revised node model.
Stable preparation retains the frozen CTS selections, experimental claim
status and compatibility boundaries. After independent review and merge,
create signed tags from checked main. Publish a stable GitHub Release
for `v0.16.0` to trigger npm publication and push `rust/v0.16.0` for
Cargo. Verify the exact stable artifacts in clean registry consumers
before downstream adoption.

## 0.16.0-rc.1 candidate preparation

The npm and Rust candidates cover navigation over the revised node model.
Migrate legacy paths by removing the extra node-head index and switch
`&headTag` expressions to `&tag` in namespaces with intrinsic tag support.
For example, `$.tag[0]` resolves directly to the first content child.
`&key` continues to identify ordinary members.

CI and both publication workflows run the five structural Resolve cases in
`sansa-node-model-revision-cts-v1-snapshot-0.2` at CTS revision
`62f077d40f4658b1870e2bec3b1bdc078d9bc829`. This experimental
snapshot covers indexed children, wildcard order, the old path and attribute
scopes. Property selectors retain their separate opt-in support requirements.

After review and merge, use the protected npm prerelease workflow for
`v0.16.0-rc.1` and the signed Rust tag workflow for `rust/v0.16.0-rc.1`.
Verify exact registry artifacts in clean consumers before downstream adoption.

## 0.15.0 stable publication

SANSA 0.15.0 is published from checked main
`56381b7cfe57c188b43dcabbf74bcfec0144fa9e`, whose complete tree equals independently
reviewed preparation `94790518a1229635ddc1d0081d2a1871b5e9e9c9`. Signed
`v0.15.0` and `rust/v0.15.0` tags verify locally/on GitHub. The
[npm publication](https://github.com/AltoPelago/sansa/actions/runs/45409410967)
and [Rust publication/consumer](https://github.com/AltoPelago/sansa/actions/runs/45409307527)
pass. Actual stable archive/source/metadata checks, official npm
signature/attestation verification and fresh exact npm/Rust consumers pass.
`latest` is 0.15.0; `next` retains 0.15.0-rc.3. Existing immutable RCs stay intact.

This releases the selected package scope, not new experimental-profile or CTS
claims. Coordinated AEON stable artifacts and downstream adoption are separate.
Production deployment remains held; existing budgets and narrow identity
qualification limits are unchanged. Newline/local positions stay deferred to
tentative AEON 0.17.1. See [migration](docs/migration-0.15.0.md) and the
[shared publication plan](https://github.com/AltoPelago/roadmap/blob/main/aeon/work-in-progress/release-0.17.0-publication.md).

The current setter owns package/capability/Rust workspace metadata. Review the
matching CTS implementation_version and Cargo.lock workspace version explicitly,
without altering claim statuses/snapshot bytes or unrelated dependency pins.

## Release stages

Publish `X.Y.Z-beta.N` while intended scope is landing. Publish `X.Y.Z-rc.N`
only after the selected scope is complete, normal repository checks pass and
release/migration notes describe the supported surfaces and limitations. Freeze
RC scope to stabilization fixes; use a new immutable version for each changed
candidate and rerun affected acceptance checks. Stable uses `X.Y.Z` after the
RC's registry consumers and downstream integrations pass.

Coordinate with the [shared 0.17.0 checklist](https://github.com/AltoPelago/roadmap/blob/main/aeon/work-in-progress/release-0.17.0-checklist.md).
SANSA keeps its own version; AEON's target does not require SANSA 0.17.0 or
matching beta/RC counters. Shared native version metadata is not evidence of
native feature delivery or publication.

## Preparation and publication

1. Select the exact merged source revision and scope. Confirm that the proposed
   immutable version is absent from the relevant registries and tags. The version
   setter requires increasing SemVer precedence; preserve historical evidence
   and do not bypass that guard to relabel a candidate.
2. Use `npm run version:set -- X.Y.Z-beta.N` (or the accepted RC/stable version)
   for a normal forward version change. Add dated `CHANGELOG.md` notes and run
   `npm run version:check`, `npm test`, `npm run validate:cts-claims`,
   `npm run cts`, `npm run cts:query:experimental`, `npm run stress` and
   `npm pack --dry-run --json`. Complete the additional pinned CTS lanes in
   `.github/workflows/publish-npm.yml`; run native checks for affected native
   changes. Local success does not replace hosted workflow acceptance.
3. Review and merge the preparation through normal repository governance.
   The npm workflow triggers on a published GitHub Release and requires the
   tag `v<package version>`; a tag push alone does not trigger it. Mark beta/RC
   GitHub Releases as prereleases. Use the protected `npm` environment and
   existing trusted publisher. Publishing remains a separate release action.
4. The workflow selects `next` for both betas and RCs and `latest` for stable.
   Fetch and verify the exact registry artifact, exports and integrity in a
   clean consumer. Publish SANSA before dependent AEON packages; regenerate or
   confirm their locks against this artifact without weakening integrity checks.
5. Record artifact digests, exact dependencies, source and CTS revisions,
   runtimes, CI results, known limitations and downstream results in the shared
   checklist. Pin exact versions for acceptance instead of the moving `next`.
6. Stable publication requires its own version, notes and release workflow;
   repeat clean registry consumer checks for the final packages. Moving a
   dist-tag alone cannot remove a prerelease suffix.

Unfinished features may be documented in a beta, but required publication,
security, package and existing conformance checks are not optional.

## Earlier shared browser highlighter development checkpoints (historical)

The observations below retain their earlier development scope. They do not
override the current authorized, conditional publication process above or provide
fresh qualification for this candidate. Production deployment remains separate.

The playground's AEON panel delegates to `@altopelago/aeon-highlight` from the
selected AEON source checkout. Build that checkout's highlight package alongside
its SDK/runtime before starting the SANSA playground. SANSA syntax highlighting
and runtime dependencies are unchanged. Root development archives are only for
the adapter tests; their hashes and producer commit are recorded in
`.candidate-packages/highlight.json`.

Local verification: 548 JavaScript tests pass, with 92 optional runtime skips.
The source playground resolves the chained identity example to its existing
structural binding in a browser. No new native-runtime qualification or performance
measurement is claimed. Compatibility and target-preservation checks and budgets
remain unchanged. Releases and deployment stay held.

Colour follow-up: numeric/radix literals use the shared `tok-number` role and
temporal values `tok-temporal`. Dark colours are cyan `#7dd3fc` / light yellow
`#f5e6a8`, with light-theme equivalents `#006b80` / `#806500`. SANSA address
literals share the symbol colour. The development highlighter archive is
repinned with SHA-256 provenance; parsers, target checks and budgets are unchanged.
Releases and deployment remain held.
