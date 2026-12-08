import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { AEONIC_TEMPORAL_KNOWN_OFFSET_DEFAULT_RESOURCE_LIMITS } from '@altopelago/sansa';
const hash = file => createHash('sha256').update(readFileSync(file)).digest('hex');
test('known-offset qualification binds current source to genuine complete reports separately from protocol, next and capacity', () => {
  const claim = JSON.parse(readFileSync('conformance/aeonic-known-offset-claims.json', 'utf8')), v = claim.verification;
  assert.deepEqual(claim.claims.map(c => c.capability_set), ['conversion', 'relations']);
  assert.deepEqual(v.test_resource_limits, AEONIC_TEMPORAL_KNOWN_OFFSET_DEFAULT_RESOURCE_LIMITS);
  for (const [file, value] of Object.entries(v.implementation_files_sha256)) assert.equal(hash(file), value, file);
  assert.equal(v.qualification.basis, 'source-inspected-and-controlled-provider-execution');
  assert.equal(v.qualification.stable_conformance_claim, true);
  for (const [cap, file] of Object.entries(v.reports)) {
    assert.equal(hash('conformance/' + file), v.report_sha256[file]);
    const r = JSON.parse(readFileSync('conformance/' + file, 'utf8'));
    assert.equal(r.status, 'passed'); assert.equal(r.complete_passing_execution, true);
    assert.equal(r.protocol_execution, true); assert.equal(r.stable_conformance_claim, false);
    assert.equal(r.semantic_execution, false); assert.equal(r.provider_execution_verified, false);
    assert.deepEqual(r.failures, []); assert.equal(r.target_status, 'immutable-local');
    assert.equal(r.target, claim.claims[0].snapshot_id);
    assert.equal(r.sut_executions, { all: 274, conversion: 147, relations: 135 }[cap]);
    assert.equal(r.assertions, { all: 334, conversion: 147, relations: 195 }[cap]);
    for (const [key, value] of Object.entries(v.artifact_sha256)) assert.equal(r[key], value);
    assert.deepEqual(r.helper_hashes, v.helper_sha256); assert.deepEqual(r.resource_limits, v.test_resource_limits);
  }
  const next = JSON.parse(readFileSync('conformance/' + v.mutable_report, 'utf8'));
  assert.equal(hash('conformance/' + v.mutable_report), v.report_sha256[v.mutable_report]);
  assert.equal(next.target_status, 'mutable-working'); assert.equal(next.stable_conformance_claim, false);
  const capacity = JSON.parse(readFileSync('conformance/' + v.capacity_report, 'utf8'));
  assert.equal(hash('conformance/' + v.capacity_report), v.report_sha256[v.capacity_report]);
  assert.equal(capacity.checks, 19); assert.equal(capacity.status, 'passed'); assert.equal(capacity.stable_conformance_claim, false);
  assert.equal(capacity.calibrator_sha256, hash('scripts/calibrate-aeonic-known-offset-capacity.py'));
});
