import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { BINDING, PROFILE, CAPABILITY, LIMITS } from '@altopelago/sansa/temporal-wtc-elapsed';
import { generate } from '../scripts/wtc-elapsed-schemas.mjs';
import { runWithDemo } from '../tools/playground/wtc-program.mjs';

const read = (file) => readFileSync(file, 'utf8');
const hash = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');
const mapping = read('src/wtc/demo-elapsed.json');
const step = (source, index) => ({
  elapsed: true,
  source: index,
  requestText: JSON.stringify({
    binding: BINDING,
    operation: 'shiftElapsed',
    input: { source, duration: { number: { category: 'finiteNumber', value: '1' } } },
    policy: { profile: PROFILE },
  }),
});
const origin = step({ datatype: 'wtc', text: '2024-06-30T23:59:59.25Z&Etc/UTC' });
const run = (steps, raw = mapping) =>
  runWithDemo(
    JSON.stringify({ steps }),
    () => readFileSync('src/wtc/demo-authority.json'),
    () => raw,
  );
test('elapsed worker chains a trusted inserted second without exporting the handle', async () => {
  const {
    steps: [first],
  } = await run([origin]);
  assert.deepEqual(Object.keys(first), ['result']);
  const instant = first.result.value;
  assert.equal(instant.current.leap, 'inserted');
  const second = (await run([origin, step(instant, 0)])).steps[1].result;
  assert.equal(second.value.current.local, '2024-07-01T00:00:00');
  assert.equal(second.value.current.fraction, '25');
  assert.equal((await run([step(instant)])).steps[0].result.reason, 'untrusted_provenance');
  await assert.rejects(run([origin], mapping.replace('37', '38')), /mapping/);
  await assert.rejects(run([{ ...origin, civilDay: true }]), /Invalid playground/);
});

test('elapsed declarations bind exact provider inputs and separate frozen from working evidence', () => {
  const { claims, verification: v } = JSON.parse(read('conformance/aeonic-wtc-elapsed-claims.json'));
  assert.equal(claims.length, 1);
  assert.equal(claims[0].capability, CAPABILITY);
  assert.equal(claims[0].status, 'experimental');
  assert.equal(claims[0].snapshot_id, v.frozen.snapshot_id);
  assert.equal(v.frozen.manifest_sha256, '9011bf88954fb42bacb9f196c0aa9915efa233aaf8e925228da60b8a64e3094b');
  assert.equal(generate(), read('src/wtc/elapsed-schemas.js'));
  assert.deepEqual(v.resource_limits.operation, LIMITS);
  for (const k of ['schema', 'authority', 'defaults']) {
    const item = v.frozen[k];
    assert.equal(hash('src/wtc/' + item.path.split('/').at(-1)), item.sha256);
  }
  for (const [path, sha] of Object.entries(v.implementation_files_sha256))
    assert.equal(hash(path), sha, path);
  for (const mode of ['frozen', 'next']) {
    const path = 'results/wtc-elapsed-' + mode + '.json',
      target = v[mode];
    assert.equal(hash('conformance/' + path), v.report_sha256[path]);
    assert.equal(target.binding, BINDING);
    assert.equal(target.profile, PROFILE);
    const report = JSON.parse(read('conformance/' + path));
    for (const k of ['target', 'snapshot_id', 'manifest_sha256', 'specification_revision'])
      assert.equal(report[k], target[k]);
    assert.equal(report.status, 'passed');
    assert.deepEqual(report.failures, []);
    for (const k of ['programs', 'attempts', 'executions', 'completed']) assert.equal(report[k], 177);
    assert.equal(report.observations, 183);
    assert.equal(report.protocol_execution, true);
    assert.equal(report.complete_passing_execution, true);
    assert.equal(report.frozen_artifact_execution, mode === 'frozen');
    for (const k of ['provider_execution_verified', 'semantic_execution', 'stable_conformance_claim'])
      assert.equal(report[k], false);
  }
});
