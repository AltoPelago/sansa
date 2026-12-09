import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { AEONIC_TEMPORAL_KNOWN_OFFSET_ARITHMETIC_DEFAULT_RESOURCE_LIMITS as limits } from '@altopelago/sansa';
const hash = file => createHash('sha256').update(readFileSync(file)).digest('hex');
const read = file => JSON.parse(readFileSync(file,'utf8'));
test('known-offset arithmetic qualification binds complete current source, reports and separate capacity', () => {
  const claim=read('conformance/aeonic-known-offset-arithmetic-claims.json'),v=claim.verification;
  assert.equal(claim.claims.length,1);assert.equal(claim.claims[0].capability_set,'arithmetic');
  assert.deepEqual(v.test_resource_limits,limits);assert.equal(v.qualification.stable_conformance_claim,true);
  assert.equal(v.qualification.basis,'source-inspected-and-controlled-provider-execution');
  assert.deepEqual(Object.keys(v.reports).sort(),['all','arithmetic']);
  for(const [file,h] of Object.entries(v.implementation_files_sha256))assert.equal(hash(file),h,file);
  for(const [file,h] of Object.entries(v.report_sha256))assert.equal(hash('conformance/'+file),h,file);
  for(const file of Object.values(v.reports)) {
    const r=read('conformance/'+file);assert.equal(r.status,'passed');assert.deepEqual(r.failures,[]);
    assert.equal(r.complete_passing_execution,true);assert.equal(r.protocol_execution,true);
    assert.equal(r.semantic_execution,false);assert.equal(r.provider_execution_verified,false);assert.equal(r.stable_conformance_claim,false);
    assert.equal(r.target_status,'immutable-local');assert.equal(r.target,claim.claims[0].snapshot_id);
    assert.deepEqual(r.capabilities,['arithmetic']);assert.equal(r.operation_cases,303);assert.equal(r.chains,4);assert.equal(r.law_groups,1);
    assert.equal(r.sut_executions,328);assert.equal(r.sut_attempts,328);assert.equal(r.assertions,412);assert.equal(r.arithmetic_law_assertions,64);
    for(const [k,h] of Object.entries(v.artifact_sha256))assert.equal(r[k],h,k);
    assert.deepEqual(r.helper_hashes,v.helper_sha256);assert.deepEqual(r.resource_limits,limits);
  }
  const next=read('conformance/'+v.mutable_report);assert.equal(next.status,'passed');assert.deepEqual(next.failures,[]);
  assert.equal(next.target_status,'mutable-working');assert.equal(next.target,v.mutable_target.target);assert.equal(next.stable_conformance_claim,false);assert.equal(next.sut_executions,328);assert.equal(next.assertions,412);
  for(const [k,h] of Object.entries(v.mutable_target.artifact_sha256))assert.equal(next[k],h,k);
  const capacity=read('conformance/'+v.capacity_report);assert.equal(capacity.status,'passed');assert.equal(capacity.checks,29);assert.equal(capacity.cases.length,29);
  assert.equal(capacity.stable_conformance_claim,false);assert.deepEqual(capacity.defaults,limits);assert.equal(capacity.covered_dimensions.length,13);
  assert.equal(capacity.calibrator_sha256,hash('scripts/calibrate-aeonic-known-offset-arithmetic-capacity.py'));
  assert.equal(new Set(capacity.cases.map(c=>c.id)).size,29);
  for(const file of Object.values(v.predecessor_reports)) {
    const r=read('conformance/'+file);assert.equal(r.status,'passed');assert.deepEqual(r.failures,[]);
  }
});
