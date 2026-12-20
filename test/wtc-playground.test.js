import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { demoAuthority, runWtcPlaygroundProgram as run } from '../tools/playground/wtc-program.mjs';
const bytes = readFileSync('src/wtc/demo-authority.json');
const authority = await demoAuthority(bytes);
const runWtcPlaygroundProgram = (text) => run(text, authority);
test('demo refuses changed bytes', async () => assert.rejects(demoAuthority(bytes.slice(1)), /digest/));
const B = 'aeonic.operations.temporal.wtc.v1',
  P = 'aeon.wtc.zone-resolution.v1';
const request = {
  binding: B,
  profile: P,
  operation: 'resolve',
  input: { claim: { datatype: 'wtc', text: '2024-03-31T02:30:00&Test/Shift' } },
};
function program() {
  const first = { requestText: JSON.stringify(request), source: null };
  const a = runWtcPlaygroundProgram(JSON.stringify({ steps: [first] })).steps[0].result.assessment;
  const second = {
    requestText: JSON.stringify({
      binding: B,
      profile: P,
      operation: 'materializeGap',
      input: { assessment: a },
      outputPolicy: { action: 'null', nullType: 'datetime', reason: 'zone_gap' },
    }),
    source: 0,
  };
  const out = runWtcPlaygroundProgram(JSON.stringify({ steps: [first, second] })).steps[1].result;
  const m = {
    record: 'materialization.v1',
    ...Object.fromEntries(
      ['assessment', 'target', 'outputPolicy', 'transformations', 'losses'].map((k) => [k, out[k]]),
    ),
  };
  const third = {
    requestText: JSON.stringify({
      binding: B,
      profile: P,
      operation: 'export',
      input: { materialization: m },
      outputPolicy: { mode: 'preserve-null' },
    }),
    source: 1,
  };
  return { steps: [first, second, third] };
}
test('playground chains real null authorization and refuses edited records', () => {
  const p = program(),
    out = runWtcPlaygroundProgram(JSON.stringify(p));
  assert.equal(out.steps[2].result.target.kind, 'typedNull');
  assert.equal(out.steps[2].state.receipt, 'reused');
  assert.equal(out.steps[2].result.work.authority, '0');
  const fourth = { ...p.steps[2], source: 2 };
  assert.equal(
    runWtcPlaygroundProgram(JSON.stringify({ steps: [...p.steps, fourth] })).steps[3].state.receipt,
    'reused',
  );
  const edited = JSON.parse(p.steps[2].requestText);
  edited.input.materialization.target.reason = 'edited';
  p.steps[2].requestText = JSON.stringify(edited);
  assert.equal(runWtcPlaygroundProgram(JSON.stringify(p)).steps[2].result.outcome, 'failure');
});
test('playground does not recognize wire-declared trust recipes', () => {
  const p = program();
  p.steps[0].trust = 'recognized';
  assert.throws(() => runWtcPlaygroundProgram(JSON.stringify(p)), TypeError);
  const q = program();
  delete q.steps[2].source;
  assert.equal(
    runWtcPlaygroundProgram(JSON.stringify(q)).steps[2].result.reason,
    'assessment_context_mismatch',
  );
});
test('program limits and source references are guarded', () => {
  assert.throws(
    () => runWtcPlaygroundProgram(JSON.stringify({ steps: Array(9).fill({ requestText: '{}' }) })),
    TypeError,
  );
  assert.throws(
    () => runWtcPlaygroundProgram(JSON.stringify({ steps: [{ requestText: '{}', source: 0 }] })),
    TypeError,
  );
});
