// Trusted adapter for the experimental standalone CTS. No fixture or expected-output imports.
import assert from 'node:assert/strict';
import { openLocalView, NamespaceFault } from '@altopelago/sansa/namespaces';
import { resolveValues, queryValues, selectedBindings, distinctBindings, countValues, sameBinding }
  from '@altopelago/sansa/semantic-values';

function snapshot(people, capability) {
  const locations = new Map();
  function add(address, fields) {
    const binding = Object.freeze({ address, ...fields });
    locations.set(binding, { bindingId: String(locations.size), canonicalAddress: address });
    return binding;
  }
  const rows = people.map(({ name }, index) => {
    const path = '$.people[' + index + ']';
    const field = add(path + '.name', { name: 'name', value: name, semanticType: 'string' });
    return add(path, { index, children: Object.freeze([field]) });
  });
  const list = add('$.people', { name: 'people', children: Object.freeze(rows) });
  const root = add('$', { children: Object.freeze([list]) });
  return {
    scope: {
      namespaceId: 'local', snapshotId: crypto.randomUUID(),
      selection: { definition: { id: 'people', version: '1' }, exposureRef: 'ordinary',
        root: { kind: 'fresh' }, mounts: {}, profiles: { valueSemantics: 'aeon.value.default.v1' } },
    },
    capabilities: [capability], location: b => locations.get(b),
    namespace: { root, value: b => b.value, semanticType: b => b.semanticType },
  };
}

function read(result) {
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.equal(result.value.envelope.status, 'completed');
  return result.value;
}

async function namespace(view, input) {
  const resolve = path => read(resolveValues(view, path));
  const rows = resolve(input.address);
  const absent = resolve(input.missing);
  const fields = resolve('$.people.*.name');
  const binding = ({ value }) => ({
    address: value.canonicalAddress, value: view.namespace.value(value.binding),
  });
  const result = {
    resolved: rows.occurrences.map(binding), missing: absent.occurrences.map(binding),
    names: fields.occurrences.map(item => binding(item).value),
    complete: [rows, absent, fields].every(set => set.envelope.complete),
    close: [],
  };
  for (let i = 0; i < 2; i++) {
    await view.close();
    result.close.push('ok');
  }
  try { resolveValues(view, input.address); }
  catch (error) {
    assert(error instanceof NamespaceFault);
    return { ...result, afterClose: error.code };
  }
  assert.fail('Closed view still navigable');
}

function enumerate(view, input) {
  assert.equal(input.operation, 'enumerate');
  const rows = resolveValues(view, '$.people.*', input.limit);
  if (!rows.ok) {
    assert(!Object.hasOwn(rows, 'value'));
    assert.equal(rows.errors.length, 1);
    const [error] = rows.errors;
    assert.equal(error.code, 'SANSA_RESOLVE_BINDING_LIMIT_EXCEEDED');
    assert.equal(error.limit, input.limit.maxBindings);
    return { used: error.observed - 1, refused: error.observed, error: 'exhausted' };
  }
  const set = read(rows);
  const names = set.occurrences.map(({ value }) => {
    const fields = read(resolveValues(view, value.canonicalAddress + '.name'));
    assert.equal(fields.occurrences.length, 1);
    return view.namespace.value(fields.occurrences[0].value.binding);
  });
  return { used: set.occurrences.length, refused: null, complete: set.envelope.complete, result: names };
}

function count(set, input) {
  assert.equal(input.operation, 'count');
  try {
    const result = countValues(set, input.limit);
    return { used: result.value, refused: null, complete: result.envelope.complete, result: result.value };
  } catch (error) {
    assert(error instanceof NamespaceFault && error.code === 'exhausted');
    assert.deepEqual(Object.keys(error).sort(), ['code', 'name', 'refused', 'used']);
    return { used: error.used, refused: error.refused, error: error.code };
  }
}

function projection(view, set, input, limits) {
  const records = set.occurrences.map(({ value, origins }, i) => {
    assert.equal(value.selected.type, 'bindingSet');
    assert.equal(value.selected.envelope.complete, set.envelope.complete);
    for (const earlier of set.occurrences.slice(0, i)) assert(!sameBinding(earlier.value.candidate, value.candidate));
    return {
      ordinal: origins[0].ordinal, candidate: value.candidate.canonicalAddress,
      selected: value.selected.occurrences.map(({ value: field }) => ({
        address: field.canonicalAddress, type: view.namespace.semanticType(field.binding),
        value: view.namespace.value(field.binding),
      })),
    };
  });
  const total = countValues(set, limits);
  const repeated = selectedBindings(set, input.repeat, limits);
  const groups = distinctBindings(repeated, limits);
  const distinct = groups.occurrences.map(({ value, origins }) => ({
    address: value.canonicalAddress,
    contributors: origins.map(origin => {
      const source = set.occurrences[input.repeat[origin.ordinal]].value.selected.occurrences[0];
      assert(sameBinding(value, source.value));
      assert.deepEqual(origin.source, source.origins[0]);
      assert.equal(origin.evaluation, repeated.envelope.evaluation);
      return origin.ordinal;
    }),
  }));
  return { records, count: total.value, distinct,
    complete: [set, total, repeated, groups].every(item => item.envelope.complete) };
}

export async function run(input) {
  assert(['N0', 'V0'].includes(input.case), 'Unsupported standalone claim ' + input.case);
  const explicit = process.env.SANSA_LOCAL_EXPLICIT === '1';
  const prepared = snapshot(input.people, input.case === 'N0' ? 'resolve' : 'query');
  const opened = await openLocalView(prepared, explicit ? { maxChecks: 100_000 } : undefined);
  assert.equal(opened.ok, true, opened.code);
  const { view } = opened;
  try {
    if (input.case === 'N0') return input.limit ? enumerate(view, input) : await namespace(view, input);
    const set = read(queryValues(view, input.query));
    if (input.limit) return count(set, input);
    return projection(view, set, input, explicit ? { maxInputs: 10_000, maxResults: 10_000 } : undefined);
  } finally {
    await view.close();
  }
}
