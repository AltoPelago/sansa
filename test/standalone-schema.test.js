import test from 'node:test';
import assert from 'node:assert/strict';
import { createLocalGraph, queryRelationships } from '@altopelago/sansa/graph';
import { createNamespace, openLocalView, openView } from '@altopelago/sansa/namespaces';
import { resolveValues } from '@altopelago/sansa/semantic-values';

const edge = { source: '$.alice', target: '$.bob', evidence: '$.first',
  predicate: { type: 'string', value: 'knows' } };
const free = { id: 'friends', version: '1', assertions: [edge] };
const constrained = { id: 'contacts', version: '1', schemaVersions: ['2'], assertions: [
  { source: '$.bob', target: '$.carol', evidence: '$.second', predicate: { type: 'symbol', value: 'knows' } },
], predicateTypes: ['symbol'] };

async function fixture(t, schemaVersion, provider = false) {
  const reads = { children: 0, identities: 0 };
  const children = ['alice', 'bob', 'carol', 'first', 'second'].map(name => ({ name, address: '$.' + name }));
  const root = { address: '$', get children() { reads.children++; return children; } };
  const selection = { definition: { id: 'people', version: '2' }, exposureRef: 'ordinary',
    profiles: schemaVersion === undefined ? {} : { schemaVersion }, mounts: {}, root: { kind: 'fresh' } };
  const prepared = {
    scope: { namespaceId: 'local', snapshotId: '2', selection },
    capabilities: ['resolve', 'graph-step', 'query', 'structural-identity'],
    namespace: { root, identity(b) { reads.identities++; return b.name; } },
    location: b => ({ bindingId: b.address, canonicalAddress: b.address }),
  };
  const { view } = provider ? await openView(createNamespace(prepared), {
    sourcePin: '2', selection, required: prepared.capabilities, assurance: 'ordinary',
  }, { schedule: 'prepared', checkActive() {}, charge() { assert.fail(); } }) : await openLocalView(prepared);
  t.after(() => view.close());
  return { view, reads };
}

for (const provider of [false, true]) {
  test('applicability precedes all evidence reads on ' + (provider ? 'prepared providers' : 'local views'), async t => {
    const { view, reads } = await fixture(t, undefined, provider);
    const empty = resolveValues(view, '$.missing').value;
    assert.equal(empty.occurrences.length, 0);
    reads.children = 0;
    let assertions = 0;
    const first = { ...free, get assertions() { assertions++; return [edge]; } };
    const open = (specs, options) => createLocalGraph(view, specs, options).expand(empty, { depth: 1 });
    for (const specs of [constrained, [first, constrained], [constrained, first]]) {
      for (const schemaVersion of [undefined, '1', '02']) {
        assert.throws(() => open(specs, { schemaVersion }), { code: 'unsupported' });
      }
    }
    for (const schemaVersions of [[], ['2', '2'], [2], [''], ['2', , '3'], null, '2', undefined]) {
      assert.throws(() => open([first, { ...constrained, schemaVersions }], { schemaVersion: '2' }),
        { code: 'invalid-mapping' });
    }
    for (const schemaVersion of [null, '', 2]) {
      assert.throws(() => open(first, { schemaVersion }), { code: 'invalid-mapping' });
    }
    assert.equal(assertions, 0);
    assert.equal(reads.children, 0);
    const plain = open(first);
    assert.equal(plain.envelope.complete, true);
    assert(!Object.hasOwn(plain.envelope, 'schemaVersion'));
    assert.equal(plain.envelope.declaration.id, free.id);
    assert(reads.children > 0);
    const accepted = open([first, constrained], { schemaVersion: '2' });
    assert.equal(accepted.envelope.schemaVersion, '2');
    assert.equal(accepted.occurrences.length, 0);
    assert.equal(assertions, 2);
  });

  test('view pin, declaration order and typed predicates on ' + (provider ? 'prepared providers' : 'local views'), async t => {
    const { view, reads } = await fixture(t, '2', provider);
    for (const specs of [free, constrained, [free, constrained]]) {
      assert.throws(() => createLocalGraph(view, specs, { schemaVersion: '1' }), { code: 'incompatible' });
    }
    assert.throws(() => createLocalGraph(view, [free, { ...constrained, schemaVersions: ['1'] }]),
      { code: 'unsupported' });
    assert.equal(reads.children, 0);
    const versions = ['1', '2'];
    const graph = createLocalGraph(view, [{ ...constrained, schemaVersions: versions }, free]);
    versions.pop();
    const all = graph.enumerate();
    assert.equal(all.envelope.schemaVersion, '2');
    assert.equal(all.envelope.declaration, undefined);
    assert.deepEqual(all.envelope.declarations.map(d => d.id), ['contacts', 'friends']);
    assert.deepEqual(all.occurrences.map(o => o.value.declaration), all.envelope.declarations);
    assert.deepEqual(all.envelope.declarations[0].schemaVersions, ['1', '2']);
    assert(Object.isFrozen(all.envelope.declarations[0].schemaVersions));
    assert.equal(queryRelationships(all, { equals: edge.predicate }).ok, false);
    const narrowed = graph.enumerate({ predicateType: 'string' });
    assert.equal(queryRelationships(narrowed, { equals: edge.predicate }).value.occurrences.length, 1);
    const starts = resolveValues(view, '$.alice').value;
    const paths = graph.expand(starts, { depth: 2 });
    assert.deepEqual(paths.occurrences[1].value.steps.map(s => s.relationship.declaration.id),
      ['friends', 'contacts']);
    const agreed = createLocalGraph(view, constrained, { schemaVersion: '2' });
    assert.equal(agreed.enumerate().envelope.schemaVersion, '2');
  });
}

test('a shared evidence binding keeps its separate declaration and path identities', async t => {
  const { view } = await fixture(t, '2');
  const other = { ...free, id: 'other', schemaVersions: ['2'] };
  const graph = createLocalGraph(view, [free, other]);
  const starts = resolveValues(view, '$.alice').value;
  const paths = graph.oneHop(starts);
  const [a, b] = paths.occurrences.map(o => o.value.steps[0].relationship);
  assert.equal(a.evidence.binding, b.evidence.binding);
  assert.notEqual(a.declaration, b.declaration);
  assert.deepEqual([a.declaration.id, b.declaration.id], ['friends', 'other']);
  assert.throws(() => createLocalGraph(view, [free, { ...other, assertions: [edge, edge] }]),
    { code: 'invalid-mapping' });
  assert.throws(() => createLocalGraph(view, [free, free]), { code: 'invalid-mapping' });
  assert.throws(() => createLocalGraph(view, []), { code: 'invalid-mapping' });
});
