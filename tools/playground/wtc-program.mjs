import { provisionMaterialization, provisionElapsed, canonical } from '../../src/wtc/elapsed.js';
import { createWtcTrustStore } from '../../src/wtc/wtc-authority.js';
import { shiftCivilDayText } from '../../src/wtc/civil-day.js';
import { createWtcContext } from '../../src/wtc/temporal-wtc.js';
import { provisionTable } from '../../src/wtc/wtc-authority.js';
import { parseStrictJson, exceedsJsonDepth } from '../../src/wtc/json.js';
export async function demoAuthority(bytes) {
  return provisionTable({ artifact: bytes, expectedDigest: DIGEST }, async (raw) => {
    const digest = await crypto.subtle.digest('SHA-256', raw);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  });
}
const mappingPin = {
  authority: 'demo:synthetic',
  release: '1',
  sha256: '51531c0dffb541c6980109a418fc0203c52daf38d010464e0eca5d3d6ce6bf6d',
};
const DIGEST = 'b59138db9ab45dab1e0d666fec85085c9a2a5b5242b363ecf9771f16d85ec017';
/** The browser can reference actual earlier state; it cannot supply trust or receipts. */
function parseProgram(text) {
  if (
    typeof text !== 'string' ||
    text.length > 262144 ||
    new TextEncoder().encode(text).length > 262144 ||
    exceedsJsonDepth(text, 8)
  )
    throw new TypeError('Playground program exceeds its byte/depth allowance');
  const program = parseStrictJson(text);
  if (
    !program ||
    Array.isArray(program) ||
    Object.keys(program).some((k) => k !== 'steps') ||
    !Array.isArray(program.steps) ||
    program.steps.length < 1 ||
    program.steps.length > 8
  )
    throw new TypeError('Use one through eight operation steps');
  return program;
}

// Hash only the canonical payload in the worker. The synchronous provisioner
// must consume the identical payload and check the fixed demo pin.
async function demoMapping(loadMapping) {
  const raw = await loadMapping();
  if (typeof raw !== 'string' || raw.length > 4096) throw new TypeError('Invalid demo mapping');
  const payload = canonical(parseStrictJson(raw).payload);
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload));
  const hex = Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
  return { raw, digest: (text) => (text === payload ? hex : null) };
}

export async function runWithDemo(text, loadArtifact, loadMapping) {
  const program = parseProgram(text);
  const needsAuthority = program.steps.some((step) => step?.civilDay !== true);
  const authority = needsAuthority ? await demoAuthority(await loadArtifact()) : undefined;
  const mapping = program.steps.some((step) => step?.elapsed === true)
    ? await demoMapping(loadMapping)
    : null;
  return execute(program, authority, mapping);
}

export function runWtcPlaygroundProgram(text, authority) {
  return execute(parseProgram(text), authority);
}

function execute(program, authority, mapping) {
  const trustStore = createWtcTrustStore();
  let context, elapsed, formatter;
  const actual = [],
    steps = [];
  for (const step of program.steps) {
    if (
      !step ||
      Array.isArray(step) ||
      typeof step !== 'object' ||
      Object.keys(step).some(
        (k) => !['requestText', 'source', 'civilDay', 'elapsed', 'materializeElapsed'].includes(k),
      ) ||
      (Object.hasOwn(step, 'civilDay') && step.civilDay !== true) ||
      (Object.hasOwn(step, 'elapsed') && (step.elapsed !== true || step.civilDay)) ||
      (Object.hasOwn(step, 'materializeElapsed') &&
        (step.materializeElapsed !== true || step.civilDay || step.elapsed)) ||
      typeof step.requestText !== 'string'
    )
      throw new TypeError('Invalid playground operation');
    if (step.civilDay) {
      if (step.source != null) throw new TypeError('Shifts cannot consume assessment handles');
      actual.push(null);
      steps.push({ result: shiftCivilDayText(step.requestText) });
      continue;
    }
    if (step.materializeElapsed) {
      const previous = Number.isInteger(step.source) && actual[step.source];
      if (!previous?.handle) throw new TypeError('Select an earlier elapsed instant');
      formatter ??= provisionMaterialization({
        trustStore,
        allow: JSON.stringify([
          {
            mappingAuthority: {
              ...mappingPin,
              profile: 'aeon.utc-tai.v1',
              version: '1',
              epoch: '1970-01-01T00:00:00 TAI',
            },
            timezoneAuthority: authority.pin,
          },
        ]),
      });
      const out = formatter.evaluateText(step.requestText, { handles: { instant: previous.handle } });
      actual.push(out);
      steps.push({ result: out.result });
      continue;
    }
    if (step.elapsed) {
      if (!mapping) throw new TypeError('Elapsed operations require a verified mapping');
      elapsed ??= provisionElapsed(
        {
          authority,
          trustStore,
          mapping: mapping.raw,
          pin: mappingPin,
        },
        mapping.digest,
      );
      const options = {};
      if (step.source != null) {
        const previous = actual[step.source];
        const handle = previous?.handle ?? previous?.materializationHandle ?? previous?.assessmentHandle;
        if (!Number.isInteger(step.source) || !handle)
          throw new TypeError('Select an earlier trusted result');
        options.handles = { source: handle, left: handle };
      }
      const out = elapsed.evaluateText(step.requestText, options);
      actual.push(out);
      steps.push({ result: out.result });
      continue;
    }
    context ??= createWtcContext({ authority, trustStore });
    const options = {};
    if (step.source !== undefined && step.source !== null) {
      if (!Number.isInteger(step.source) || step.source < 0 || step.source >= actual.length)
        throw new TypeError('Select an earlier returned state');
      const previous = actual[step.source];
      if (!previous || 'handle' in previous) throw new TypeError('Shift results have no assessment handles');
      Object.assign(options, {
        assessmentHandle: previous.assessmentHandle,
        materializationHandle: previous.materializationHandle,
        receipt: previous.receipt,
      });
    }
    const out = context.evaluateText(step.requestText, options);
    actual.push(out);
    steps.push({ result: out.result, state: out.state, trace: out.trace });
  }
  return {
    outcome: 'wtc-program',
    authority: context?.authority ?? authority?.pin ?? null,
    authorityKind: context || elapsed ? 'synthetic' : 'none',
    steps,
  };
}
