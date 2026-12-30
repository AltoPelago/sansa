import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateQuery, resolveAddress, traverseGraph } from '@altopelago/sansa';
import { createNamespace, openView, openLocalView, NamespaceFault } from '@altopelago/sansa/namespaces';

const execution = { schedule: 'prepared', checkActive() {}, charge() {} };
const capabilities = ['resolve', 'query', 'follow', 'structural-identity', 'graph-step', 'local-space'];
const source = Object.freeze([
  { id: 'eve', listed: false }, { id: 'bob', listed: true },
  { id: 'alice', listed: true, manager: 'bob' },
].map(Object.freeze));

function directory(staff = false, base = '$') {
  const exposureRef = staff ? 'staff' : 'directory';
  const selection = {
    definition: { id: 'people', version: '1' }, exposureRef,
    root: base === '$' ? { kind: 'fresh' } : { kind: 'scoped', bindingRef: 'team' },
    mounts: { params: 'input-1' }, profiles: { schema: '1', scalar: '1' },
  };
  const scope = { selection, namespaceId: exposureRef, snapshotId: '12' };
  const request = { selection, sourcePin: '12', required: capabilities, assurance: 'ordinary' };
  const locations = new Map();
  function add(address, data) {
    const binding = { address, ...data };
    locations.set(binding, { canonicalAddress: address, bindingId: String(locations.size) });
    return binding;
  }
  const people = add(base + '.people', { name: 'people', children: [] });
  const root = add(base, { children: [people] });
  const params = add(base + '.<"params">', { children: [] });
  const members = new Map();
  const rows = source.filter(row => staff || row.listed);
  for (const [index, row] of rows.entries()) {
    const address = people.address + '[' + index + ']';
    const name = add(address + '.name', { name: 'name', value: row.id, semanticType: 'string' });
    const person = add(address, { index, id: row.id, children: [name], semanticType: 'object' });
    people.children.push(person);
    members.set(row.id, person);
  }
  const alice = members.get('alice');
  const manager = members.get(rows.find(row => row.id === 'alice').manager);
  alice.children.push(add(alice.address + '.manager', {
    name: 'manager', value: { type: 'PointerReference', target: '$.people[' + manager.index + ']' },
  }));
  const prepared = {
    scope, capabilities,
    namespace: { root, identity: b => b.id, value: b => b.value,
      localSpace: () => params, mutate: {}, bindingHandle: () => 'private' },
    location: b => locations.get(b),
  };
  return { prepared, request, members, root, locations };
}

function one(items) {
  assert.equal(items.length, 1);
  return items[0];
}

async function open({ prepared, request }) {
  const result = await openView(createNamespace(prepared), request, execution);
  assert.equal(result.ok, true, result.code);
  return result.view;
}

const declaration = {
  id: 'manager', direction: 'directed', schemaVersions: ['1'], namespaceTransition: 'same-namespace',
  referenceForm: 'absolute-address-reference', sourceSemanticTypes: ['object'], targetSemanticTypes: ['object'],
  edgeAddress: '?.manager', edgeCardinality: 'exactly-one', missingEdge: 'error', danglingTarget: 'error',
};

for (const [staff, base] of [[true, '$'], [false, '$'], [false, '$.team']]) {
  test('one view across Resolve, Query and Graph: ' + (staff ? 'staff' : 'directory') + ' at ' + base, async t => {
    const fixture = directory(staff, base);
    const view = await open(fixture);
    t.after(() => view.close());
    const ns = view.namespace;
    assert(!('mutate' in ns || 'bindingHandle' in ns));
    const read = address => one(resolveAddress(address, ns).bindings);
    const alice = read('$.people.\\alice\\');
    const bob = read('$.people.\\bob\\');
    assert.equal(read('$.people[1]'), staff ? bob : alice);
    assert.equal(view.location(bob).canonicalAddress, base + (staff ? '.people[1]' : '.people[0]'));
    const names = evaluateQuery('from $.people.* select .name', ns);
    assert.deepEqual(names.results.map(row => one(row.value.bindings).value),
      staff ? ['eve', 'bob', 'alice'] : ['bob', 'alice']);
    const record = one(evaluateQuery('from $.people.\\alice\\ select follow(.manager)', ns).results);
    assert.equal(record.binding, alice);
    assert.equal(one(record.value.bindings), bob);
    const graph = traverseGraph([alice], ns, [declaration], {
      schemaVersion: '1', authorizeStep: step => step.start === alice && step.end === bob,
      budget: { maxDepth: 1, maxStartBindings: 1, maxVisitedNodes: 2, maxVisitedEdges: 1, maxResults: 1 },
    });
    assert.equal(one(graph.paths).end, bob);
    assert.equal(read('$.<"params">').address, base + '.<"params">');
    assert.deepEqual(resolveAddress('$.<"other">', ns).bindings, []);
  });
}

test('a prepared snapshot rejects incompatible requests on either entry point', async () => {
  const { prepared, request } = directory();
  const provider = createNamespace(prepared);
  for (const [changes, code] of [
    [{ assurance: 'authorised' }, 'unsupported'], [{ sourcePin: '13' }, 'incompatible'],
    [{ required: ['parent'] }, 'unsupported'],
    [{ selection: { ...request.selection, exposureRef: 'staff' } }, 'incompatible'],
    [{ selection: { ...request.selection, mounts: {} } }, 'incompatible'],
  ]) {
    const input = { ...request, ...changes };
    assert.deepEqual(await provider.open(input, execution), { ok: false, code });
    assert.deepEqual(await openView(provider, input, execution), { ok: false, code });
  }
});

test('location checks reject foreign bindings, fabricated handles and collisions', async t => {
  const fixture = directory();
  const view = await open(fixture);
  t.after(() => view.close());
  const bob = fixture.members.get('bob');
  const foreign = directory(true).members.get('eve');
  assert.equal(foreign.address, bob.address);
  assert.throws(() => view.location(foreign), { code: 'invalid-mapping' });
  assert.throws(() => view.namespace.value({ ...bob }), { code: 'invalid-mapping' });
  const entry = view.location(bob);
  fixture.locations.get(fixture.members.get('alice')).bindingId = entry.bindingId;
  assert.throws(() => view.location(fixture.members.get('alice')), { code: 'invalid-mapping' });
});

test('open cleans up rejected, malformed and cancelled provider results once', async () => {
  for (const code of ['incompatible', 'cancelled', 'invalid-mapping', 'unsupported']) {
    const { prepared, request, root, locations } = directory();
    let closed = 0;
    let cancelled = false;
    const provider = {
      async open(input, work) {
        assert.equal(work, context);
        cancelled = code === 'cancelled';
        if (code === 'invalid-mapping') locations.delete(root);
        return { ok: true, view: {
          ...prepared, assurance: 'ordinary', sourcePin: code === 'incompatible' ? '13' : input.sourcePin,
          capabilities: code === 'unsupported' ? [] : capabilities, async close() { closed++; },
        } };
      },
    };
    const context = { ...execution, checkActive() { if (cancelled) throw new NamespaceFault('cancelled'); } };
    assert.deepEqual(await openView(provider, request, context), { ok: false, code });
    assert.equal(closed, 1);
  }
});

test('closing after failed Query revokes navigation, including previously obtained callbacks', async () => {
  const { prepared, request, root } = directory();
  let closed = 0;
  const provider = { open: async () => ({ ok: true, view: { ...prepared, sourcePin: '12',
    assurance: 'ordinary', async close() { closed++; } } }) };
  const { view } = await openView(provider, request, execution);
  const children = view.namespace.children(root);
  try {
    assert.equal(evaluateQuery('from $.people.* select .name', view.namespace,
      { budget: { maxResultRecords: 1 } }).ok, false);
  } finally {
    await Promise.all([view.close(), view.close()]);
  }
  assert.equal(closed, 1);
  assert.throws(() => view.location(root), { code: 'unavailable' });
  assert.throws(() => resolveAddress('$', view.namespace), { code: 'unavailable' });
  assert.throws(() => Array.from(children), { code: 'unavailable' });
});

test('reject selectors, qualifiers and missing canonical addresses as locations', async () => {
  for (const address of ['$.*', '$.people.^', '$.name:string', '?', undefined]) {
    const { prepared, request, root, locations } = directory(false, '$.team');
    root.address = address;
    locations.get(root).canonicalAddress = address;
    assert.deepEqual(await openView(createNamespace(prepared), request, execution),
      { ok: false, code: 'invalid-mapping' });
  }
});

test('typed provider failures stay private and no fallback provider is invoked', async () => {
  const { request } = directory();
  for (const code of ['denied', 'exhausted']) {
    const provider = { async open() { throw new NamespaceFault(code); } };
    assert.deepEqual(await openView(provider, request, execution), { ok: false, code });
  }
  const provider = { async open() { throw new Error('private storage details'); } };
  assert.deepEqual(await openView(provider, request, execution), { ok: false, code: 'unavailable' });
});

test('local prepared views pin ordinary scope and share one finite balance through close', async () => {
  const { prepared, request } = directory();
  assert.throws(() => openLocalView(prepared, { maxChecks: Infinity }), RangeError);
  assert.deepEqual(await openLocalView(prepared, { maxChecks: 0 }), { ok: false, code: 'exhausted' });
  const { view } = await openLocalView(prepared, { maxChecks: 32 });
  const { view: other } = await openLocalView(prepared);
  try {
    assert.equal(view.assurance, 'ordinary');
    assert.equal(view.sourcePin, request.sourcePin);
    assert.equal(view.namespace.root, prepared.namespace.root);
    assert.throws(() => {
      for (let i = 0; i < 32; i++) void view.namespace.root;
    }, { code: 'exhausted' });
    assert.throws(() => view.namespace.root, { code: 'exhausted' });
    assert.equal(other.namespace.root, prepared.namespace.root);
  } finally {
    await Promise.all([view.close(), other.close()]);
  }
  assert.throws(() => view.namespace.root, { code: 'unavailable' });
});

for (const mounted of [false, true]) {
  for (const labelled of [false, true]) {
    test(`convention labels and local spaces are independent (mount=${mounted}, label=${labelled})`, async t => {
      const fixture = directory();
      const { prepared, request, root, locations } = fixture;
      const add = (address, data) => {
        const binding = { address, ...data };
        locations.set(binding, { canonicalAddress: address, bindingId: String(locations.size) });
        return binding;
      };
      const client = (base, value) => {
        const address = base + '.client';
        const children = labelled
          ? [add(address + '.@.ns', { name: 'ns', value: 'crm', semanticType: 'symbol' })] : [];
        return add(address, { name: 'client', value,
          attributeSpace: labelled ? add(address + '.@', { children }) : undefined });
      };
      root.children.push(client('$', 'Bob'), add('$.crm', { name: 'crm', children: [client('$.crm', 'Alice')] }));
      const local = add('$.<"crm">', { children: [client('$.<"crm">', 'Eve')] });
      request.selection.mounts = mounted ? { crm: 'customer-data' } : {};
      prepared.capabilities = request.required = [...capabilities, 'attributes'];
      prepared.namespace.attributeSpace = binding => binding.attributeSpace;
      prepared.namespace.localSpace = (binding, name) => binding === root && name === 'crm' ? local : undefined;
      const view = await open(fixture);
      t.after(() => view.close());
      const check = (address, expected) => {
        const result = resolveAddress(address, view.namespace);
        assert.equal(result.ok, true, address);
        assert.deepEqual(result.bindings.map(b => b.value), expected, address);
        const query = evaluateQuery('from ' + address + ' select .', view.namespace);
        assert.equal(query.ok, true, JSON.stringify(query.errors));
        assert.deepEqual(query.results.map(row => one(row.value.bindings).value), expected, address);
      };
      check('$.client', ['Bob']);
      check('$.client.@.ns', labelled ? ['crm'] : []);
      check('$.crm.client', ['Alice']);
      check('$.<"crm">.client', mounted ? ['Eve'] : []);
      check('$.<"crm">.client.@.ns', mounted && labelled ? ['crm'] : []);
    });
  }
}
