import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { AEONIC_TEMPORAL_KNOWN_OFFSET_MATERIALIZATION_DEFAULT_RESOURCE_LIMITS as limits } from '@altopelago/sansa';
const hash = file => createHash('sha256').update(readFileSync(file)).digest('hex');
const read = file => JSON.parse(readFileSync(file, 'utf8'));
test('materialization qualification binds current source and independent frozen, mutable and capacity evidence', () => {
  const claim = read('conformance/aeonic-known-offset-materialization-claims.json'), v = claim.verification;
  assert.equal(claim.claims.length, 1); assert.equal(claim.claims[0].capability_set, 'materialization');
  assert.deepEqual(v.test_resource_limits, limits); assert.equal(v.qualification.stable_conformance_claim, true);
  assert.equal(v.qualification.basis, 'source-inspected-and-controlled-provider-execution');
  assert.deepEqual(Object.keys(v.reports).sort(), ['all', 'materialization']);
  for (const [file, h] of Object.entries(v.implementation_files_sha256)) assert.equal(hash(file), h, file);
  for (const [file, h] of Object.entries(v.report_sha256)) assert.equal(hash('conformance/' + file), h, file);
  for (const file of Object.values(v.reports)) {
    const r = read('conformance/' + file); assert.equal(r.status, 'passed'); assert.deepEqual(r.failures, []);
    assert.equal(r.complete_passing_execution, true); assert.equal(r.protocol_execution, true);
    assert.equal(r.semantic_execution, false); assert.equal(r.provider_execution_verified, false); assert.equal(r.stable_conformance_claim, false);
    assert.equal(r.target_status, 'immutable-local'); assert.equal(r.target, claim.claims[0].snapshot_id);
    assert.deepEqual(r.capabilities, ['materialization']); assert.equal(r.operation_cases, 248); assert.equal(r.chains, 10);
    assert.equal(r.selector_combinations, 9); assert.equal(r.sut_executions, 268); assert.equal(r.sut_attempts, 268); assert.equal(r.assertions, 268);
    for (const [k, h] of Object.entries(v.artifact_sha256)) assert.equal(r[k], h, k);
    assert.deepEqual(r.helper_hashes, v.helper_sha256); assert.deepEqual(r.resource_limits, limits);
    assert.equal(v.qualification.report_sha256[file], v.report_sha256[file]);
  }
  const next = read('conformance/' + v.mutable_report); assert.equal(next.status, 'passed'); assert.deepEqual(next.failures, []);
  assert.equal(next.target_status, 'mutable-working'); assert.equal(next.target, v.mutable_target.target);
  assert.equal(next.stable_conformance_claim, false); assert.equal(next.sut_executions, 268); assert.equal(next.assertions, 268);
  for (const [k, h] of Object.entries(v.mutable_target.artifact_sha256)) assert.equal(next[k], h, k);
  const capacity = read('conformance/' + v.capacity_report); assert.equal(capacity.status, 'passed'); assert.equal(capacity.checks, 22);
  assert.equal(capacity.cases.length, 22); assert.equal(new Set(capacity.cases.map(c => c.id)).size, 22);
  assert.equal(capacity.stable_conformance_claim, false); assert.deepEqual(capacity.defaults, limits);
  assert.equal(capacity.covered_dimensions.length, 10); assert.equal(capacity.default_threshold_dimensions.length, 8);
  assert.deepEqual(capacity.nonbinding_default_dimensions, ['maxIntermediatePieces', 'maxOutputPieces']);
  assert.equal(capacity.structural_maximum_form_pieces, 366);
  assert.equal(capacity.calibrator_sha256, hash('scripts/calibrate-aeonic-known-offset-materialization-capacity.py'));
  assert.equal(Object.keys(v.predecessor_reports).length, 9);
  for (const file of Object.values(v.predecessor_reports)) {
    const r = read('conformance/' + file); assert.equal(r.status, 'passed'); assert.deepEqual(r.failures, []);
  }
});
