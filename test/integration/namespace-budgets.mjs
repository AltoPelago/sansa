// Run explicitly against the candidate CTS checkout. No semantic-suite cases here.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { observeBudget } from '../support/namespace-budget.mjs';

const root = process.env.AEONITE_CTS_ROOT ??
  fileURLToPath(new URL('../../../../aeonite-org/aeonite-cts/cts/', import.meta.url));
const folder = resolve(root, 'sansa/v1');
const manifest = JSON.parse(readFileSync(resolve(folder, 'sansa-namespaces-budget-cts.v1.next.json'), 'utf8'));
assert.equal(manifest.meta.profile, 'sansa-namespaces-budget-candidate-0.2');
assert.equal(manifest.meta.track, 'execution-budget');
assert.equal(manifest.suites.length, 1);
const [entry] = manifest.suites;
assert.equal(entry.file, 'suites/namespaces-budget-candidate.json');
const bytes = readFileSync(resolve(folder, entry.file));
assert.equal(createHash('sha256').update(bytes).digest('hex'), entry.content_sha256);
const suite = JSON.parse(bytes);
assert.equal(suite.id, entry.id);
assert.equal(suite.meta.profile, manifest.meta.profile);
assert.equal(suite.meta.track, manifest.meta.track);
assert.equal(suite.tests.length, 23);
assert.equal(new Set(suite.tests.map(t => t.id)).size, suite.tests.length);
assert.deepEqual(new Set(suite.tests.flatMap(t => t.covers)), new Set(['N16', 'N17', 'N18', 'N19']));

for (const { id, input, expected } of suite.tests) {
  test(id, async () => {
    const actual = await observeBudget(input, suite.fixtures);
    assert.deepEqual(actual.public, expected.public, 'caller-visible outcome');
    assert.deepEqual(actual.protected, expected.protected, 'charged actions and first refusal');
  });
}
