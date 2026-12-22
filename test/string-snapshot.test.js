import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve, join } from 'node:path';
import { tmpdir } from 'node:os';
import { BINDING, PROFILE, CAPABILITY, LIMITS, evaluateStringText } from '@altopelago/sansa/string';

const load = path => JSON.parse(readFileSync(path));
const hash = path => createHash('sha256').update(readFileSync(path)).digest('hex');
const { claims, verification: v } = load('conformance/aeonic-string-claims.json');

test('experimental string claim binds implementation and frozen resources', () => {
  assert.equal(claims.length, 1);
  assert.equal(claims[0].capability, CAPABILITY);
  assert.equal(claims[0].snapshot_id, 'aeonic-string-cts-v1-snapshot-0.1');
  assert.equal(v.binding, BINDING);
  assert.equal(v.profile, PROFILE);
  assert.deepEqual(load('src/string/string-resource-defaults.json'), LIMITS);
  for (const key of ['defaults', 'schema']) {
    const { path, sha256 } = v.owning_resources[key];
    assert.equal(hash('src/string/' + path.split('/').at(-1)), sha256);
  }
  const workflow = readFileSync('.github/workflows/aeonic-string.yml', 'utf8');
  for (const sha of [v.cts_commit, v.specification_commit]) assert.ok(workflow.includes('ref: ' + sha));
  assert.ok(readFileSync('scripts/run-string-cts.py', 'utf8').includes(v.runner_sha256));
  for (const name of ['src/aeonic-string.js', 'src/aeonic-string-admission.js', 'scripts/string-cts.mjs'])
    assert.ok(Object.hasOwn(v.files, name));
  for (const [name, digest] of Object.entries(v.files)) assert.equal(hash(name), digest, name);
});

test('frozen and working string captures have independent identities', () => {
  for (const [target, frozen] of [['snapshot-0.1', true], ['next-0.2', false]]) {
    const path = 'conformance/results/string-' + target + '.json';
    const report = load(path);
    assert.equal(hash(path), v.reports[target]);
    assert.equal(report.specification_revision, v.specification_revision);
    assert.equal(report.manifest_sha256, frozen ? v.manifest_sha256 : v.working.manifest_sha256);
    assert.equal(report.snapshot_id, frozen ? claims[0].snapshot_id : 'aeonic-string-cts-v1-snapshot-0.2');
    assert.equal(report.target, frozen ? 'aeonic-string-v1-snapshot-0.1' : 'aeonic-string-v1-next');
    assert.equal(report.frozen_artifact_execution, frozen);
    assert.equal(report.stable_conformance_claim, false);
    assert.equal(report.cases, 181);
    assert.equal(report.executions, 181);
    assert.equal(report.complete_passing_execution, true);
    assert.equal(report.artifact_validation, true);
  }
});

test('string runner rejects stale default and explicitly selects working from another directory', t => {
  const dir = mkdtempSync(join(tmpdir(), 'sansa strings '));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, 'runners'));
  writeFileSync(join(dir, 'runners', 'run_aeonic_string.py'), 'import sys,json\nprint(json.dumps(sys.argv[1:]))\n');
  const run = (...flags) => spawnSync('python3', [resolve('scripts/run-string-cts.py'),
    '--cts-root', dir, '--specs-root', dir, ...flags], { cwd: dir, encoding: 'utf8' });
  const refused = run();
  assert.equal(refused.status, 2);
  assert.match(refused.stderr, /Frozen string runner mismatch/);
  const working = run('--next');
  assert.equal(working.status, 0, working.stderr);
  const args = JSON.parse(working.stdout);
  assert.equal(args[0], '--next');
  assert.equal(args[args.indexOf('--cwd') + 1], resolve('.'));
  assert.equal(args[args.indexOf('--sut') + 1], 'node scripts/string-cts.mjs');
});

test('string playground worker keeps the original text through admission', async t => {
  const replies = [];
  globalThis.self = { postMessage: result => replies.push(result) };
  t.after(() => { delete globalThis.self; });
  await import('../tools/playground/strings-worker.mjs');
  const request = JSON.stringify({binding:BINDING, operation:'length', input:{operands:[{category:'string', value:'a😀'}]}});
  for (const data of [request, '{"a":1,"a":1}', request.padEnd(65537)]) {
    self.onmessage({ data });
    assert.deepEqual(replies.at(-1), evaluateStringText(data));
  }
  assert.equal(replies[0].value.value, '2');
  assert.equal(replies[1].reason, 'invalid_request');
  assert.equal(replies[2].reason, 'resource_limit');
});
