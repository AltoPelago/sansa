import assert from 'node:assert/strict';
import { createNamespace, openView, NamespaceFault } from '@altopelago/sansa/namespaces';

export function snapshot(people, capabilities, predicates) {
  const locations = new Map();
  function add(address, fields) {
    const binding = Object.freeze({ address, ...fields });
    locations.set(binding, { bindingId: String(locations.size), canonicalAddress: address });
    return binding;
  }
  const rows = people.map(({ name, id, depth }, index) => {
    const path = '$.people[' + index + ']';
    const fields = [];
    if (name !== undefined) fields.push(add(path + '.name', { name: 'name', value: name, semanticType: 'string' }));
    if (depth !== undefined) {
      const descriptor = typeof depth === 'string'
        ? { value: depth, numericLexeme: depth, semanticType: 'number' }
        : { kind: 'object', children: Object.freeze([]) };
      fields.push(add(path + '.depth', { name: 'depth', ...descriptor }));
    }
    return add(path, { index, id, children: Object.freeze(fields) });
  });
  const list = add('$.people', { name: 'people', children: Object.freeze(rows) });
  const children = [list];
  if (predicates) {
    const edges = predicates.map(({ type, value, id }, index) =>
      add('$.edges[' + index + ']', { index, id, semanticType: type, value }));
    children.push(add('$.edges', { name: 'edges', children: Object.freeze(edges) }));
  }
  const root = add('$', { children: Object.freeze(children) });
  return {
    scope: {
      namespaceId: 'local', snapshotId: crypto.randomUUID(),
      selection: { definition: { id: 'people', version: '1' }, exposureRef: 'ordinary',
        root: { kind: 'fresh' }, mounts: {}, profiles: { valueSemantics: 'aeon.value.default.v1' } },
    },
    capabilities, location: b => locations.get(b),
    namespace: { root, value: b => b.value, semanticType: b => b.semanticType,
      ...(capabilities.includes('structural-identity') ? { identity: b => b.id } : {}) },
  };
}

export function read(result) {
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.equal(result.value.envelope.status, 'completed');
  return result.value;
}

export function child(parent, id) {
  assert(typeof id === 'string' && /^[A-Za-z0-9_-]+$/.test(id));
  return parent + '.\\' + id + '\\';
}

export function openProvider(prepared, { maxChecks = 100_000 } = {}) {
  const { scope, capabilities } = prepared;
  return openView(createNamespace(prepared), {
    sourcePin: scope.snapshotId, selection: scope.selection,
    required: capabilities, assurance: 'ordinary',
  }, {
    schedule: 'prepared',
    checkActive() {
      if (!maxChecks) throw new NamespaceFault('exhausted');
      maxChecks--;
    },
    charge() { assert.fail('Unexpected external work for prepared S1 data'); },
  });
}
