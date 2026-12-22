import test from 'node:test';
import assert from 'node:assert/strict';

test('custom JSON survives composer edits until reset, untouched JSON follows composer', async t => {
  class Element {
    children = [];
    append(...nodes) { this.children.push(...nodes); }
    setAttribute() {}
    replaceChildren() { this.children = []; }
  }
  const nodes = new Map();
  function get(id) {
    if (!nodes.has(id)) nodes.set(id, new Element());
    return nodes.get(id);
  }
  globalThis.document = { getElementById: get, createElement: () => new Element(), addEventListener() {} };
  t.after(() => { delete globalThis.document; });
  await import('../tools/playground/strings.mjs');
  const index = get('fields').children[1].children[0];
  const json = get('json');
  get('raw').onclick();
  const initial = json.value;
  get('compose').onclick();
  index.value = '-1';
  index.oninput();
  get('raw').onclick();
  assert.equal(JSON.parse(json.value).input.operands[1].value, '-1');
  json.value = 'unfinished draft';
  json.oninput();
  get('compose').onclick();
  index.value = '2';
  index.oninput();
  get('raw').onclick();
  assert.equal(json.value, 'unfinished draft');
  get('reset').onclick();
  get('raw').onclick();
  assert.equal(json.value, initial);
});
