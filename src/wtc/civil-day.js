import { parseClaim, namedZone, coordinateText, nanos } from './wtc-data.js';

const encoder = new TextEncoder();
const byteLength = (text) => encoder.encode(text).length;

export const BINDING = 'aeonic.operations.temporal.wtc-civil-day.v1';
export const PROFILE = 'aeon.wtc.civil-day.v1';
export const CAPABILITY = 'Aeonic.Operations.Temporal.WTC.CivilDayShift';
export const LIMITS = Object.freeze({
  rawInputBytes: 65536,
  logicalRequestBytes: 65536,
  depth: 32,
  nodes: 8192,
  textBytes: 65536,
  countDigits: 7,
  calendarWork: 1,
  resultBytes: 262144,
  rawOutputBytes: 262144,
});

export const invalid = Symbol('invalid_request');
const exceeded = Symbol('resource_limit');
const record = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const shape = (x, keys) =>
  record(x) && Object.keys(x).length === keys.length && keys.every((k) => Object.hasOwn(x, k));

// Decode before logical admission. Use ordered entries even for integer-like
// member names. A numeric token remains an opaque prohibited scalar.
function decode(raw, limit, native) {
  if (typeof raw === 'string') {
    if (raw.length > limit || byteLength(raw) > limit) throw exceeded;
    // Reject isolated literal halves before unescaping can combine them.
    if (/[\ud800-\udfff]/u.test(raw)) throw invalid;
  } else {
    if (!native?.isUint8Array(raw)) throw invalid;
    const byteLength = Object.getOwnPropertyDescriptor(
      Object.getPrototypeOf(Uint8Array.prototype),
      'byteLength',
    ).get;
    if (byteLength.call(raw) > limit) throw exceeded;
    raw = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(raw);
  }
  const tokens =
    /[ \t\r\n]*(?:"(?:[^"\\\u0000-\u001f]|\\(?:["\\/bfnrt]|u[\da-fA-F]{4}))*"|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null|[{}[\],:])/y;
  let pos = 0;
  function next() {
    tokens.lastIndex = pos;
    const match = tokens.exec(raw);
    if (!match) throw invalid;
    pos = tokens.lastIndex;
    return match[0].trimStart();
  }
  function string(token) {
    if (token[0] !== '"') throw invalid;
    const value = JSON.parse(token);
    if (/[\ud800-\udfff]/u.test(value)) throw invalid;
    return value;
  }
  const stack = [];
  function value(token) {
    if (token === '{' || token === '[') {
      const container = token === '{' ? new Map() : [];
      stack.push(container);
      return container;
    }
    if (token[0] === '"') return string(token);
    if (token === 'true' || token === 'false' || token === 'null') return JSON.parse(token);
    if (/^[-0-9]/.test(token)) return invalid;
    throw invalid;
  }
  const root = value(next());
  while (stack.length) {
    const parent = stack.at(-1);
    const array = Array.isArray(parent);
    let token = next();
    if (token === (array ? ']' : '}')) {
      stack.pop();
      continue;
    }
    if (array ? parent.length : parent.size) {
      if (token !== ',') throw invalid;
      token = next();
    }
    if (array) parent.push(value(token));
    else {
      const key = string(token);
      if (parent.has(key) || next() !== ':') throw invalid;
      parent.set(key, value(next()));
    }
  }
  if (/[^ \t\r\n]/.test(raw.slice(pos))) throw invalid;
  return root;
}

// Each shared occurrence spends nodes before its children are visited.
function admit(root, limits, decoded, native) {
  let bytes = limits.logicalRequestBytes,
    text = limits.textBytes,
    nodes = limits.nodes;
  function spend(n) {
    if ((bytes -= n) < 0) throw exceeded;
  }
  function string(s) {
    spend(2);
    for (const ch of s) {
      const cp = ch.codePointAt(0);
      if (cp >= 0xd800 && cp <= 0xdfff) throw invalid;
      const size = cp < 128 ? 1 : cp < 2048 ? 2 : cp < 65536 ? 3 : 4;
      if ((text -= size) < 0) throw exceeded;
      spend(ch === '"' || ch === '\\' ? 2 : cp < 32 ? ([8, 9, 10, 12, 13].includes(cp) ? 2 : 6) : size);
    }
  }
  const completed = [];
  // Keep an independent set of bounded-height roots only for callers
  // that raise depth. It lets us retry smaller parts on clone overflow.
  const shallow = !decoded && limits.depth > LIMITS.depth ? [] : null;
  const active = new Set(),
    stack = [];
  function enter(v) {
    if (typeof v === 'string') string(v);
    else if (v === null || typeof v === 'boolean') spend(v === false ? 5 : 4);
    else {
      if (typeof v !== 'object' || (!decoded && native.unsupported(v))) throw invalid;
      if (stack.length >= limits.depth) throw exceeded;
      if (active.has(v)) throw invalid;
      spend(2);
      active.add(v);
      const out = decoded ? (Array.isArray(v) ? [] : Object.create(null)) : null;
      stack.push({
        v,
        out,
        start: completed.length,
        shallowStart: shallow?.length,
        height: 1,
        iterator: decoded ? v.entries() : native.members(v, nodes),
        first: true,
      });
      return out;
    }
    return v;
  }
  if (--nodes < 0) throw exceeded;
  const result = enter(root);
  try {
    while (stack.length) {
      const frame = stack.at(-1),
        step = frame.iterator.next();
      if (step.done) {
        // A scalar-only record can be checked now, before a later sibling
        // exhausts a guard or a deep ancestor reaches the native clone stack.
        // Never clone a subtree until all of its descriptors have passed.
        if (!decoded && frame.height === 1 && !Array.isArray(frame.v)) {
          const snapshot = structuredClone(frame.v);
          if (Object.getPrototypeOf(snapshot) !== Object.prototype) throw invalid;
        }
        if (!decoded && frame.height > 1) {
          // Arrays cannot conceal record brands. Leave independent record
          // roots separate across array siblings, regardless of height.
          if (!Array.isArray(frame.v)) {
            completed.length = frame.start;
            completed.push(frame.v);
          }
          if (shallow && frame.height <= LIMITS.depth) {
            shallow.length = frame.shallowStart;
            shallow.push(frame.v);
          }
        }
        active.delete(frame.v);
        stack.pop();
        const parent = stack.at(-1);
        if (parent) parent.height = Math.max(parent.height, frame.height + 1);
        continue;
      }
      const [key, item] = step.value;
      if (!frame.first) spend(1);
      frame.first = false;
      if (typeof key === 'string') {
        string(key);
        spend(1);
      }
      if (--nodes < 0) throw exceeded;
      if (!decoded && (!item?.enumerable || !Object.hasOwn(item, 'value'))) throw invalid;
      const child = enter(decoded ? item : item.value);
      if (decoded) frame.out[key] = child;
    }
  } catch (error) {
    // Some native slots (e.g. array iterators) can only be recognized
    // during cloning. A later guard cannot mask a completed invalid
    // sibling. Never clone the active, only partially checked containers.
    if (error === exceeded) {
      for (const value of completed) snapshotNative(value, shallow);
    }
    throw error;
  }
  return decoded ? result : snapshotNative(root, shallow);
}

function snapshotNative(root, shallow) {
  // The platform also rejects non-cloneable internal slots (e.g. WeakRef
  // or an iterator disguised as a record) without consuming the iterator.
  try {
    const snapshot = structuredClone(root);
    // Some host instances can be cloned but lose ordinary fields and
    // recover a built-in prototype. Reject them even in nested positions.
    const pending = [snapshot];
    while (pending.length) {
      const value = pending.pop();
      if (value === null || typeof value !== 'object') continue;
      if (!Array.isArray(value) && Object.getPrototypeOf(value) !== Object.prototype) throw invalid;
      for (const key of Object.keys(value)) pending.push(value[key]);
    }
    return snapshot;
  } catch (error) {
    // A raised depth limit can admit plain graphs beyond the host clone
    // stack. Keep the already checked input for synchronous shape checks.
    if (error instanceof RangeError) {
      // Disjoint shallow subtrees may contain unsupported slots hidden
      // behind the deep branch. Audit this forest at most once per call.
      while (shallow?.length) snapshotNative(shallow.pop());
      return root;
    }
    throw error;
  }
}

export function evaluate(input, raw, limits, profile, available, native) {
  let claim,
    calendar = '0';
  function fail(reason, stage, location) {
    const result = { outcome: 'diagnostic', reason, stage, location, work: { calendar } };
    if (claim && byteLength(JSON.stringify({ ...result, claim })) <= 4096) result.claim = claim;
    return result;
  }
  let req;
  try {
    req = admit(raw ? decode(input, limits.rawInputBytes, native) : input, limits, raw, native);
  } catch (error) {
    return fail(error === exceeded ? 'resource_limit' : 'invalid_request', 'admission', 'root');
  }
  const badShape = (reason) => fail(reason, 'shape', 'root');
  if (!shape(req, ['binding', 'operation', 'input', 'policy'])) return badShape('invalid_request');
  if (req.binding !== BINDING) return badShape('unsupported_binding');
  if (req.operation !== 'shiftCivilDay') return badShape('unsupported_operation');
  if (!available) return badShape('unsupported_capability');
  if (!shape(req.input, ['claim'])) return badShape('invalid_request');
  const policy = req.policy,
    badPolicy = (reason) => fail(reason, 'policy', 'policy');
  if (!record(policy) || Object.keys(policy).some((k) => k !== 'count' && k !== 'profile'))
    return badPolicy('invalid_policy');
  const selected = Object.hasOwn(policy, 'profile') ? policy.profile : profile;
  if (typeof selected !== 'string') return badPolicy('invalid_policy');
  if (selected !== PROFILE) return badPolicy('unsupported_profile');
  if (!Object.hasOwn(policy, 'count')) return badPolicy('invalid_policy');
  const count = policy.count;
  if (typeof count !== 'string' || !/^(?:0|-?[1-9]\d*)$/.test(count)) return badPolicy('invalid_policy');
  const digits = count.length - Number(count[0] === '-');
  if (digits > limits.countDigits) return badPolicy('resource_limit');

  const source = req.input.claim,
    reject = (reason) => fail(reason, 'input', 'claim');
  if (!shape(source, ['datatype', 'text']) || source.datatype !== 'wtc' || typeof source.text !== 'string')
    return reject('invalid_operand');
  const parsed = parseClaim(source.text);
  // The shared reader also recognizes reduced clocks. Reject a seconds
  // field without minutes and any normalization inside the authored zone.
  if (
    !parsed ||
    (parsed.second && !parsed.minute) ||
    parsed.zone !== source.text.slice(source.text.indexOf('&') + 1)
  )
    return reject('malformed_wtc');
  if (parsed.second === '60') return reject('unsupported_second');
  if (parsed.fraction.length > 9) return reject('unsupported_fraction_precision');
  if (parsed.date.length !== 10 || !parsed.second) return reject('incomplete_civil_fields');
  if (parsed.anchor === 'Z') return reject('unsupported_temporal_anchor');
  if (!namedZone(parsed.zone)) return reject('unsupported_temporal_context');
  claim = { datatype: 'wtc', text: source.text };
  if (!limits.calendarWork) return fail('resource_limit', 'calendar', 'work');
  calendar = '1';
  const target = digits <= 7 && coordinateText(parsed.position + BigInt(count) * 86400n * nanos);
  if (!target) return fail('target_year_out_of_range', 'calendar', 'target');
  const offsetDisposition =
    count === '0'
      ? 'preserved'
      : !parsed.anchor
        ? 'absent'
        : parsed.anchor === '-00:00'
          ? 'unknownPreserved'
          : 'knownOffsetOmitted';
  const end = source.text.indexOf('&') - (offsetDisposition === 'knownOffsetOmitted' ? 6 : 0);
  const text = target.slice(0, 10) + source.text.slice(10, end) + '&' + parsed.zone;
  const result = {
    outcome: 'derived',
    operation: req.operation,
    count,
    claim,
    derivedClaim: { datatype: 'wtc', text },
    offsetDisposition,
    work: { calendar },
  };
  return byteLength(JSON.stringify(result)) > Math.min(limits.resultBytes, limits.rawOutputBytes)
    ? fail('resource_limit', 'output', 'result')
    : result;
}

// Only literal request text crosses the browser worker boundary.
export function shiftCivilDayText(text) {
  return evaluate(text, true, LIMITS, undefined, true);
}
