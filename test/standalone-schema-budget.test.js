import test from 'node:test';
import assert from 'node:assert/strict';
import { createLocalGraph } from '@altopelago/sansa/graph';
import { openLocalView } from '@altopelago/sansa/namespaces';

async function fixture(t) {
  const children = ['alice', 'bob', 'first', 'second'].map((id, index) =>
    ({ id, index, address: '$[' + index + ']' }));
  let reads = 0;
  const { view } = await openLocalView({
    scope: { namespaceId: 'local', snapshotId: '1', selection: {
      definition: { id: 'test', version: '1' }, exposureRef: 'ordinary',
      profiles: {}, mounts: {}, root: { kind: 'fresh' },
    } },
    capabilities: ['resolve', 'graph-step', 'structural-identity'],
    namespace: { root: { address: '$', children }, identity(b) { reads++; return b.id; } },
    location: b => ({ bindingId: b.address, canonicalAddress: b.address }),
  });
  t.after(() => view.close());
  return { view, reads: () => reads };
}

test('declarations share construction limits and structural selector lookups', async t => {
  const { view, reads } = await fixture(t);
  const selector = id => '$.\\' + id + '\\';
  const declarations = ['first', 'second'].map(id => ({
    id, version: '1', schemaVersions: ['2', '3'], mapping: 'local-identity-v1',
    assertions: [{ evidence: selector(id), source: selector('alice'), target: selector('bob'),
      predicate: { type: 'string', value: 'knows' } }],
  }));
  const limits = { schemaVersion: '2', maxDeclarations: 2, maxSchemaVersions: 4,
    maxRelationships: 2, maxIdentityInspections: 16 };
  const build = opts => createLocalGraph(view, declarations, { ...limits, ...opts });
  for (const key of ['maxDeclarations', 'maxSchemaVersions', 'maxRelationships']) {
    assert.throws(() => build({ [key]: limits[key] - 1 }), { code: 'exhausted' });
    assert.equal(reads(), 0);
  }
  assert.throws(() => build({ maxIdentityInspections: 15 }), { code: 'exhausted' });
  assert.equal(reads(), 15);
  const before = reads();
  const all = build().enumerate();
  assert.equal(reads() - before, 16);
  assert.equal(all.occurrences.length, 2);
  assert.equal(all.envelope.limits.maxSchemaVersions, 4);
  assert.throws(() => build().enumerate({ maxExamined: 1 }), { code: 'exhausted' });
});

test('oversized declaration and schema lists fail before reading their elements', async t => {
  const { view } = await fixture(t);
  for (const length of [8, 64]) {
    const list = Array(length);
    Object.defineProperty(list, '0', { get() { assert.fail('read before admission'); } });
    assert.throws(() => createLocalGraph(view, list, { maxDeclarations: 1 }), { code: 'exhausted' });
    assert.throws(() => createLocalGraph(view,
      { id: 'friends', version: '1', schemaVersions: list, assertions: [] },
      { schemaVersion: '2', maxSchemaVersions: 1 }), { code: 'exhausted' });
  }
});
