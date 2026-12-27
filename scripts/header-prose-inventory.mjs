// Explicit revised fixture only. The published workbench and pinned Telex 1 sample stay separate.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHeaderProseConsumer, resolveAddress } from '../src/index.js';

assert(process.env.AEON_ROOT, 'Set AEON_ROOT to the matching built header-prose checkout');
const load = name => import(pathToFileURL(resolve(process.env.AEON_ROOT,
  'implementations/typescript/packages', name, 'dist/index.js')));
const core = await load('core');
const aes = await load('aes');
const folder = new URL('../fixtures/header-prose/', import.meta.url);
const source = await readFile(new URL('query-inventory.aeon', folder), 'utf8');
const published = await readFile(new URL('../query-inventory.aeon', folder), 'utf8');
const line = '  note:trimtick = >`';
assert.equal(published.split(line).length, 2);
assert.equal(source, published.replace(line, '  note:prose = >`'));
const options = { datatypePolicy: 'allow_custom' };
const doc = core.inspectAeon(source, options);
assert.equal(core.checkDocumentConformance(doc), null);
const { events } = aes.adaptTypeScriptAssignmentEventsToPortableAes(doc.events, {
  includeHeaders: true, headerMapping: 'revised',
});
const stream = { context: { projection: 'aeon.document.v1' }, events };
const nodes = { nodes: 'tagged' };
const consumer = createHeaderProseConsumer(core, aes);
function verify(namespace) {
  for (const [path, text] of [['$.types.note', 'hello trimtick'], ['$.types.summary', 'hello prose']]) {
    const selection = resolveAddress(path, namespace);
    assert.equal(selection.bindings.length, 1);
    assert.deepEqual(namespace.record(selection.bindings[0]), {
      path, kind: 'ProseLiteral', value: text, datatype: 'prose', generics: [], clarifiers: [],
    });
  }
}
verify(consumer.fromSource(source, options));
for (const [suffix, encode, decode] of [
  ['telex.aes', aes.encodeTelex2, aes.decodeTelex2],
  ['film.hex', aes.encodeFilm2, aes.decodeFilm2],
]) {
  const bytes = Buffer.from(encode(stream, nodes));
  assert.deepEqual(Buffer.from(encode(stream, nodes)), bytes);
  const roundTrip = decode(bytes, nodes);
  assert.deepEqual(roundTrip.events, events);
  verify(consumer.fromStream(roundTrip));
  const data = suffix === 'film.hex' ? Buffer.from(bytes.toString('hex') + '\n') : bytes;
  const output = new URL('query-inventory.' + suffix, folder);
  if (process.argv[2] === '--write') await writeFile(output, data);
  assert.deepEqual(await readFile(output), data);
  console.log(suffix, events.length, 'events verified');
}
