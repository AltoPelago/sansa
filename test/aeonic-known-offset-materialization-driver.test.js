import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';

test('known-offset-materialization driver binds frozen target, roots, cwd and complete selected provider', () => {
  const folder = mkdtempSync(join(tmpdir(), 'sansa clock driver '));
  try {
    mkdirSync(join(folder, 'runners')); mkdirSync(join(folder, 'cts'));
    writeFileSync(join(folder, 'runners/run_aeonic_temporal_known_offset_materialization.py'), 'import json,sys\nprint(json.dumps(sys.argv[1:]))\n');
    const run = args => spawnSync(process.execPath, [resolve('scripts/cts-aeonic-known-offset-materialization.mjs'), ...args], {
      cwd: tmpdir(), encoding: 'utf8', env: { ...process.env, PYTHON: 'python3', AEONITE_CTS_ROOT: join(folder, 'cts'), AEONITE_SPECS_ROOT: 'legacy', AEONITE_KNOWN_OFFSET_MATERIALIZATION_SPECS_ROOT: folder },
    });
    const plain = run([]); assert.equal(plain.status, 0, plain.stderr);
    const argv = JSON.parse(plain.stdout), field = (args, name) => args[args.indexOf(name) + 1];
    assert.equal(field(argv, '--manifest'), join(folder, 'cts/aeonic-temporal-known-offset-materialization/v1/aeonic-temporal-known-offset-materialization-cts.v1.snapshot-0.1.json'));
    assert.equal(field(argv, '--specs-root'), folder); assert.equal(field(argv, '--cwd'), resolve('.'));
    const restricted = run(['--capability-set', 'materialization']); assert.equal(restricted.status, 0, restricted.stderr); assert.equal(field(JSON.parse(restricted.stdout), '--capability-set'), 'materialization');
    const custom = run(['--cts', join(folder, 'explicit.json'), '--specs-root', folder, '--report', join(folder, 'report.json')]);
    assert.equal(custom.status, 0, custom.stderr); const selected = JSON.parse(custom.stdout);
    assert.equal(field(selected, '--sut'), 'node scripts/cts-aeonic-temporal-known-offset-materialization-adapter.mjs --capability-set all');
    assert.equal(field(selected, '--manifest'), join(folder, 'explicit.json'));
    for (const args of [['--capability-set', 'empty'], ['--cts', 'one', '--cts', 'two'], ['--report'], ['--unknown', 'x']]) assert.notEqual(run(args).status, 0);
  } finally { rmSync(folder, { recursive: true, force: true }); }
});


test('known-offset-materialization adapter rejects malformed trusted resource limits', () => {
  const fixture = { request: { operation: 'materialize', input: { value: { temporal: { category: 'knownOffsetDateTime', value: '2024-03-01T10:30+01:00' } }, policy: { profile: 'aeonic.operations.temporal.known-offset-materialization.v1', dateGranularity: 'day', clockForm: 'minute' } } } };
  const run = resourceLimits => spawnSync(process.execPath, ['scripts/cts-aeonic-temporal-known-offset-materialization-adapter.mjs'], { encoding: 'utf8', timeout: 5000, input: JSON.stringify({ lane: 'aeonic-temporal-known-offset-materialization', case_id: 'limits', fixture, policy: { resourceLimits } }) });
  assert.equal(run({}).status, 0);
  for (const limits of [null, [], { maxWork: null }, { unknown: 1 }]) { const r = run(limits); assert.notEqual(r.status, 0); assert.equal(r.stdout, ''); assert.match(r.stderr, /harness failure/); }
});
