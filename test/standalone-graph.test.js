import test from 'node:test';
import assert from 'node:assert/strict';
import { createLocalGraph, queryRelationships, RELATIONSHIP_QUERY } from '@altopelago/sansa/graph';
import { openLocalView } from '@altopelago/sansa/namespaces';
import { resolveValues, countValues, sameBinding } from '@altopelago/sansa/semantic-values';

const edge = { source: '$.alice', target: '$.bob', evidence: '$.first',
  predicate: { type: 'string', value: 'knows' } };
const declaration = (assertions = [edge]) => ({ id: 'friends', version: '1', assertions });

async function local(t, capabilities = ['resolve', 'graph-step'], profiles = {}) {
  const children = ['alice', 'bob', 'first', 'second'].map(name => ({ name, address: '$.' + name }));
  const root = { address: '$', children };
  const { view } = await openLocalView({
    scope: { namespaceId: 'local', snapshotId: '1', selection: {
      definition: { id: 'test', version: '1' }, exposureRef: 'test',
      profiles, mounts: {}, root: { kind: 'fresh' },
    } },
    capabilities, namespace: { root },
    location: b => ({ bindingId: b.address, canonicalAddress: b.address }),
  });
  t.after(() => view.close());
  return view;
}

test('independent evidence preserves parallel assertions, encounter order and self-loops', async t => {
  const view = await local(t);
  const graph = createLocalGraph(view, declaration([edge, { ...edge, evidence: '$.second' },
    { ...edge, target: '$.alice', evidence: '$.alice' }]));
  const all = graph.enumerate();
  const starts = resolveValues(view, '$.alice').value;
  const paths = graph.oneHop(starts);
  assert.equal(countValues(all).value, 3);
  assert.equal(countValues(paths).value, 3);
  assert.notEqual(all.envelope.evaluation, paths.envelope.evaluation);
  assert.deepEqual(all.occurrences.map(r => r.value.evidence.canonicalAddress), ['$.first', '$.second', '$.alice']);
  for (const [i, path] of paths.occurrences.entries()) {
    assert.equal(path.value.steps[0].relationship, all.occurrences[i].value);
    assert.equal(path.origins[0].contributors, starts.occurrences[0].origins);
    assert.equal(path.origins[0].evaluation, paths.envelope.evaluation);
    assert.equal(path.value.steps[0].predicate.type, 'string');
    assert(Object.isFrozen(path.value.steps));
  }
  assert(sameBinding(paths.occurrences[2].value.end, starts.occurrences[0].value));
  assert.throws(() => graph.enumerate({ maxResults: 2 }), { code: 'exhausted', used: 2, refused: 3 });
  assert.throws(() => graph.oneHop(starts, { maxResults: 1 }), { code: 'exhausted', used: 1, refused: 2 });
});

test('one hop rejects mismatched owners, copied sets, incomplete input and closed views', async t => {
  const view = await local(t);
  const graph = createLocalGraph(view, declaration());
  const other = await local(t);
  const starts = resolveValues(view, '$.alice').value;
  for (const invalid of [resolveValues(other, '$.alice').value, { ...starts },
    resolveValues(view, '$.alice', {}, { complete: false }).value]) {
    assert.throws(() => graph.oneHop(invalid), { code: 'incompatible' });
  }
  await view.close();
  assert.throws(() => graph.oneHop(starts), { code: 'unavailable' });
  assert.throws(() => graph.enumerate(), { code: 'unavailable' });
});

test('check scan work on misses independently of emitted paths and start limits', async t => {
  const view = await local(t);
  const graph = createLocalGraph(view, declaration());
  const bob = resolveValues(view, '$.bob').value;
  assert.throws(() => graph.oneHop(bob, { maxExamined: 0 }), { code: 'exhausted' });
  assert.throws(() => graph.oneHop(bob, { maxStarts: 0 }), { code: 'exhausted' });
  assert.throws(() => graph.oneHop(bob, { maxResults: Infinity }), RangeError);
  const empty = graph.oneHop(bob, { maxExamined: 1, maxResults: 0 });
  assert.equal(empty.envelope.complete, true);
  assert.equal(countValues(empty).value, 0);
  assert.equal(empty.envelope.starts, bob);
  assert.equal(empty.envelope.limits.maxResults, 0);
  assert.equal(graph.enumerate().occurrences.length, 1);
});

test('reject duplicate evidence, missing or noncanonical targets, unsupported types and capabilities', async t => {
  const view = await local(t);
  for (const assertions of [[edge, edge], [{ ...edge, target: '$.missing' }], [{ ...edge, target: '$.*' }]]) {
    assert.throws(() => createLocalGraph(view, declaration(assertions)), { code: 'invalid-mapping' });
  }
  const symbolic = { ...edge, predicate: { type: 'symbol', value: 'knows' } };
  assert.throws(() => createLocalGraph(view, declaration([symbolic])), { code: 'unsupported' });
  const plain = await local(t, ['resolve']);
  assert.throws(() => createLocalGraph(plain, declaration()), { code: 'unsupported' });
  const oversized = [edge];
  Object.defineProperty(oversized, 0, { get() { assert.fail('mapping read before admission'); } });
  assert.throws(() => createLocalGraph(view, declaration(oversized), { maxRelationships: 0 }), { code: 'exhausted' });
});

const string = value => ({ type: 'string', value });
const symbol = value => ({ type: 'symbol', value });
const toggle = value => ({ type: 'toggle', value });
const typedCapabilities = ['resolve', 'query', 'graph-step'];

function typedGraph(view, predicates, predicateTypes = ['string', 'symbol', 'toggle']) {
  const assertions = predicates.map((predicate, i) => ({
    ...edge, predicate, evidence: ['$.first', '$.second', '$.alice', '$.bob'][i],
  }));
  return createLocalGraph(view, { ...declaration(assertions), predicateTypes });
}

test('typed declarations preserve exact symbol payloads and distinct toggles through Steps and Query', async t => {
  const view = await local(t, typedCapabilities);
  const predicates = [symbol('é'), symbol('e\u0301'), toggle('yes'), toggle('on')];
  const graph = typedGraph(view, predicates);
  const paths = graph.oneHop(resolveValues(view, '$.alice').value);
  assert.deepEqual(paths.occurrences.map(item => item.value.steps[0].predicate), predicates);
  for (const [index, equals] of predicates.entries()) {
    const subset = graph.enumerate({ predicateType: equals.type });
    const result = queryRelationships(subset, { equals });
    assert(result.ok);
    assert.equal(countValues(result.value).value, 1);
    const [row] = result.value.occurrences;
    assert.equal(row.origins[0].source.ordinal, index);
    assert.equal(row.value.candidate, paths.occurrences[index].value.steps[0].relationship);
    assert.equal(row.value.selected, row.value.candidate);
  }
});

test('mixed Query fails atomically after a match and narrowing preserves both ordinal spaces', async t => {
  const view = await local(t, typedCapabilities);
  const equals = string('knows');
  const graph = typedGraph(view, [equals, symbol('knows'), string('likes'), equals]);
  const all = graph.enumerate();
  assert.deepEqual(queryRelationships(all, { equals }), { ok: false, error: 'incompatible-comparison' });
  const narrowed = graph.enumerate({ predicateType: 'string' });
  const { value } = queryRelationships(narrowed, { equals });
  assert.equal(value.envelope.query, RELATIONSHIP_QUERY);
  assert.equal(value.envelope.valueProfile, 'aeon.value.default.v1');
  assert.equal(value.envelope.predicateType, 'string');
  assert.equal(value.envelope.inputEvaluation, narrowed.envelope.evaluation);
  assert.deepEqual(value.occurrences.map(({ origins: [o] }) => [o.ordinal, o.source.ordinal]), [[0, 0], [2, 3]]);
  assert.equal(value.occurrences[1].value.selected, all.occurrences[3].value);
  assert.equal(all.occurrences.length, 4);
  const empty = queryRelationships(graph.enumerate({ predicateType: 'toggle' }), { equals: toggle('off') });
  assert.equal(empty.value.envelope.complete, true);
  assert.equal(countValues(empty.value).value, 0);
  assert.throws(() => queryRelationships({ ...all }, { equals }), { code: 'incompatible' });
  await view.close();
  assert.throws(() => queryRelationships(narrowed, { equals }), { code: 'unavailable' });
  assert.throws(() => countValues(value), { code: 'unavailable' });
});

test('predicate admission rejects unsupported domains and invalid tokens before narrowing', async t => {
  const view = await local(t);
  for (const value of [true, 'true', 'YES', 1]) {
    assert.throws(() => typedGraph(view, [string('first'), toggle(value)]), { code: 'invalid-mapping' });
  }
  for (const types of [[], ['string', 'string'], ['boolean'], ['number']]) {
    assert.throws(() => typedGraph(view, [], types), { code: 'unsupported' });
  }
  const incompatible = await local(t, typedCapabilities, { valueSemantics: 'other' });
  assert.throws(() => typedGraph(incompatible, [string('a')]), { code: 'unsupported' });
  const graph = typedGraph(view, [symbol('knows')], ['symbol']);
  assert.throws(() => graph.enumerate({ predicateType: 'string' }), { code: 'unsupported' });
  const set = graph.enumerate();
  assert.throws(() => queryRelationships(set, { equals: symbol('knows') }), { code: 'unsupported' });
});

test('typed budgets charge narrowed outputs and all Query inputs, including rejected candidates', async t => {
  const view = await local(t, typedCapabilities);
  const equals = string('knows');
  const graph = typedGraph(view, [symbol('knows'), string('likes'), equals, equals]);
  const set = graph.enumerate({ predicateType: 'string', maxResults: 3 });
  assert.equal(set.occurrences.length, 3);
  assert.throws(() => graph.enumerate({ predicateType: 'string', maxResults: 2 }),
    { code: 'exhausted', used: 2, refused: 3 });
  assert.throws(() => queryRelationships(set, { equals, maxInputs: 2 }), { code: 'exhausted' });
  assert.throws(() => queryRelationships(set, { equals, maxResults: 1 }),
    { code: 'exhausted', used: 1, refused: 2 });
  const result = queryRelationships(set, { equals, maxInputs: 3, maxResults: 2 });
  assert.equal(countValues(result.value).value, 2);
  assert.equal(queryRelationships(set, { equals: string('other'), maxResults: 0 }).value.occurrences.length, 0);
});

test('enumeration bounds rejected candidates independently from emitted relationships', async t => {
  const view = await local(t, typedCapabilities);
  const graph = typedGraph(view, [symbol('a'), string('b'), symbol('c')]);
  const none = { predicateType: 'toggle', maxResults: 0 };
  for (const maxExamined of [0, 1, 2]) {
    assert.throws(() => graph.enumerate({ ...none, maxExamined }), { code: 'exhausted' });
  }
  assert.throws(() => graph.enumerate({ predicateType: 'string', maxExamined: 2, maxResults: 1 }),
    { code: 'exhausted' });
  const empty = graph.enumerate({ ...none, maxExamined: 3 });
  assert.equal(empty.envelope.limits.maxExamined, 3);
  assert.equal(countValues(empty).value, 0);
  assert.equal(typedGraph(view, []).enumerate({ maxExamined: 0 }).occurrences.length, 0);
  assert.throws(() => graph.enumerate({ maxExamined: -1 }), RangeError);
});

test('relationship equality avoids materializing long literal arrays on mismatches', async t => {
  const view = await local(t, typedCapabilities);
  const literal = '𐀀'.repeat(8192);
  const graph = typedGraph(view, [string('x'), string('y'), symbol('x'), symbol('y')]);
  const original = Array.from;
  let expansions = 0;
  try {
    Array.from = function (value, ...args) {
      if (value === literal) expansions++;
      return original.call(this, value, ...args);
    };
    for (const type of ['string', 'symbol']) {
      const input = graph.enumerate({ predicateType: type });
      const result = queryRelationships(input, { equals: { type, value: literal }, maxResults: 0 });
      assert.equal(countValues(result.value).value, 0);
    }
  } finally {
    Array.from = original;
  }
  assert.equal(expansions, 0);
});
