import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateQuery, resolveAddress } from '@altopelago/sansa';
import { createNamespace, openView } from '@altopelago/sansa/namespaces';
import { resolveValues, queryValues, distinctBindings, countValues, sameBinding } from '@altopelago/sansa/semantic-values';

async function open(t, namespaceId = 'staff', snapshotId = '12') {
  const locations = new Map();
  const add = (address, data) => {
    const b = { address, ...data };
    locations.set(b, { canonicalAddress: address, bindingId: String(locations.size) });
    return b;
  };
  const people = ['Zoe', 'X', 'Carol', 'Carol'].map((value, i) => {
    const address = '$.people[' + i + ']';
    const name = add(address + '.name', { name: 'name', semanticType: 'string', value });
    return add(address, { index: i, children: [name] });
  });
  const list = add('$.people', { name: 'people', children: people });
  const root = add('$', { children: [list] });
  const parent = b => b === root ? undefined : b === list ? root : list;
  const selection = { definition: { id: 'people', version: '1' }, root: { kind: 'fresh' },
    exposureRef: namespaceId, profiles: { valueSemantics: 'aeon.value.default.v1' }, mounts: {} };
  const provider = createNamespace({
    scope: { namespaceId, snapshotId, selection }, namespace: { root, parent, value: b => b.value },
    capabilities: ['query', 'resolve', 'parent'], location: b => locations.get(b),
  });
  const { view } = await openView(provider, {
    sourcePin: snapshotId, selection, required: ['query', 'resolve', 'parent'], assurance: 'ordinary',
  }, { schedule: 'prepared', checkActive() {}, charge() {} });
  t.after(() => view.close());
  return view;
}

function ok(result) {
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  return result.value;
}

test('identities include namespace and snapshot, independent of text or evaluation', async t => {
  const view = await open(t);
  const names = v => ok(resolveValues(v, '$.people.*.name'));
  const a = names(view);
  const b = names(view);
  const name = a.occurrences[2].value;
  assert(sameBinding(name, b.occurrences[2].value));
  assert.notEqual(a.envelope.evaluation, b.envelope.evaluation);
  assert(!sameBinding(name, a.occurrences[3].value));
  assert(!sameBinding(name, names(await open(t, 'other')).occurrences[2].value));
  assert(!sameBinding(name, names(await open(t, 'staff', '13')).occurrences[2].value));
  assert.equal(name.canonicalAddress, '$.people[2].name');
  assert.equal(name.binding, resolveAddress(name.canonicalAddress, view.namespace).bindings[0]);
});

test('original input ordinals survive filtering, stable ordering, offset and limit', async t => {
  const view = await open(t);
  const source = 'from $.people.* where .name != "X" order by .name offset 1 limit 2 select .name';
  const plain = evaluateQuery(source, view.namespace);
  const set = ok(queryValues(view, source));
  assert.deepEqual(set.occurrences.map(row => row.origins[0].ordinal), [3, 0]);
  assert.equal(set.envelope.valueProfile, 'aeon.value.default.v1');
  for (const [i, { value: record, origins }] of set.occurrences.entries()) {
    assert.equal(record.candidate.binding, plain.results[i].binding);
    assert.equal(record.valueAddress, plain.results[i].valueAddress);
    assert.equal(record.selected.occurrences[0].value.binding, plain.results[i].value.bindings[0]);
    assert.equal(origins[0].evaluation, set.envelope.evaluation);
    assert.deepEqual(record.selected.occurrences[0].origins, [{ ...origins[0], child: 0 }]);
    assert(!('origins' in plain.results[i]));
  }
});

test('repeated parents retain each origin until explicit consolidation', async t => {
  const view = await open(t);
  const source = '$.people.*.^';
  const parents = ok(resolveValues(view, source));
  const limits = { maxInputs: 4, maxResults: 1 };
  assert.equal(countValues(parents, limits).value, 4);
  const distinct = distinctBindings(parents, limits);
  assert.equal(countValues(distinct, limits).value, 1);
  assert.deepEqual(distinct.occurrences[0].origins.map(o => o.ordinal), [0, 1, 2, 3]);
  assert.deepEqual(distinctBindings(distinct, limits).occurrences, distinct.occurrences);
  const records = ok(queryValues(view, 'from ' + source + ' offset 1 limit 2 select .'));
  assert.deepEqual(records.occurrences.map(r => r.origins[0].ordinal), [1, 2]);
  assert.equal(records.occurrences[0].value.selected.occurrences.length, 1);
  assert.throws(() => distinctBindings(parents, { ...limits, maxResults: 0 }), { code: 'exhausted' });
  assert.throws(() => countValues(parents, { maxInputs: 3 }), { code: 'exhausted' });
});

test('nested, missing, scalar and constructed projections keep their own shapes', async t => {
  const view = await open(t);
  const first = source => ok(queryValues(view, source)).occurrences[0].value;
  const many = first('from $.people select .*');
  assert.deepEqual(many.selected.occurrences.map(x => x.origins[0].child), [0, 1, 2, 3]);
  const missing = first('from $.people.* select .email');
  assert.deepEqual(missing.selected.occurrences, []);
  const scalar = first('from $.people.* select 1');
  assert.equal(scalar.selected.type, 'scalar');
  const object = first('from $.people.* select { name = .name }');
  assert.deepEqual(object.selected.value, { name: 'Zoe' });
  for (const record of [many, missing, scalar, object]) assert(!('valueAddress' in record));
});

test('coverage survives empty results, consolidation and counting', async t => {
  const view = await open(t);
  const coverage = { complete: false, reasons: ['bounded', 'bounded'] };
  const source = 'from $.people.* where .name == "Nobody" select .';
  for (const set of [ok(queryValues(view, source, {}, coverage)),
    distinctBindings(ok(resolveValues(view, '$.missing', {}, coverage)), { maxInputs: 0, maxResults: 0 })]) {
    const count = countValues(set, { maxInputs: 0 });
    assert.equal(count.value, 0);
    assert.equal(count.envelope.complete, false);
    assert.deepEqual(count.envelope.reasons, ['bounded']);
    assert.equal(count.envelope.operations.at(-1), 'count');
  }
  assert.equal(countValues(ok(queryValues(view, source)), { maxInputs: 0 }).envelope.complete, true);
  assert.throws(() => queryValues(view, source, {}, { complete: true, reasons: ['gap'] }), TypeError);
});

test('errors have no partial collection, foreign contexts and closed views fail', async t => {
  const view = await open(t);
  const source = 'from $.people.* select .';
  for (const result of [resolveValues(view, '$.people.*', { maxBindings: 1 }),
    queryValues(view, source, { budget: { maxResultRecords: 1 } }), queryValues(view, 'bad')]) {
    assert.equal(result.ok, false);
    assert(result.errors.length > 0);
    assert(!('value' in result));
  }
  const other = await open(t, 'directory');
  assert.throws(() => resolveValues(view, '?', { contextualRoot: other.namespace.root }), { code: 'invalid-mapping' });
  const set = ok(queryValues(view, source));
  await view.close();
  assert.throws(() => countValues(set, { maxInputs: 4 }), { code: 'unavailable' });
  assert.throws(() => queryValues(view, source), { code: 'unavailable' });
});

test('a query cannot silently replace the pinned value profile', async t => {
  const view = await open(t);
  assert.throws(() => queryValues(view, 'from $.people.* select .', { valueSemantics: 'natural-ascii' }),
    { code: 'incompatible' });
});

test('record limits apply before counting nested bindings and leave no partial result', async t => {
  const view = await open(t);
  const options = { budget: { maxResultRecords: 1 } };
  const records = ok(queryValues(view, 'from $.people select .*', options, { complete: false }));
  assert.equal(countValues(records, { maxInputs: 1 }).value, 1);
  const children = records.occurrences[0].value.selected;
  assert.equal(countValues(children, { maxInputs: 4 }).value, 4);
  assert.deepEqual(children.envelope.reasons, ['incomplete']);
  assert.throws(() => distinctBindings(children, { maxInputs: 4, maxResults: 3 }), { code: 'exhausted' });
  assert.equal(queryValues(view, 'from $.people.* select .', options).ok, false);
});

test('semantic reads honour inherited and non-enumerable host options', async t => {
  const view = await open(t);
  class Options {
    get valueSemantics() { return 'natural-ascii'; }
  }
  const source = 'from $.people.* order by .name select .';
  assert.throws(() => queryValues(view, source, new Options()), { code: 'incompatible' });
  const hidden = Object.defineProperty({}, 'budget', { value: { maxResultRecords: 0 } });
  assert.equal(queryValues(view, source, hidden).errors[0].code, 'SANSA_QUERY_BUDGET_EXCEEDED');
  const contextualRoot = resolveAddress('$.people[1]', view.namespace).bindings[0];
  const inherited = Object.create({ resolve: Object.create({ contextualRoot }) });
  const set = ok(queryValues(view, 'from ? select .', inherited));
  assert.equal(set.occurrences[0].value.candidate.binding, contextualRoot);
  assert.equal(set.envelope.context.canonicalAddress, contextualRoot.address);
});

test('each contextual root is read once for both provenance and selection', async t => {
  const view = await open(t);
  const people = resolveAddress('$.people.*', view.namespace).bindings;
  for (const query of [false, true]) {
    let reads = 0;
    const options = { get contextualRoot() { return people[reads++]; } };
    const set = query ? ok(queryValues(view, 'from ? select .', { resolve: options }))
      : ok(resolveValues(view, '?', options));
    const first = set.occurrences[0].value;
    assert.equal(reads, 1);
    assert.equal((query ? first.candidate : first).canonicalAddress, set.envelope.context.canonicalAddress);
  }
});
