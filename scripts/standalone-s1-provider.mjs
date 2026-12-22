// Supplemental parity adapter for the three S1 semantic cases only.
import assert from 'node:assert/strict';
import { openProvider } from './standalone-prepared.mjs';
import { detachLocalValues, materializeResults } from '@altopelago/sansa/semantic-values';
import { observePaths, run as local } from './standalone-cts-adapter.mjs';

function capture(records, { maxUnits = 10_000 } = {}) {
  assert.throws(() => detachLocalValues(records), { code: 'unsupported' });
  const handle = materializeResults(records, {
    mode: 'values', maxUnits,
    authorize: action => action === 'capture' || action === 'read',
  });
  try {
    // This fixture host permits retaining a typed read after closing the view.
    return handle.read();
  } finally {
    handle.dispose();
  }
}

export async function run(input) {
  assert.equal(input.case, 'S1');
  assert(!Object.hasOwn(input, 'limit'));
  const reference = await local(structuredClone(input));
  let opens = 0;
  const observed = await observePaths(input, process.env.SANSA_LOCAL_EXPLICIT === '1', {
    open(prepared, options) {
      opens++;
      return openProvider(prepared, options);
    },
    capture,
  });
  assert.equal(opens, input.queryOrder ? 1 : 2);
  assert.deepEqual(observed, reference);
  return observed;
}
