// Run explicitly against the candidate CTS checkout. No semantic-suite cases here.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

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
assert.equal(manifest.meta.preparation_only, true);
assert.equal(manifest.meta.sut_protocol, 'sansa-collections-preparation-v0.2');
assert.equal(manifest.meta.lane, 'sansa-namespaces-budget');
assert.equal(manifest.meta.capability, 'SANSA.Namespaces');
assert.deepEqual(manifest.meta.conformance, { surface: 'experimental', experimental_default: 'exclude' });
assert.equal(entry.id, 'namespaces-budget');
assert.equal(suite.id, entry.id);
assert.equal(suite.meta.suite_id, entry.id);
for (const key of ['profile', 'track', 'lane', 'capability', 'sut_protocol']) {
  assert.equal(suite.meta[key], manifest.meta[key]);
}

// Require every boundary and its excluded-row counterpart. A case count and
// aggregate covers tags alone cannot detect a duplicated schedule.
const schedules = [];
function requireCases(ref, plan, limits, extras = [0, 3]) {
  for (const limit of limits) {
    for (const extra of extras) {
      const input = plan === 'identityScan'
        ? { operation: plan, extra, maxIdentityInspections: limit }
        : { operation: 'work', plan, extra, maxWork: limit };
      schedules.push({ input, covers: [ref] });
    }
  }
}
requireCases('N16', 'identityScan', [1, 2]);
requireCases('N17', 'open', [0, 1, 2]);
requireCases('N17', 'unsupported', [1]);
requireCases('N18', 'scan', [1, 2], [0]);
requireCases('N18', 'index', [1], [0]);
requireCases('N19', 'stale', [2, 3]);
requireCases('N19', 'retry', [3, 4]);
assert.equal(suite.tests.length, schedules.length);
assert.deepEqual(new Set(suite.tests.map(({ input, covers }) => ({ input, covers }))), new Set(schedules));
const ids = new Set();
for (const { id, expected } of suite.tests) {
  assert(typeof id === 'string' && id.length && !ids.has(id), 'missing or duplicate case id');
  ids.add(id);
  assert.deepEqual(Object.keys(expected).sort(), ['protected', 'public'], id);
}

export function runBudgetSuite(label, observe) {
  for (const { id, input, expected } of suite.tests) {
    test(label + id, async () => {
      const actual = await observe(input, suite.fixtures);
      assert.deepEqual(actual.public, expected.public, 'caller-visible outcome');
      assert.deepEqual(actual.protected, expected.protected, 'charged actions and first refusal');
    });
  }
}
