// Opt-in adapter qualification. The meter counts logical actions, not engine I/O.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readAeonNamespace } from '../../../aeon/implementations/typescript/packages/sdk/dist/sansa.js';
import { CassetteDb, cassetteString } from '../../../cassette/implementations/typescript/dist/src/index.js';
import { createSansaNamespace } from '../../../cassette/implementations/typescript/dist/src/sansa-core.js';
import { NamespaceFault } from '@altopelago/sansa/namespaces';
import { runBudgetSuite } from '../support/namespace-budget-suite.mjs';
import { observeBudget, population } from '../support/namespace-budget.mjs';

function sdk(text, reads) {
  let current = readAeonNamespace(text).namespace;
  return {
    acquire() {
      const ns = current;
      const list = ns.member(ns.root, 'people');
      // The SDK's position callback searches the children. Use its prepared dense array.
      const rows = ns.children(list);
      return { ns, at(i) { reads.push(i); return rows[i]; }, release() {} };
    },
    advance(i, value) {
      const list = current.member(current.root, 'people');
      const old = current.children(list)[i];
      current = readAeonNamespace(text.replace(JSON.stringify(current.value(old)), JSON.stringify(value))).namespace;
      assert.equal(current.value(current.children(current.member(current.root, 'people'))[i]), value);
    },
    close() {},
  };
}

function cassette(text, reads) {
  const db = CassetteDb.fromAeon(text);
  return {
    acquire() {
      const { session, release } = db._openSnapshot();
      try {
        const getAt = session.orderedGetAt.bind(session);
        session.orderedGetAt = (data, i) => {
          reads.push(i);
          return getAt(data, i);
        };
        // Reject eager list enumeration, including on a one-unit refusal.
        session.orderedAll = () => assert.fail('unexpected bulk list read');
        const ns = createSansaNamespace(session);
        const list = ns.member(ns.root, 'people');
        return { ns, at: i => ns.position(list, i), release };
      } catch (error) {
        release();
        throw error;
      }
    },
    advance(i, value) {
      db.set('$.people[' + i + ']', cassetteString(value));
      assert.equal(db.read('$.people[' + i + ']').value, value);
    },
    close() {
      try { assert.equal(db.snapshotStats().activeSnapshotCount, 0); }
      finally { db.close(); }
    },
  };
}

// Only the declared preparation steps run outside the request. Both engines
// receive the admitted list in physical order and keep native structural IDs.
function prepare(engine, source, snapshots, events, charge) {
  const ids = [];
  const fields = [];
  for (let i = 0; i < source.length; i++) {
    charge?.('inspect:' + i);
    const { id, listed } = source[i];
    if (!listed) continue;
    charge?.('build:' + id);
    assert.match(id, /^[a-z]+$/);
    const value = snapshots.values[snapshots.pinned][id];
    fields.push('\\' + id + '\\:string = ' + JSON.stringify(value));
    ids.push(id);
  }
  charge?.('compile');
  const index = new Map(ids.map((id, i) => [id, i]));
  assert.equal(index.size, ids.length);
  const positions = {
    get(id) {
      events.access.push('lookup:' + id);
      return index.get(id);
    },
  };
  events.compiles++;
  const storage = engine('people:list = [' + fields.join(', ') + ']', events.reads);
  return { storage, ids, positions, pin: String(snapshots.pinned) };
}

function adapter(store, session, plan, snapshots, charge, trace, audit) {
  const { ids, positions, pin } = store;
  const { ns, at } = session;
  const root = { address: '$' };
  const people = { address: '$.people' };
  const members = new Set([root, people]);

  function inspect(i) {
    const raw = at(i);
    assert.equal(raw.address, '$.people[' + i + ']');
    const id = ns.identity(raw);
    assert.equal(id, ids[i]);
    return { id, raw };
  }

  function lookup(name) {
    let revision = pin;
    if (plan === 'stale' || plan === 'retry') {
      charge('validate:stale');
      revision = String(snapshots.stale);
      if (revision !== pin && plan === 'retry') {
        charge('retry');
        revision = String(snapshots.current);
      }
    }
    if (plan !== 'scan' && revision === pin) {
      charge('lookup:' + name);
      const i = positions.get(name);
      return i === undefined ? undefined : inspect(i).raw;
    }
    for (let i = 0; i < ids.length; i++) {
      charge('scan:' + ids[i]);
      const { id, raw } = inspect(i);
      if (id === name) return raw;
    }
  }

  return {
    location: b => members.has(b) ? { canonicalAddress: b.address, bindingId: b.address } : undefined,
    namespace: {
      root,
      member(parent, name) {
        if (parent !== root) return undefined;
        if (plan === 'identity') return name === 'people' ? people : undefined;
        const raw = lookup(name);
        if (!raw) return undefined;
        const result = { address: '$.' + name, value: ns.value(raw) };
        members.add(result);
        return result;
      },
      *children(parent) {
        if (parent !== people) return;
        for (let i = 0; i < ids.length; i++) {
          // Resolve pulls the next address before deciding whether to inspect it.
          const handle = { address: '$.people[' + i + ']', index: i };
          members.add(handle);
          audit.pending = 'identity:' + ids[i];
          yield handle;
        }
      },
      identity(handle) {
        trace.charged.push(audit.pending);
        audit.pending = null;
        return inspect(handle.index).id;
      },
    },
  };
}

// Observe actual fixture reads separately from the host's debit log. A refusal
// must not touch a revision, source row or value just to produce a trace label.
function observeInputs(plan, source, snapshots, access) {
  const watched = Object.create(snapshots, {
    stale: { get() { access.push('validate:stale'); return snapshots.stale; } },
    current: { get() { access.push('retry'); return snapshots.current; } },
  });
  if (plan !== 'construct' && plan !== 'unsupported') return { source, snapshots: watched };
  const rows = new Proxy(source, {
    get(target, key) {
      if (typeof key === 'string' && /^\d+$/.test(key)) access.push('inspect:' + key);
      return target[key];
    },
  });
  Object.defineProperty(watched, 'values', {
    get() {
      return { [snapshots.pinned]: new Proxy(snapshots.values[snapshots.pinned], {
        get(target, key) {
          access.push('build:' + key);
          return target[key];
        },
      }) };
    },
  });
  return { source: rows, snapshots: watched };
}

async function qualify(engine, input, fixtures, afterPin) {
  const events = { reads: [], access: [], compiles: 0, acquisitions: 0, releases: 0 };
  let store;
  const plan = input.operation === 'identityScan' ? 'identity' : input.plan;
  function provider(_, physical, revisions, trace, audit, selection) {
    const { source, snapshots } = observeInputs(plan, physical, revisions, events.access);
    if (plan !== 'construct' && plan !== 'unsupported') {
      store = prepare(engine, source, snapshots, events);
    }
    return {
      async open(request, host) {
        if (plan === 'unsupported') return { ok: false, code: 'unsupported' };
        const charge = action => host.charge('work', action, 1);
        if (plan === 'open' || plan === 'construct') charge('open');
        store ??= prepare(engine, source, snapshots, events, charge);
        if (request.sourcePin !== store.pin) throw new NamespaceFault('incompatible');
        const session = store.storage.acquire();
        events.acquisitions++;
        function close() {
          session.release();
          events.releases++;
          audit.closed++;
        }
        try {
          afterPin?.(store.storage);
          const view = adapter(store, session, plan, snapshots, charge, trace, audit);
          audit.opened++;
          return { ok: true, view: { ...view, close, sourcePin: store.pin, assurance: 'ordinary',
            capabilities: ['resolve', 'structural-identity'],
            scope: { selection, namespaceId: engine.name + '/' + (plan === 'identity' ? 'people' : 'names'),
              snapshotId: store.pin } } };
        } catch (error) {
          close();
          throw error;
        }
      },
    };
  }
  try {
    const result = await observeBudget(input, fixtures, population(input, fixtures), provider);
    const { charged } = result.protected;
    // Compare actual engine access with the independent action log, including failures.
    const order = plan === 'identity' ? fixtures.prepared : fixtures.lookup;
    const intended = charged.filter(a => /^(identity|scan|lookup):/.test(a))
      .map(a => order.indexOf(a.split(':')[1]));
    assert.deepEqual(events.reads, intended);
    assert.deepEqual(events.access, charged.filter(a => /^(inspect:|build:|lookup:|validate:|retry$)/.test(a)));
    const built = plan !== 'unsupported' && (plan !== 'construct' || charged.includes('compile'));
    assert.equal(events.compiles, Number(built));
    assert.equal(events.acquisitions, Number(built && (plan !== 'open' || charged.includes('open'))));
    return result;
  } finally {
    store?.storage.close();
    assert.equal(events.releases, events.acquisitions);
  }
}

// Additional tests use their own schedules and stay outside the CTS case count.
const directory = {
  snapshots: { stale: 11, pinned: 12, current: 13,
    values: { 11: { bob: 'Bobby' }, 12: { alice: 'Alice', bob: 'Bob' }, 13: { bob: 'Robert' } } },
  lookup: ['alice', 'bob'], excluded: ['eve', 'bob', 'mallory'],
};

for (const engine of [sdk, cassette]) {
  runBudgetSuite(engine.name + ' ', (input, fixtures) => qualify(engine, input, fixtures));

  test(engine.name + ' charges request-time admission and compilation before lookup', async () => {
    for (const extra of [0, 3]) {
      const actions = ['open', ...Array.from({ length: extra }, (_, i) => 'inspect:' + i),
        'inspect:' + extra, 'build:alice', 'inspect:' + (extra + 1), 'build:bob', 'compile', 'lookup:bob'];
      for (let maxWork = 0; maxWork <= actions.length; maxWork++) {
        const result = await qualify(engine, { operation: 'work', plan: 'construct', extra, maxWork }, directory);
        assert.deepEqual(result.protected, { charged: actions.slice(0, maxWork), refused: actions[maxWork] ?? null });
        assert.deepEqual(result.public, maxWork === actions.length
          ? { ok: true, complete: true, value: 'Bob' } : { ok: false, error: 'work-limit' });
      }
    }
  });

  test(engine.name + ' keeps the acquired revision when a writer advances before retry', async () => {
    const input = { operation: 'work', plan: 'retry', extra: 0, maxWork: 4 };
    let advanced = false;
    const result = await qualify(engine, input, directory, storage => {
      storage.advance(1, 'Robert');
      advanced = true;
    });
    assert(advanced);
    assert.deepEqual(result.public, { ok: true, complete: true, value: 'Bob' });
    assert.deepEqual(result.protected, {
      charged: ['validate:stale', 'retry', 'scan:alice', 'scan:bob'], refused: null,
    });
  });

  test(engine.name + ' uses a refreshed index only when it matches the pin', async () => {
    const input = { operation: 'work', plan: 'retry', extra: 0, maxWork: 3 };
    const fixtures = { ...directory, snapshots: { ...directory.snapshots, current: directory.snapshots.pinned } };
    const result = await qualify(engine, input, fixtures);
    assert.deepEqual(result.public, { ok: true, complete: true, value: 'Bob' });
    assert.deepEqual(result.protected, { charged: ['validate:stale', 'retry', 'lookup:bob'], refused: null });
  });

  test(engine.name + ' stops before refused index or revision reads', async () => {
    for (const [plan, maxWork, refused] of [
      ['index', 0, 'lookup:bob'], ['stale', 0, 'validate:stale'], ['retry', 1, 'retry'],
    ]) {
      const result = await qualify(engine, { operation: 'work', plan, extra: 0, maxWork }, directory);
      assert.deepEqual(result.public, { ok: false, error: 'work-limit' });
      assert.deepEqual(result.protected, { charged: maxWork ? ['validate:stale'] : [], refused });
    }
  });

  test(engine.name + ' refuses further row reads at the same limit as width grows', async () => {
    for (const width of [8, 64]) {
      const names = Array.from({ length: width - 1 }, (_, i) =>
        'person' + String.fromCharCode(97 + Math.floor(i / 26), 97 + i % 26));
      const values = Object.fromEntries(names.map(id => [id, id]));
      const fixtures = { ...directory, lookup: [...names, 'bob'], prepared: ['bob', ...names],
        snapshots: { ...directory.snapshots, values: { 12: { ...values, bob: 'Bob' } } } };
      const scan = await qualify(engine, { operation: 'work', plan: 'scan', extra: 0, maxWork: 1 }, fixtures);
      assert.deepEqual(scan.protected, { charged: ['scan:personaa'], refused: 'scan:personab' });
      assert.deepEqual(scan.public, { ok: false, error: 'work-limit' });
      const identity = await qualify(engine, { operation: 'identityScan', extra: 0, maxIdentityInspections: 1 }, fixtures);
      assert.deepEqual(identity.protected, { charged: ['identity:bob'], refused: 'identity:personaa' });
      assert.deepEqual(identity.public, { ok: false, error: 'identity-limit' });
      const index = await qualify(engine, { operation: 'work', plan: 'index', extra: 0, maxWork: 1 }, fixtures);
      assert.deepEqual(index.public, { ok: true, complete: true, value: 'Bob' });
      assert.deepEqual(index.protected, { charged: ['lookup:bob'], refused: null });
    }
  });
}
