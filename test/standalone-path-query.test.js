import test from 'node:test';
import assert from 'node:assert/strict';
import { openLocalView, createNamespace, openView } from '@altopelago/sansa/namespaces';
import { resolveValues, queryValues, countValues, distinctBindings, detachLocalValues, materializeResults }
  from '@altopelago/sansa/semantic-values';
import { createLocalGraph, queryPaths, extractPaths, endpoints } from '@altopelago/sansa/graph';

const source = 'from paths where end.name == "Carol" order by depth select .';

async function fixture(t, { missing, noQuery, provider } = {}) {
  const children = ['a', 'b', 'c'].map((name, index) => ({
    name, address: '$.' + name,
    children: [
      { name: 'depth', address: '$.' + name + '.depth', semanticType: 'string', value: String(index) },
      ...(missing && index === 2 ? [] : [
        { name: 'name', address: '$.' + name + '.name', semanticType: 'string', value: 'Carol' },
      ]),
    ],
  }));
  const selection = { definition: { id: 'local', version: '1' }, root: { kind: 'fresh' },
    mounts: {}, profiles: {}, exposureRef: 'ordinary' };
  const prepared = {
    scope: { namespaceId: 'local', snapshotId: '1', selection },
    capabilities: ['resolve', 'graph-step', ...(noQuery ? [] : ['query'])],
    namespace: { root: { address: '$', children }, value: b => b.value, semanticType: b => b.semanticType },
    location: b => ({ canonicalAddress: b.address, bindingId: b.address }),
  };
  const { view } = provider ? await openView(createNamespace(prepared), {
    sourcePin: '1', selection, required: ['query'], assurance: 'ordinary',
  }, { schedule: 'prepared', checkActive() {}, charge() {} }) : await openLocalView(prepared);
  t.after(() => view.close());
  const names = () => queryValues(view, 'from ? select .name', {
    resolve: { contextualRoot: children[1] },
  }).value;
  if (provider) return { names };
  const graph = createLocalGraph(view, {
    id: 'edges', version: '1',
    assertions: [['a', 'b'], ['a', 'c'], ['b', 'c']].map(([from, to], i) => ({
      source: '$.' + from, target: '$.' + to, evidence: children[i].address,
      predicate: { type: 'string', value: 'knows' },
    })),
  });
  const paths = graph.expand(resolveValues(view, '$.a').value, { depth: 2 });
  return { view, paths, names };
}

test('depth ties preserve supplied input order, Path identity and duplicate endpoint origins', async t => {
  const { view, paths } = await fixture(t);
  const inputOrder = [2, 1, 0];
  const records = queryPaths(paths, source, { inputOrder, maxInputs: 3, maxResults: 3 }).value;
  inputOrder.reverse();
  assert.deepEqual(records.envelope.inputOrder, [2, 1, 0]);
  assert.equal(countValues(records).value, 3);
  const selected = extractPaths(records);
  for (const [i, index] of [1, 0, 2].entries()) {
    const item = selected.occurrences[i];
    assert.equal(item.value, paths.occurrences[index].value);
    assert.equal(item.origins[0].queryOrigin.ordinal, 2 - index);
  }
  const ends = endpoints(selected);
  assert.deepEqual(ends.occurrences.map(o => o.value.binding.name), ['c', 'b', 'c']);
  assert.deepEqual(distinctBindings(ends).occurrences.map(o => o.origins.length), [2, 1]);
  assert.equal(queryPaths(paths, source.replace('name', 'depth').replace('Carol', '1')).value.occurrences.length, 1);
  await view.close();
  for (const read of [() => countValues(records), () => extractPaths(records), () => endpoints(paths)]) {
    assert.throws(read, { code: 'unavailable' });
  }
});

test('Path Query rejects invalid inputs and fails atomically on a late missing field', async t => {
  const { paths } = await fixture(t, { missing: true });
  const failure = queryPaths(paths, source);
  assert.equal(failure.ok, false);
  assert(failure.errors.length);
  assert(!Object.hasOwn(failure, 'value'));
  for (const inputOrder of [[0], [0, 0, 1], [0, 1, 3], [0, 1, 1.5]]) {
    assert.throws(() => queryPaths(paths, source, { inputOrder }), { code: 'incompatible' });
  }
  assert.throws(() => queryPaths({ ...paths }, source), { code: 'incompatible' });
  const other = await fixture(t, { noQuery: true });
  assert.throws(() => queryPaths(other.paths, source), { code: 'unsupported' });
});

test('each stage enforces its own bounds, including zero matches', async t => {
  const { paths } = await fixture(t);
  const records = queryPaths(paths, source).value;
  for (const run of [opts => queryPaths(paths, source, opts), opts => extractPaths(records, opts),
    opts => endpoints(paths, opts)]) {
    for (const opts of [{ maxInputs: 2 }, { maxResults: 2 }]) assert.throws(() => run(opts), { code: 'exhausted' });
  }
  const none = queryPaths(paths, source.replace('Carol', 'Bob'), { maxResults: 0 }).value;
  const empty = extractPaths(none, { maxInputs: 0, maxResults: 0 });
  assert.equal(endpoints(empty).occurrences.length, 0);
  assert.throws(() => queryPaths(empty, source.replace('by depth', 'by .depth')), { code: 'unsupported' });
});

test('detached local names survive close without carrying a binding or a replay handle', async t => {
  const { view, names } = await fixture(t);
  const records = names();
  assert.throws(() => detachLocalValues(records, { maxUnits: 1 }), { code: 'exhausted' });
  assert.throws(() => detachLocalValues({ ...records }));
  assert.throws(() => materializeResults(records, { mode: 'values', maxUnits: 2, authorize: () => false }));
  const copy = detachLocalValues(records, { maxUnits: 2 });
  await view.close();
  assert.throws(() => detachLocalValues(records), { code: 'unavailable' });
  const [field] = copy.records[0].selected.items;
  assert(Object.isFrozen(field));
  assert.equal(field.value, 'Carol');
  assert.equal(field.semanticType, 'string');
  assert(!('binding' in field || 'location' in field || 'replay' in copy));
  const external = await fixture(t, { provider: true });
  const result = external.names();
  assert(result);
  assert.throws(() => detachLocalValues(result), { code: 'unsupported' });
});

test('each Query describes its own input order after filtering and extraction', async t => {
  const { paths } = await fixture(t);
  for (const literal of ['1', '2', 'missing']) {
    const filter = source.replace('name', 'depth').replace('Carol', literal);
    const first = queryPaths(paths, filter, { inputOrder: [2, 1, 0] }).value;
    const input = extractPaths(first);
    const implicit = queryPaths(input, source).value;
    assert.equal(implicit.envelope.inputEvaluation, first.envelope.evaluation);
    assert(!Object.hasOwn(implicit.envelope, 'inputOrder'));
    const order = input.occurrences.map((_, i) => i).reverse();
    const explicit = queryPaths(input, source, { inputOrder: order }).value;
    assert.deepEqual(explicit.envelope.inputOrder, order);
    for (const result of [implicit, explicit]) {
      for (const { value, origins: [origin] } of result.occurrences) {
        const index = result.envelope.inputOrder?.[origin.ordinal] ?? origin.ordinal;
        assert.equal(value.candidate, input.occurrences[index].value);
        assert.equal(origin.source.queryOrigin, first.occurrences[index].origins[0]);
      }
    }
  }
});

test('distinct endpoints retain the original paths from the same start', async t => {
  const { paths } = await fixture(t);
  const selected = extractPaths(queryPaths(paths, source).value);
  for (const input of [paths, selected]) {
    const ends = distinctBindings(endpoints(input));
    const group = ends.occurrences.find(o => o.value.binding.name === 'c');
    assert.deepEqual(group.origins.map(o => o.path?.depth), [1, 2]);
    for (const [i, origin] of group.origins.entries()) {
      assert.equal(origin.path, paths.occurrences[i + 1].value);
      assert.equal(origin.source, input.occurrences[i + 1].origins[0]);
      assert.equal(origin.ordinal, 0);
      assert(Object.isFrozen(origin));
    }
  }
});
