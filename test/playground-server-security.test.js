import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {buildPositionalAdapter, createPlaygroundServer} from '../scripts/playground.mjs';

test('HTML aliases retain safe import-map data and resolve the same local assets', async t => {
  const root = mkdtempSync(join(tmpdir(), 'sansa-server-security-'));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  const hostile = '</script><img src=x onerror=alert(1)>$&$\'$`';
  for (const [dir, pkg] of Object.entries({
    highlight: {name: '@altopelago/aeon-highlight', exports: {'.': './dist/index.js', './element': './dist/element.js'}},
    runtime: {name: '@altopelago/aeon-runtime', exports: './dist/index.js'},
    sdk: {name: '@altopelago/aeon-sdk', exports: {'.': './dist/index.js', './sansa': './dist/sansa.js'}},
    untrusted: {name: hostile, exports: './dist/index.js'},
  })) {
    const target = join(root, 'implementations/typescript/packages', dir);
    mkdirSync(target, {recursive: true});
    writeFileSync(join(target, 'package.json'), JSON.stringify(pkg));
  }
  const positionalDist = join(root, 'implementations/typescript/experiments/sansa-positional/dist');
  mkdirSync(positionalDist, {recursive: true});
  writeFileSync(join(positionalDist, 'index.js'), 'export const stale = true;');
  writeFileSync(join(positionalDist, 'other.js'), 'export const other = 1;');
  const server = createPlaygroundServer({aeonRoot: root, positionalAdapter: Buffer.from('export const createAeonPositionalHost = () => {};')});
  const request = (url, method = 'GET', target = server) => new Promise(resolve => {
    let status, headers;
    target.emit('request', {url, method}, {
      writeHead(code, values) { status = code; headers = values; },
      end(body) { resolve({status, headers, body}); },
    });
  });
  for (const url of ['/', '/tools/playground/', '/tools/playground/index.html']) {
    const result = await request(url);
    assert.equal(result.status, 200);
    const html = result.body;
    assert.match(html, /<base href="\/tools\/playground\/">/);
    const begin = html.indexOf('<script type="importmap">') + '<script type="importmap">'.length;
    const end = html.indexOf('</script>', begin);
    const json = html.slice(begin, end);
    assert.equal(JSON.parse(json).imports[hostile], '/aeon/untrusted/index.js');
    assert.ok(!json.includes('<'));
    assert.ok(!html.includes('<img src=x onerror=alert(1)>'));
    const head = await request(url, 'HEAD');
    assert.equal(head.status, 200);
    assert.equal(head.body, undefined);
    for (const [, asset] of html.matchAll(/(?:src|href)="([^"]+\.(?:js|mjs|css))"/g)) {
      const path = new URL(asset, 'http://localhost/tools/playground/').pathname;
      assert.equal((await request(path)).status, 200, path);
    }
  }
  const positional = await request('/aeon/experiments/sansa-positional/dist/index.js');
  assert.equal(positional.status, 200);
  assert.match(positional.headers['content-type'], /text\/javascript/);
  assert.match(positional.body.toString(), /createAeonPositionalHost/);
  assert.equal((await request('/aeon/experiments/sansa-positional/dist/other.js')).status, 404);
  const unavailable = createPlaygroundServer({aeonRoot: root});
  assert.equal((await request('/aeon/experiments/sansa-positional/dist/index.js', 'GET', unavailable)).status, 404);
  let finishBuild;
  const building = createPlaygroundServer({aeonRoot: root, positionalAdapter: new Promise(resolve => { finishBuild = resolve; })});
  let adapterReplied = false;
  const waiting = request('/aeon/experiments/sansa-positional/dist/index.js', 'GET', building).then(response => {
    adapterReplied = true;
    return response;
  });
  assert.equal((await request('/tools/playground/', 'GET', building)).status, 200);
  assert.equal(adapterReplied, false);
  finishBuild(Buffer.from('export const adapter = true;'));
  assert.equal((await waiting).status, 200);
  for (const path of ['/tools/playground/wtc.html', '/tools/playground/wtc-worker.mjs', '/src/wtc/demo-authority.json']) {
    assert.equal((await request(path)).status, 200);
  }
  const arithmetic = await request('/tools/playground/arithmetic.html');
  assert.equal(arithmetic.status, 200);
  assert.match(arithmetic.headers['content-type'], /text\/html/);
  assert.match(arithmetic.body, /SANSA value operations playground/);
  assert.equal((await request('/tools/playground/arithmetic.html', 'HEAD')).body, undefined);
  for (const [, asset] of arithmetic.body.matchAll(/(?:src|href)="([^\"]+\.(?:js|mjs|css))"/g)) {
    const path = new URL(asset, 'http://localhost/tools/playground/').pathname;
    assert.equal((await request(path)).status, 200, path);
  }
  assert.equal((await request('/tools/playground/unknown.html')).status, 404);
});

test('positional startup builds in isolation and rejects partial output', async t => {
  const root = mkdtempSync(join(tmpdir(), 'sansa-playground-build-'));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  assert.equal(await buildPositionalAdapter(root), null);

  const workspace = join(root, 'implementations/typescript');
  const experiment = join(workspace, 'experiments/sansa-positional');
  const buildScript = join(experiment, 'src/build.cjs');
  mkdirSync(join(experiment, 'src'), {recursive: true});
  mkdirSync(join(workspace, 'packages'));
  mkdirSync(join(workspace, 'node_modules'));
  const name = 'positional-startup-fixture';
  const expected = 'export const adapter = true;';
  writeFileSync(join(experiment, 'package.json'), JSON.stringify({name, scripts: {
    prebuild: 'node -e "process.exit(7)"',
    build: 'node src/build.cjs',
  }}));
  writeFileSync(join(experiment, 'package-lock.json'), JSON.stringify({name, lockfileVersion: 3, packages: {'': {name}}}));
  writeFileSync(join(workspace, 'tsconfig.base.json'), '{}');
  writeFileSync(join(experiment, 'tsconfig.json'), '{}');
  const emit = `const fs = require('node:fs');
    fs.mkdirSync('dist', {recursive: true});
    fs.writeFileSync('dist/index.js', ${JSON.stringify(expected)});`;
  writeFileSync(buildScript, emit);
  assert.equal((await buildPositionalAdapter(root)).toString(), expected);
  assert.throws(() => readFileSync(join(experiment, 'dist/index.js')), {code: 'ENOENT'});

  writeFileSync(buildScript, `${emit}\nprocess.exit(2);`);
  await assert.rejects(buildPositionalAdapter(root), /npm run failed \(2\)/);
});
