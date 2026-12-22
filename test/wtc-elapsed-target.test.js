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

test('worker formats the trusted instant and chains through an inserted second', async () => {
  const instant = (await run([origin])).steps[0].result.value;
  const format = (record, source = 0) => ({
    materializeElapsed: true,
    source,
    requestText: JSON.stringify({
      binding: 'aeonic.operations.temporal.wtc-elapsed-materialization.v1',
      operation: 'materializeElapsed',
      input: { instant: record },
      policy: { profile: 'aeon.wtc.elapsed-materialization.v1', form: 'utc-wtc', fractionScale: '4' },
    }),
  });
  const { steps } = await run([origin, format(instant), step(instant, 1)]);
  assert.equal(steps[1].result.value.literal.text, '2024-06-30T23:59:60.2500Z&Etc/UTC');
  assert.deepEqual(structuredClone(steps[1].result.value.instant), structuredClone(instant));
  assert.equal(steps[2].result.value.current.local, '2024-07-01T00:00:00');
  const edited = { ...instant, history: 'approximation-declared' };
  assert.equal((await run([origin, format(edited)])).steps[1].result.reason, 'untrusted_provenance');
  await assert.rejects(run([format(instant)]), /earlier elapsed instant/);
});

test('exact output pins the standalone snapshot and separate chain and working evidence', async () => {
  const api = await import('@altopelago/sansa/temporal-wtc-elapsed');
  const { claims, verification: v } = JSON.parse(
    read('conformance/aeonic-wtc-elapsed-materialization-claims.json'),
  );
  assert.equal(claims.length, 1);
  assert.equal(claims[0].capability, api.MATERIALIZATION_CAPABILITY);
  assert.equal(claims[0].snapshot_id, v.frozen.snapshot_id);
  assert.equal(claims[0].status, 'experimental');
  assert.equal(v.frozen.manifest_sha256, '621a38bd997d6814e5a19c4a02aaac4b79dffa0f48c2e4a31c56794760843214');
  assert.deepEqual(v.resource_limits.operation, api.MATERIALIZATION_LIMITS);
  for (const k of ['schema', 'defaults']) {
    const item = v.frozen.resources[k];
    assert.equal(hash('src/wtc/' + item.path.split('/').at(-1)), item.sha256);
  }
  for (const [path, digest] of Object.entries(v.implementation_files_sha256))
    assert.equal(hash(path), digest, path);
  for (const [tag, target] of [
    ['snapshot-0.1', v.frozen],
    ['next-0.2', v.next],
  ]) {
    assert.equal(target.profile, api.MATERIALIZATION_PROFILE);
    assert.equal(target.binding, api.MATERIALIZATION_BINDING);
    for (const surface of ['standalone', 'integration']) {
      const path = 'results/wtc-elapsed-materialization-' + tag + '-' + surface + '.json';
      assert.equal(hash('conformance/' + path), v.report_sha256[path]);
      const report = JSON.parse(read('conformance/' + path));
      for (const key of ['target', 'snapshot_id', 'manifest_sha256', 'specification_revision'])
        assert.equal(report[key], target[key]);
      assert.equal(report.surface, surface);
      assert.equal(report.complete_passing_execution, true);
      assert.equal(report.frozen_artifact_execution, target === v.frozen);
      assert.equal(report.stable_conformance_claim, false);
    }
  }
});
