import assert from 'node:assert/strict';
import test from 'node:test';
import { execution, observeBudget, population } from './support/namespace-budget.mjs';

const fixtures = {
  snapshots: { stale: 11, pinned: 12, current: 13,
    values: { 11: { bob: 'Bobby' }, 12: { alice: 'Alice', bob: 'Bob' }, 13: { bob: 'Robert' } } },
  prepared: ['bob', 'alice'], lookup: ['alice', 'bob'], excluded: ['eve', 'bob', 'mallory'],
};
const work = (plan, maxWork, extra = 0) => ({ operation: 'work', plan, maxWork, extra });
const success = { ok: true, complete: true, value: 'Bob' };
const exhausted = { ok: false, error: 'work-limit' };

test('a refused debit stops the operation, including later smaller charges', () => {
  const trace = { charged: [], refused: null };
  const host = execution('shared', 3, trace);
  host.charge('work', 'construct', 2);
  assert.throws(() => host.charge('work', 'retry', 2), { code: 'exhausted' });
  assert.throws(() => host.charge('work', 'lookup', 1), { code: 'exhausted' });
  assert.throws(host.checkActive, { code: 'exhausted' });
  assert.deepEqual(trace, { charged: ['construct'], refused: 'retry' });
});

test('request construction shares the lookup pool and stops before each refused action', async () => {
  for (const extra of [0, 3]) {
    const actions = ['open', ...Array.from({ length: extra }, (_, i) => 'inspect:' + i),
      'inspect:' + extra, 'build:alice', 'inspect:' + (extra + 1), 'build:bob', 'lookup:bob'];
    for (let limit = 0; limit <= actions.length; limit++) {
      const input = work('construct', limit, extra);
      const reads = [];
      const source = population(input, fixtures).map(({ id, listed }, i) => ({
        get listed() { reads.push('inspect:' + i); return listed; }, id,
      }));
      const values = {
        get alice() { reads.push('build:alice'); return 'Alice'; },
        get bob() { reads.push('build:bob'); return 'Bob'; },
      };
      const snapshots = { ...fixtures.snapshots, values: { 12: values } };
      const result = await observeBudget(input, { ...fixtures, snapshots }, source);
      const charged = actions.slice(0, limit);
      assert.deepEqual(reads, charged.filter(action => /^(inspect|build):/.test(action)));
      assert.deepEqual(result.protected, { charged, refused: actions[limit] ?? null });
      assert.deepEqual(result.public, limit === actions.length ? success : exhausted);
    }
  }
});

test('unsupported policy refuses before source inspection regardless of hidden rows', async () => {
  for (const extra of [0, 3]) {
    const input = work('unsupported', 1, extra);
    const source = population(input, fixtures).map(() => ({
      get listed() { assert.fail('unsupported plan inspected the population'); },
    }));
    assert.deepEqual(await observeBudget(input, fixtures, source), {
      public: { ok: false, error: 'scope-unavailable' }, protected: { charged: [], refused: null },
    });
  }
});

test('scan, index and fallback preserve the pin and use independent physical schedules', async () => {
  for (const [plan, needed] of [['scan', 2], ['index', 1], ['stale', 3], ['retry', 4]]) {
    const short = await observeBudget(work(plan, needed - 1), fixtures);
    assert.deepEqual(short.public, exhausted);
    assert.equal(short.protected.charged.length, needed - 1);
    assert.deepEqual((await observeBudget(work(plan, needed), fixtures)).public, success);
  }
  const retired = await observeBudget({ ...work('retry', 4), retired: true }, fixtures);
  assert.deepEqual(retired, { public: { ok: false, error: 'unavailable-context' },
    protected: { charged: ['validate:stale'], refused: null } });
});

test('Resolve must finish the uniqueness scan even with Bob first', async () => {
  for (const extra of [0, 3]) {
    const request = { operation: 'identityScan', maxIdentityInspections: 1, extra };
    assert.deepEqual(await observeBudget(request, fixtures), {
      public: { ok: false, error: 'identity-limit' },
      protected: { charged: ['identity:bob'], refused: 'identity:alice' },
    });
    const exact = await observeBudget({ ...request, maxIdentityInspections: 2 }, fixtures);
    assert.deepEqual(exact.public, { ok: true, complete: true, address: '$.people[0]' });
  }
});

test('a refused validation or retry never reads the corresponding revision', async () => {
  for (let limit = 0; limit <= 4; limit++) {
    const reads = [];
    const snapshots = {
      ...fixtures.snapshots,
      get stale() { reads.push('validate:stale'); return 11; },
      get current() { reads.push('retry'); return 13; },
    };
    const result = await observeBudget(work('retry', limit), { ...fixtures, snapshots });
    const actions = ['validate:stale', 'retry', 'scan:alice', 'scan:bob'];
    assert.deepEqual(reads, actions.slice(0, Math.min(limit, 2)));
    assert.deepEqual(result.protected, { charged: actions.slice(0, limit), refused: actions[limit] ?? null });
    assert.deepEqual(result.public, limit === 4 ? success : exhausted);
  }
});
