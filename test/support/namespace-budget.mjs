// Test host for the candidate schedules. Never return the audit trace to the caller.
import assert from 'node:assert/strict';
import { NamespaceFault, openView } from '@altopelago/sansa/namespaces';
import { resolveValues } from '@altopelago/sansa/semantic-values';

const selection = {
  definition: { id: 'directory', version: '1' }, exposureRef: 'listed',
  root: { kind: 'fresh' }, mounts: {}, profiles: {},
};

export function execution(schedule, allowance, trace) {
  assert(Number.isSafeInteger(allowance) && allowance >= 0);
  let remaining = allowance;
  let failure;
  function checkActive() {
    if (failure) throw failure;
  }
  return {
    schedule, checkActive,
    charge(pool, action, units) {
      checkActive();
      assert.equal(pool, 'work');
      assert(Number.isSafeInteger(units) && units > 0);
      if (units > remaining) {
        trace.refused = action;
        failure = new NamespaceFault('exhausted');
        throw failure;
      }
      remaining -= units;
      trace.charged.push(action);
    },
  };
}

// Setup builds the fixture's physical source independently of the request.
export function population(input, fixtures) {
  assert(Number.isSafeInteger(input.extra) && input.extra >= 0 && input.extra <= fixtures.excluded.length);
  const visible = input.operation === 'identityScan' ? fixtures.prepared : fixtures.lookup;
  return [
    ...fixtures.excluded.slice(0, input.extra).map(id => ({ id, listed: false })),
    ...visible.map(id => ({ id, listed: true })),
  ];
}

function directory(source, snapshots, identity, charge) {
  const rows = [];
  const index = new Map();
  const members = new Set();
  const revision = snapshots.pinned;
  for (let i = 0; i < source.length; i++) {
    charge?.('inspect:' + i);
    const { id, listed } = source[i];
    if (!listed) continue;
    charge?.('build:' + id);
    const address = identity ? '$.people[' + rows.length + ']' : '$.' + id;
    const row = { id, address, value: snapshots.values[revision][id] };
    // Precompute trace labels so logging a refusal never needs an identity lookup.
    rows.push({ row, scan: 'scan:' + id, identity: 'identity:' + id });
    members.add(row);
    index.set(id, row);
  }
  return { revision, rows, index, members };
}

function provider(input, source, snapshots, trace, audit) {
  const identity = input.operation === 'identityScan';
  const plan = identity ? 'identity' : input.plan;
  const prepared = plan !== 'construct' && plan !== 'unsupported'
    ? directory(source, snapshots, identity) : undefined;
  return {
    async open(request, host) {
      if (plan === 'unsupported') return { ok: false, code: 'unsupported' };
      const charge = action => host.charge('work', action, 1);
      if (plan === 'open' || plan === 'construct') charge('open');
      const store = prepared ?? directory(source, snapshots, identity, charge);
      const pin = String(store.revision);
      if (request.sourcePin !== pin) throw new NamespaceFault('incompatible');
      const root = { address: '$' };
      const people = { address: '$.people' };
      function indexFor(revision) {
        return revision === store.revision ? store.index : undefined;
      }

      function lookup(name) {
        let index;
        if (plan === 'stale' || plan === 'retry') {
          charge('validate:stale');
          index = indexFor(snapshots.stale);
          if (!index && input.retired) throw new NamespaceFault('unavailable');
          if (!index && plan === 'retry') {
            charge('retry');
            index = indexFor(snapshots.current);
          }
        } else if (plan !== 'scan') {
          assert(['open', 'index', 'construct'].includes(plan));
          index = store.index;
        }
        if (index) {
          charge('lookup:' + name);
          return index.get(name);
        }
        for (const { row, scan } of store.rows) {
          charge(scan);
          if (row.id === name) return row;
        }
      }

      const namespace = {
        root,
        member(parent, name) {
          if (parent !== root) return undefined;
          return identity ? (name === 'people' ? people : undefined) : lookup(name);
        },
        *children(parent) {
          if (parent !== people) return;
          for (const entry of store.rows) {
            // Resolve can pull a candidate before refusing the identity callback.
            audit.pending = entry.identity;
            yield entry.row;
          }
        },
        identity(row) {
          trace.charged.push(audit.pending);
          audit.pending = null;
          return row.id;
        },
      };
      audit.opened++;
      return { ok: true, view: {
        namespace, sourcePin: pin, assurance: 'ordinary',
        scope: { selection, namespaceId: 'directory', snapshotId: pin },
        capabilities: ['resolve', 'structural-identity'],
        location: b => b === root || (identity && b === people) || store.members.has(b)
          ? { bindingId: b.address, canonicalAddress: b.address } : undefined,
        async close() { audit.closed++; },
      } };
    },
  };
}

const failure = error => ({ ok: false, error });
function safeError(code) {
  if (code === 'exhausted') return failure('work-limit');
  if (code === 'unsupported') return failure('scope-unavailable');
  assert.fail('unexpected namespace failure ' + code);
}

export async function observeBudget(input, fixtures, physical = population(input, fixtures), makeProvider = provider) {
  const trace = { charged: [], refused: null };
  const audit = { opened: 0, closed: 0, pending: null };
  const identity = input.operation === 'identityScan';
  assert(identity || input.operation === 'work');
  const host = execution(identity ? 'identity' : input.plan, input.maxWork ?? 0, trace);
  const backend = makeProvider(input, physical, fixtures.snapshots, trace, audit, selection);

  async function evaluate() {
    const opened = await openView(backend, {
      selection, sourcePin: String(fixtures.snapshots.pinned), assurance: 'ordinary',
      required: identity ? ['resolve', 'structural-identity'] : ['resolve'],
    }, host);
    if (!opened.ok) return safeError(opened.code);
    try {
      const result = identity
        ? resolveValues(opened.view, '$.people.\\bob\\', { maxIdentityInspections: input.maxIdentityInspections })
        : resolveValues(opened.view, '$.bob');
      if (!result.ok) {
        assert(identity);
        assert.equal(result.errors[0].code, 'SANSA_RESOLVE_IDENTITY_LIMIT_EXCEEDED');
        assert.equal(result.value, undefined);
        assert(audit.pending);
        trace.refused = audit.pending;
        return failure('identity-limit');
      }
      const { occurrences, envelope } = result.value;
      assert.equal(occurrences.length, 1);
      const { binding, canonicalAddress } = occurrences[0].value;
      return { ok: true, complete: envelope.complete,
        ...(identity ? { address: canonicalAddress } : { value: binding.value }) };
    } catch (error) {
      if (!(error instanceof NamespaceFault)) throw error;
      if (input.retired && error.code === 'unavailable') return failure('unavailable-context');
      return safeError(error.code);
    } finally {
      await opened.view.close();
    }
  }
  const outcome = await evaluate();
  assert.equal(audit.closed, audit.opened);
  if (trace.refused && !identity) assert.throws(host.checkActive, { code: 'exhausted' });
  return { public: outcome, protected: trace };
}
