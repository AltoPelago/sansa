import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import schema from '../src/wtc/wtc-schema.js';
import transport from '../scripts/wtc-cts-schema.mjs';
import { WTC_LIMITS } from '@altopelago/sansa/temporal-wtc';
const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
const hash = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');
test('published WTC tables and exact source pins match the frozen inputs', () => {
  const { verification: v, claims } = read('conformance/aeonic-wtc-claims.json');
  assert.deepEqual(schema, read('src/wtc/wtc-contract.schema.json'));
  assert.deepEqual(transport, read('src/wtc/cts-binding.schema.json'));
  assert.deepEqual(WTC_LIMITS, read('src/wtc/wtc-resource-defaults.json'));
  assert.equal(claims.length, 3);
  for (const [path, sha] of Object.entries(v.implementation_files_sha256))
    assert.equal(hash(path), sha, path);
  for (const [path, sha] of Object.entries(v.report_sha256))
    assert.equal(hash('conformance/' + path), sha, path);
  for (const [mode, target] of Object.entries({ frozen: v.frozen, next: v.next })) {
    for (const [cap, [count, ops]] of Object.entries({
      all: [146, 152],
      resolution: [85, 85],
      materialization: [20, 20],
      export: [60, 60],
    })) {
      const r = read('conformance/results/wtc-' + mode + '-' + cap + '.json');
      assert.equal(r.manifest_sha256, target.manifest_sha256);
      assert.equal(r.target, target.target);
      assert.equal(r.complete_passing_execution, true);
      assert.deepEqual(r.failures, []);
      assert.deepEqual(r.capabilities, cap === 'all' ? ['export', 'materialization', 'resolution'] : [cap]);
      assert.deepEqual([r.executions, r.operations, r.assertions], [count, ops, 3 * ops]);
      assert.equal(r.frozen_artifact_execution ?? false, mode === 'frozen');
      for (const key of ['semantic_execution', 'stable_conformance_claim', 'provider_execution_verified'])
        assert.equal(r[key], false);
    }
  }
});
