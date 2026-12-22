#!/usr/bin/env bash
set -euo pipefail

providers="$PWD/.github/aeon-integration/node_modules/@altopelago"
export SANSA_AEON_CORE_MODULE="$providers/aeon-core/dist/index.js"
export SANSA_AEON_AES_MODULE="$providers/aeon-aes/dist/index.js"

# Require the pinned providers even when a sibling build is available.
node --input-type=module <<'JS'
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const core = await import(pathToFileURL(process.env.SANSA_AEON_CORE_MODULE));
await import(pathToFileURL(process.env.SANSA_AEON_AES_MODULE));
const source = readFileSync('fixtures/query-inventory.aeon', 'utf8');
const { telex } = core.compileToTelex(source, { datatypePolicy: 'allow_custom', mode: 'custom' });
assert.equal(telex, readFileSync('fixtures/query-inventory.telex.aes', 'utf8'));
JS

report=$(mktemp)
trap 'rm -f "$report"' EXIT
node --test --test-reporter=tap test/*.test.js | tee "$report"
grep -qx '# skipped 0' "$report"
