import assert from 'node:assert/strict';
import test from 'node:test';
import { getQueryValueMetadata, getQueryObjectFieldMetadata } from '@altopelago/sansa/query-metadata';
import { evaluateQuery, resolveAddress } from '@altopelago/sansa';
import { createNamespace, openView } from '@altopelago/sansa/namespaces';
import { resolveValues, queryValues, materializeResults, selectedBindings, distinctBindings, countValues, sameBinding } from '@altopelago/sansa/semantic-values';

async function open(t, namespaceId = 'staff', snapshotId = '12', payload = value => ({ semanticType: 'string', value })) {
  const locations = new Map();
  const add = (address, data) => {
    const b = { address, ...data };
    locations.set(b, { canonicalAddress: address, bindingId: String(locations.size) });
    return b;
  };
  const people = ['Zoe', 'X', 'Carol', 'Carol'].map((value, i) => {
    const address = '$.people[' + i + ']';
    const name = add(address + '.name', { name: 'name', ...payload(value, i) });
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

test('replay after retirement keeps equal values at distinct locations and refuses uncaptured reads', async t => {
  const view = await open(t);
  const source = 'from $.people.* where .name == "Carol" select .name';
  const missing = 'from $.people.* select .email';
  const set = ok(queryValues(view, source));
  const options = { mode: 'bindings', maxUnits: 4, authorize: () => true };
  const names = materializeResults(set, options);
  const absence = materializeResults(ok(queryValues(view, missing)), options);
  const values = materializeResults(set, { ...options, mode: 'values' });
  await view.close();
  const historical = names.replay(source);
  assert.equal(historical.envelope.evaluation, set.envelope.evaluation);
  assert.deepEqual(historical.records.map(r => r.origins[0].ordinal), [2, 3]);
  assert.deepEqual(historical.records.map(r => r.candidate.canonicalAddress), ['$.people[2]', '$.people[3]']);
  const children = historical.records.map(r => r.selected.items[0]);
  assert.deepEqual(children.map(c => c.value), ['Carol', 'Carol']);
  assert.deepEqual(children.map(c => c.location.canonicalAddress), ['$.people[2].name', '$.people[3].name']);
  assert.notDeepEqual(children[0].location.identity, children[1].location.identity);
  assert.equal(children[0].semanticType, 'string');
  assert(!('binding' in children[0].location));
  assert(!('candidate' in values.read().records[0]));
  assert(!('location' in values.read().records[0].selected.items[0]));
  assert.throws(() => values.replay(source), { code: 'unavailable' });
  assert.throws(() => names.replay(missing), { code: 'unavailable' });
  assert(absence.replay(missing).records.every(r => r.selected.items.length === 0));
  const refreshed = await open(t, 'staff', '13');
  assert(!sameBinding(children[0].location, ok(queryValues(refreshed, source)).occurrences[0].value.selected.occurrences[0].value));
  assert.equal(names.read().envelope.scope.snapshotId, '12');
});

test('constructed captures detach values and recheck each use, including export', async t => {
  const view = await open(t);
  const source = 'from $.people.* limit 1 select { name = .name }';
  const rows = ok(queryValues(view, source, {}, { complete: false }));
  let permitted = true;
  const capture = materializeResults(rows, { mode: 'values', maxUnits: 3, authorize: () => permitted });
  rows.occurrences[0].value.selected.value.name = 'changed';
  await view.close();
  const detached = capture.exportValues();
  assert.deepEqual(detached, { complete: false, reasons: ['incomplete'], values: [{ name: 'Zoe' }] });
  assert.throws(() => { detached.values[0].name = 'modified'; }, TypeError);
  permitted = false;
  for (const read of [capture.read, capture.exportValues, () => capture.replay(source)]) {
    assert.throws(read, { code: 'denied' });
  }
  assert.equal(detached.values[0].name, 'Zoe');
  capture.dispose();
  permitted = true;
  assert.throws(capture.read, { code: 'unavailable' });
});

test('materialisation is atomic on work exhaustion, revocation and unsupported binding values', async t => {
  const view = await open(t);
  const options = { mode: 'bindings', maxUnits: 8, authorize: () => true };
  const rows = ok(queryValues(view, 'from $.people.* select .name'));
  assert.throws(() => materializeResults(rows, { ...options, maxUnits: 7 }), { code: 'exhausted' });
  let checks = 0;
  assert.throws(() => materializeResults(rows, { ...options, authorize: () => ++checks === 1 }), { code: 'denied' });
  assert.throws(() => materializeResults(rows, { ...options, authorize: async () => true }), { code: 'denied' });
  assert.throws(() => materializeResults(ok(queryValues(view, 'from $.people.* select .')), options), { code: 'unsupported' });
  const empty = ok(queryValues(view, 'from $.missing select .'));
  assert.deepEqual(materializeResults(empty, { ...options, maxUnits: 0 }).read().records, []);
  await view.close();
  assert.throws(() => materializeResults(rows, options), { code: 'unavailable' });
});

test('projected data rejects accessors without calling them and bounds nested copies', async t => {
  const view = await open(t);
  const rows = ok(queryValues(view, 'from $.people.* limit 1 select { name = .name }'));
  const object = rows.occurrences[0].value.selected.value;
  const options = { mode: 'values', maxUnits: 5, authorize: () => true };
  object.name = ['Carol', 'Alice'];
  const saved = materializeResults(rows, options);
  object.name.reverse();
  assert.deepEqual(saved.exportValues().values[0].name, ['Carol', 'Alice']);
  assert.throws(() => materializeResults(rows, { ...options, maxUnits: 4 }), { code: 'exhausted' });
  let reads = 0;
  Object.defineProperty(object, 'name', { get() { reads++; throw new Error('unexpected getter'); } });
  assert.throws(() => materializeResults(rows, options), { code: 'unsupported' });
  assert.equal(reads, 0);
});

test('capture uses Query scalar fallback and honours explicit null', async t => {
  const view = await open(t, 'staff', '12', (scalar, i) => i === 1
    ? { semanticType: 'null', nullReason: 'notSet', value: null, scalar }
    : { semanticType: 'string', scalar });
  const read = source => materializeResults(ok(queryValues(view, source)),
    { mode: 'bindings', maxUnits: 4, authorize: () => true }).replay(source).records;
  assert.equal(read('from $.people[0] where .name == "Zoe" select .name')[0].selected.items[0].value, 'Zoe');
  const item = read('from $.people.* limit 2 select .name')[1].selected.items[0];
  assert.equal(item.value, null);
  assert.equal(item.metadata.nullReason, 'notSet');
  assert.ok(Object.isFrozen(item.metadata));
});

test('protected captures retain exact Query descriptors separately from plain exports', async t => {
  const value = '9007199254740993';
  const view = await open(t, 'staff', '12', (_, i) => i
    ? { semanticType: 'string', value } : { semanticType: 'number', numericLexeme: value, value });
  for (const mode of ['bindings', 'values']) {
    const capture = expression => materializeResults(ok(queryValues(view,
      'from $.people.* limit 2 select ' + expression)), { mode, maxUnits: 8, authorize: () => true });
    const projected = capture('{ nested = { n = .name } }');
    const [a, b] = projected.read().records.map(row => getQueryObjectFieldMetadata(row.selected.value.nested).n);
    assert.equal(a.numericLexeme, value);
    assert.equal(b.semanticType, 'string');
    assert.deepEqual(getQueryObjectFieldMetadata(projected.exportValues().values[0].nested), {});
    assert.equal(getQueryValueMetadata(capture(value).read().records[0].selected).numericLexeme, value);
    assert.equal(capture('.name').read().records[0].selected.items[0].metadata.numericLexeme, value);
  }
});

test('selectedBindings keeps Query lineage and fresh positions across repetition and equal text', async t => {
  const view = await open(t);
  const rows = ok(queryValues(view, 'from $.people.* offset 2 select .name', {}, { complete: false }));
  const chosen = selectedBindings(rows, [1, 0, 1]);
  const groups = distinctBindings(chosen);
  assert.equal(countValues(chosen).value, 3);
  assert.equal(countValues(groups).value, 2);
  assert.equal(groups.envelope.complete, false);
  assert.deepEqual(groups.envelope.reasons, ['incomplete']);
  assert.deepEqual(groups.envelope.operations, ['query', 'selectedBindings', 'distinctBindings']);
  assert.notEqual(chosen.envelope.evaluation, rows.envelope.evaluation);
  assert.deepEqual(groups.occurrences.map(item => item.origins.map(o => o.ordinal)), [[0, 2], [1]]);
  assert.deepEqual(chosen.occurrences.map(item => item.origins[0].source.ordinal), [3, 2, 3]);
  assert.equal(chosen.occurrences[0].origins[0].source, rows.occurrences[1].value.selected.occurrences[0].origins[0]);
  assert.equal(countValues(selectedBindings(rows, [])).value, 0);
  for (const bad of [-1, 0.5, 2]) assert.throws(() => selectedBindings(rows, [bad]), RangeError);
  assert.throws(() => selectedBindings(rows, [0], { maxInputs: 1, maxResults: 1 }), { code: 'exhausted' });
  assert.throws(() => selectedBindings(rows, [0, 0], { maxInputs: 2, maxResults: 1 }), { code: 'exhausted' });
  assert.throws(() => selectedBindings(rows, Array(10_001).fill(0)), { code: 'exhausted' });
  assert.throws(() => selectedBindings(ok(queryValues(view, 'from $.people.* select .missing')), [0]),
    { code: 'incompatible' });
  await view.close();
  assert.throws(() => selectedBindings(rows, []), { code: 'unavailable' });
});

test('count reports logical admission on refusal and rejects invalid explicit limits', async t => {
  const view = await open(t);
  const rows = ok(resolveValues(view, '$.people.*'));
  for (const maxInputs of [0, 1, 3]) {
    assert.throws(() => countValues(rows, { maxInputs }),
      { code: 'exhausted', used: maxInputs, refused: maxInputs + 1 });
  }
  assert.equal(countValues(rows, { maxInputs: 5 }).value, 4);
  assert.throws(() => countValues(rows, {}), RangeError);
  assert.throws(() => distinctBindings(rows, { maxInputs: 4 }), RangeError);
});
