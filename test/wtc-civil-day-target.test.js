import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { CAPABILITY, LIMITS, shiftCivilDayText } from '@altopelago/sansa/temporal-wtc-civil-day';
import { runWithDemo } from '../tools/playground/wtc-program.mjs';

const shift = (text, count = '1') => ({
  civilDay: true,
  requestText: JSON.stringify({
    binding: 'aeonic.operations.temporal.wtc-civil-day.v1',
    operation: 'shiftCivilDay',
    input: { claim: { datatype: 'wtc', text } },
    policy: { profile: 'aeon.wtc.civil-day.v1', count },
  }),
});
const execute = (...steps) =>
  runWithDemo(JSON.stringify({ steps }), () => {
    assert.fail('A shift-only program must not load the demonstration authority');
  });

test('shift-only worker uses the raw text path without loading a zone or issuing state', async () => {
  const first = shift('2024-03-30T02:30:00.2500+01:00&Test/Shift');
  const out = await execute(first);
  assert.equal(out.authorityKind, 'none');
  assert.deepEqual(out.steps, [{ result: shiftCivilDayText(first.requestText) }]);
  const derived = out.steps[0].result.derivedClaim;
  assert.equal(derived.text, '2024-03-31T02:30:00.2500&Test/Shift');
  const back = await execute(first, shift(derived.text, '-1'));
  assert.equal(back.steps[1].result.derivedClaim.text, '2024-03-30T02:30:00.2500&Test/Shift');
  for (const text of ['{"a":1,"a":2}', '{"a":1}', 'null']) {
    const bad = await execute({ civilDay: true, requestText: text });
    assert.deepEqual(bad.steps[0].result, shiftCivilDayText(text));
    assert.equal(Object.hasOwn(bad.steps[0].result, 'derivedClaim'), false);
  }
  await assert.rejects(execute(first, { ...first, source: 0 }), /cannot consume/);
});

test('a derived claim enters a fresh assessment without authority from the shift', async () => {
  const load = () => readFileSync('src/wtc/demo-authority.json');
  for (const [date, count] of [
    ['03-30', 0],
    ['10-26', 2],
  ]) {
    const first = shift('2024-' + date + 'T02:30:00&Test/Shift');
    const claim = (await execute(first)).steps[0].result.derivedClaim;
    const resolve = {
      requestText: JSON.stringify({
        binding: 'aeonic.operations.temporal.wtc.v1',
        profile: 'aeon.wtc.zone-resolution.v1',
        operation: 'resolve',
        input: { claim },
      }),
    };
    const run = (second) => runWithDemo(JSON.stringify({ steps: [first, second] }), load);
    assert.equal((await run(resolve)).steps[1].result.assessment.zoneMapping.candidates.length, count);
    await assert.rejects(run({ ...resolve, source: 0 }), /no assessment/);
  }
});

test('civil-day qualification binds real frozen shift evidence separately from handoffs and next', () => {
  const hash = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');
  const { claims, verification: v } = JSON.parse(
    readFileSync('conformance/aeonic-wtc-civil-day-claims.json'),
  );
  assert.deepEqual(
    claims.map((x) => x.capability),
    [CAPABILITY],
  );
  assert.equal(claims[0].snapshot_id, v.frozen.snapshot_id);
  assert.equal(v.frozen.manifest_sha256, 'bc8bb611e110970a13e3a568d8e99ef54a9697057eac0241f6ce7fd5cfe07bae');
  assert.deepEqual(v.frozen.resource_limits, LIMITS);
  for (const key of ['schema', 'defaults']) {
    const artifact = v.frozen[key];
    assert.equal(hash('src/wtc/' + artifact.path.split('/').pop()), artifact.sha256);
  }
  for (const [path, sha] of Object.entries(v.implementation_files_sha256))
    assert.equal(hash(path), sha, path);
  for (const target of ['frozen', 'next'])
    for (const mode of ['shift', 'integration']) {
      const file = 'results/wtc-civil-day-' + target + '-' + mode + '.json';
      assert.equal(hash('conformance/' + file), v.report_sha256[file]);
      const r = JSON.parse(readFileSync('conformance/' + file));
      assert.equal(r.mode, mode);
      assert.equal(r.manifest_sha256, v[target].manifest_sha256);
      assert.equal(r.snapshot_id, v[target].snapshot_id);
      assert.equal(r.complete_passing_execution, true);
      assert.equal(r.frozen_artifact_execution, target === 'frozen');
      assert.deepEqual([r.completed, r.executions], mode === 'shift' ? [113, 119] : [4, 8]);
      assert.equal(r.stable_conformance_claim, false);
      assert.equal(r.semantic_execution, false);
      assert.equal(r.provider_execution_verified, false);
      assert.deepEqual(r.failures, []);
    }
});
