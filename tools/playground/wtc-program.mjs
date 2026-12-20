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

export async function runWithDemo(text, loadArtifact) {
  const program = parseProgram(text);
  const needsAuthority = program.steps.some((step) => step?.civilDay !== true);
  const authority = needsAuthority ? await demoAuthority(await loadArtifact()) : undefined;
  return execute(program, authority);
}

export function runWtcPlaygroundProgram(text, authority) {
  return execute(parseProgram(text), authority);
}

function execute(program, authority) {
  let context;
  const actual = [],
    steps = [];
  for (const step of program.steps) {
    if (
      !step ||
      Array.isArray(step) ||
      typeof step !== 'object' ||
      Object.keys(step).some((k) => !['requestText', 'source', 'civilDay'].includes(k)) ||
      (Object.hasOwn(step, 'civilDay') && step.civilDay !== true) ||
      typeof step.requestText !== 'string'
    )
      throw new TypeError('Invalid playground operation');
    if (step.civilDay) {
      if (step.source != null) throw new TypeError('Shifts cannot consume assessment handles');
      actual.push(null);
      steps.push({ result: shiftCivilDayText(step.requestText) });
      continue;
    }
    context ??= createWtcContext({ authority });
    const options = {};
    if (step.source !== undefined && step.source !== null) {
      if (!Number.isInteger(step.source) || step.source < 0 || step.source >= actual.length)
        throw new TypeError('Select an earlier returned state');
      const previous = actual[step.source];
      if (!previous) throw new TypeError('Shift results have no assessment handles');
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
    authority: context?.authority ?? null,
    authorityKind: context ? 'synthetic' : 'none',
    steps,
  };
}
