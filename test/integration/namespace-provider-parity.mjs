// Opt-in family integration test. Both sibling TypeScript builds must be present.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { readAeonNamespace } from '../../../aeon/implementations/typescript/packages/sdk/dist/sansa.js';
import { CassetteDb, cassettePointer, cassetteString, formatCanonicalPath }
  from '../../../cassette/implementations/typescript/dist/src/index.js';
import { createSansaNamespace } from '../../../cassette/implementations/typescript/dist/src/sansa-core.js';
import { resolveAddress, traverseGraph } from '@altopelago/sansa';
import { NamespaceFault, openView } from '@altopelago/sansa/namespaces';
import { materializeResults, queryValues, resolveValues } from '@altopelago/sansa/semantic-values';

const staff = [
  { id: 'eve', name: 'Eve', internal: true },
  { id: 'bob', name: 'Bob' },
  { id: 'alice', name: 'Alice', manager: 'bob' },
];
const capabilities = ['resolve', 'query', 'structural-identity', 'follow', 'graph-step'];
const execution = { schedule: 'prepared', checkActive() {}, charge() {} };
const person = i => '$.people[' + i + ']';

// Remap by identity after admission. A retained staff position would point Alice at herself.
function target(rows, id) {
  const matches = rows.flatMap((row, i) => row.id === id ? [person(i)] : []);
  if (matches.length !== 1) throw new NamespaceFault('invalid-mapping');
  return matches[0];
}

function source(rows, pointers) {
  return 'people:list = [' + rows.map(row => {
    const edge = pointers && row.manager ? ', manager = ~>' + target(rows, row.manager).slice(2) : '';
    return '\\' + row.id + '\\:object = {name:string = ' + JSON.stringify(row.name) + edge + '}';
  }).join(', ') + ']';
}

function sdk(rows) {
  const { namespace } = readAeonNamespace(source(rows, true));
  return { namespace, pointer: b => pointerPath(namespace.value(b)), close() {} };
}

function pointerPath(reference) {
  if (reference.type !== 'PointerReference' || typeof reference.path !== 'string' ||
      (reference.target !== undefined && reference.target !== reference.path)) {
    throw new NamespaceFault('invalid-mapping');
  }
  return reference.path;
}

function cassette(rows, t) {
  // Install pointers after creating targets. Read everything through one pinned session.
  const db = CassetteDb.fromAeon(source(rows, false));
  t.after(() => {
    assert.equal(db.snapshotStats().activeSnapshotCount, 0);
    db.close();
  });
  rows.forEach(({ manager }, i) => {
    if (manager) db.set(person(i) + '.manager', cassettePointer(target(rows, manager)));
  });
  const { session, release } = db._openSnapshot();
  try {
    const namespace = createSansaNamespace(session);
    assert.equal(db.snapshotStats().activeSnapshotCount, 1);
    db.set(person(0) + '.name', cassetteString('New revision'));
    return {
      namespace, close: release,
      pointer(binding) {
        const raw = session.materializeValue(session.getRecord(binding.recordId), { raw: true });
        assert.equal(raw.kind, 'pointerRef');
        return formatCanonicalPath(raw.target);
      },
    };
  } catch (error) {
    release();
    throw error;
  }
}

// The host only exposes handles issued by this open. Pointer fields are leaves,
// even when the storage adapter normally dereferences them during navigation.
function adapt({ namespace: ns, pointer }) {
  const handles = new WeakMap();
  const original = new WeakMap();
  function expose(raw) {
    if (!raw) return undefined;
    if (!handles.has(raw)) {
      const handle = Object.freeze({ address: raw.address });
      handles.set(raw, handle);
      original.set(handle, raw);
    }
    return handles.get(raw);
  }
  const edge = b => ns.name(original.get(b)) === 'manager';
  return {
    location(b) {
      if (original.has(b)) return { canonicalAddress: b.address, bindingId: b.address };
    },
    namespace: {
      root: expose(typeof ns.root === 'function' ? ns.root() : ns.root),
      *children(b) {
        if (!edge(b)) for (const child of ns.children(original.get(b))) yield expose(child);
      },
      member: (b, key) => edge(b) ? undefined : expose(ns.member(original.get(b), key)),
      position: (b, index) => edge(b) ? undefined : expose(ns.position(original.get(b), index)),
      name: b => ns.name(original.get(b)),
      index: b => ns.index(original.get(b)),
      identity: b => ns.identity(original.get(b)),
      semanticType: b => edge(b) ? undefined : ns.semanticType(original.get(b)),
      representationKind: b => edge(b) ? 'PointerReference' : ns.representationKind(original.get(b)),
      value(b) {
        if (!edge(b)) return ns.value(original.get(b));
        const path = pointer(original.get(b));
        return { type: 'PointerReference', path, target: path };
      },
    },
  };
}

async function open(t, backend, input, exposureRef = 'directory', required = capabilities) {
  const rows = input.filter(row => exposureRef === 'staff' || !row.internal);
  const selection = { definition: { id: 'people', version: '1' }, exposureRef,
    root: { kind: 'fresh' }, mounts: {}, profiles: { valueSemantics: 'aeon.value.default.v1' } };
  const sourcePin = randomUUID();
  const snapshotId = randomUUID();
  const provider = {
    async open() {
      // Validate before either compiler can replace a mapping error with a parse failure.
      for (const row of rows) if (row.manager) target(rows, row.manager);
      const storage = backend(rows, t);
      try {
        return { ok: true, view: { ...adapt(storage), close: storage.close,
          sourcePin, assurance: 'ordinary', capabilities,
          scope: { namespaceId: backend.name + '/' + exposureRef, snapshotId, selection } } };
      } catch (error) {
        storage.close();
        throw error;
      }
    },
  };
  const result = await openView(provider, { sourcePin, selection, required, assurance: 'ordinary' }, execution);
  if (result.ok) t.after(() => result.view.close());
  return result;
}

function success(result) {
  assert.equal(result.ok, true, JSON.stringify(result.errors ?? result.code));
  return result;
}

function one(items) {
  assert.equal(items.length, 1);
  return items[0];
}

function manager(ns, alice, permit) {
  return traverseGraph([alice], ns, [{
    id: 'manager', direction: 'directed', schemaVersions: ['directory.v1'],
    namespaceTransition: 'same-namespace', referenceForm: 'absolute-address-reference',
    sourceSemanticTypes: ['object'], targetSemanticTypes: ['object'],
    edgeAddress: '?.manager', edgeCardinality: 'exactly-one', missingEdge: 'error', danglingTarget: 'error',
  }], {
    schemaVersion: 'directory.v1', authorizeStep: permit,
    budget: { maxDepth: 1, maxStartBindings: 1, maxVisitedNodes: 2, maxVisitedEdges: 1, maxResults: 1 },
  });
}

async function observe(t, backend, input, scope) {
  const { view } = success(await open(t, backend, input, scope));
  const ns = view.namespace;
  try {
    const resolve = address => success(resolveAddress(address, ns)).bindings;
    const alice = one(resolve('$.people.\\alice\\'));
    const bob = one(resolve('$.people.\\bob\\'));
    assert.equal(one(resolve(alice.address)), alice);
    assert.throws(() => view.location({ ...bob }), { code: 'invalid-mapping' });
    const rows = success(queryValues(view, 'from $.people.* select .name')).value;
    const capture = materializeResults(rows, { mode: 'bindings', maxUnits: 6, authorize: () => true });
    const follow = success(queryValues(view, 'from $.people.\\alice\\ select follow(.manager)')).value;
    const row = one(follow.occurrences).value;
    assert.equal(row.candidate.binding, alice);
    assert.equal(one(row.selected.occurrences).value.binding, bob);
    const denied = manager(ns, alice, () => false);
    assert.equal(denied.ok, false);
    assert.equal(denied.errors[0].code, 'SANSA_GRAPH_STEP_UNAUTHORIZED');
    assert.deepEqual(denied.bindings, []);
    assert.deepEqual(denied.paths, []);
    const graph = success(manager(ns, alice, () => true));
    assert.equal(graph.bindings.length, 1);
    assert.equal(graph.bindings[0], bob);
    const names = capture.read().records.map(({ candidate, selected }) => {
      const item = one(selected.items);
      return [candidate.canonicalAddress, item.location.canonicalAddress, item.value];
    });
    const sources = success(resolveValues(view, '$.people.*')).value;
    assert.equal(sources.envelope.scope.selection.exposureRef, scope ?? 'directory');
    assert.deepEqual(sources.occurrences.map(row => row.value.canonicalAddress), names.map(row => row[0]));
    const edges = sources.occurrences.map(({ value }) => resolve(value.canonicalAddress + '.manager').length);
    assert.deepEqual(resolve('$.people.*.manager').map(b => b.address), [alice.address + '.manager']);
    assert.deepEqual(resolve(alice.address + '.manager.name'), []);
    const path = graph.paths.map(p => [p.startAddress, p.edgeAddress, p.endAddress]);
    // Step admission alone does not admit the destination read or evidence disclosure.
    function disclose(allowRead) {
      const name = ns.member(graph.bindings[0], 'name');
      if (!allowRead(view.location(name))) throw new NamespaceFault('denied');
      return { name: ns.value(name) };
    }
    assert.throws(() => disclose(() => false), { code: 'denied' });
    assert.deepEqual(disclose(loc => loc.canonicalAddress === bob.address + '.name'), { name: 'Bob' });
    const permittedScope = sources.envelope.scope.selection.exposureRef;
    const covers = required => sources.envelope.complete && permittedScope === required;
    assert.equal(covers('staff'), scope === 'staff');
    await view.close();
    assert.throws(() => view.location(bob), { code: 'unavailable' });
    return { names, path, edges, complete: capture.read().envelope.complete };
  } finally {
    await view.close();
  }
}

for (const backend of [sdk, cassette]) {
  test(backend.name + ' preserves dense locations, visible evidence and scope coverage', async t => {
    const directory = {
      names: [['$.people[0]', '$.people[0].name', 'Bob'], ['$.people[1]', '$.people[1].name', 'Alice']],
      path: [['$.people[1]', '$.people[1].manager', '$.people[0]']], edges: [0, 1], complete: true,
    };
    assert.deepEqual(await observe(t, backend, staff), directory);
    const hidden = { id: 'bob', name: 'Confidential', manager: 'alice', internal: true };
    assert.deepEqual(await observe(t, backend, [hidden, ...staff]), directory);
    const full = await observe(t, backend, staff, 'staff');
    assert.deepEqual(full.names.map(row => row[2]), ['Eve', 'Bob', 'Alice']);
    assert.deepEqual(full.path, [['$.people[2]', '$.people[2].manager', '$.people[1]']]);
    assert.deepEqual(full.edges, [0, 0, 1]);
    const reordered = await observe(t, backend, [staff[1], staff[2], staff[0]], 'staff');
    assert.deepEqual(reordered.names.map(row => row[2]), ['Bob', 'Alice', 'Eve']);
    assert.deepEqual(reordered.path, directory.path);
    assert.deepEqual(reordered.edges, [0, 1, 0]);
  });

  test(backend.name + ' refuses unsupported capabilities and ambiguous visible targets', async t => {
    assert.deepEqual(await open(t, backend, staff, 'directory', ['local-space']),
      { ok: false, code: 'unsupported' });
    const duplicate = { id: 'bob', name: 'Other' };
    assert.deepEqual(await open(t, backend, [...staff, duplicate]), { ok: false, code: 'invalid-mapping' });
    assert.deepEqual(await open(t, backend, [staff[2]]), { ok: false, code: 'invalid-mapping' });
  });
}

test('manager mapping rejects clones and conflicting pointer targets', () => {
  const path = person(0);
  assert.throws(() => pointerPath({ type: 'CloneReference', path }), { code: 'invalid-mapping' });
  assert.throws(() => pointerPath({ type: 'PointerReference', path, target: person(1) }),
    { code: 'invalid-mapping' });
});

test('native forward references differ when Alice precedes Bob', async t => {
  const rows = [staff[2], staff[1]];
  assert.throws(() => sdk(rows), /FORWARD_REFERENCE/);
  const reversed = await observe(t, cassette, rows);
  assert.deepEqual(reversed.names.map(row => row[2]), ['Alice', 'Bob']);
  assert.deepEqual(reversed.path, [['$.people[0]', '$.people[0].manager', '$.people[1]']]);
  assert.deepEqual(reversed.edges, [1, 0]);
});
