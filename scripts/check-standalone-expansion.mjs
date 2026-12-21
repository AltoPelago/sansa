// Partial checks of structural binding and expansion only. Full S1 qualification
// also requires Path Query, Transform and detached capture through public APIs.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { observeExpansion } from './standalone-cts-adapter.mjs';

const root = resolve(process.env.CTS, 'cts/sansa/v1');
const manifest = JSON.parse(readFileSync(resolve(root, 'sansa-standalone-cts.v1.next.json')));
const bytes = readFileSync(resolve(root, 'suites/standalone-candidate.json'));
assert.equal(createHash('sha256').update(bytes).digest('hex'), manifest.suites[0].content_sha256);
const { fixtures, tests } = JSON.parse(bytes);
const cases = tests.filter(row => row.input.case === 'S1');
assert.deepEqual(cases.map(row => row.id), ['s1-local-reorder', 's1-query-order', 's1-detached-rename']);

function check(observation, input, expected) {
  assert.equal(observation.complete, true);
  assert.deepEqual(observation.paths.map(path => path.ids), expected.paths);
  if (expected.start) assert.equal(observation.start, expected.start);
  for (const path of observation.paths) {
    assert.equal(path.depth, path.ids.length);
    const edges = path.ids.map(id => input.edges.findIndex(edge => edge.id === id));
    assert(edges.every(index => index >= 0));
    assert.deepEqual(path.evidence, edges.map(index => '$.edges[' + index + ']'));
    const target = input.edges[edges.at(-1)].target;
    assert.equal(path.end, '$.people[' + input.people.findIndex(row => row.id === target) + ']');
  }
}

for (const { id, input, expected } of cases) {
  for (const explicit of [false, true]) {
    const first = structuredClone({ ...input, people: fixtures[input.people] });
    const before = await observeExpansion(first, explicit);
    check(before, first, expected.before ?? expected);
    if (input.peopleOrder) {
      const second = { ...first, people: input.peopleOrder.map(i => ({ ...first.people[i] })),
        edges: input.edgeOrder.map(i => first.edges[i]) };
      if (input.rename) second.people.find(row => row.id === input.rename.id).name = input.rename.name;
      const after = await observeExpansion(second, explicit);
      assert.notEqual(before.snapshot, after.snapshot);
      check(after, second, expected.after);
    }
  }
  console.log('Expansion only, default and explicit limits passed', id);
}
