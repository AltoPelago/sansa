import { native, plain } from './wtc/native.js';
import { PROFILE, CAPABILITY, LIMITS, evaluate } from './wtc/civil-day.js';
export { PROFILE, CAPABILITY, LIMITS, BINDING } from './wtc/civil-day.js';

const record = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

function settings(base, overrides) {
  if (!record(overrides) || !plain(overrides)) throw new TypeError('Expected resource limits');
  const out = { ...base };
  for (const key of Reflect.ownKeys(overrides)) {
    const n = Object.getOwnPropertyDescriptor(overrides, key).value;
    // Keep every admitted graph within the native snapshot stack.
    const capacity = key === 'depth' ? 128 : 2147483647;
    if (!Object.hasOwn(base, key) || !Number.isInteger(n) || n < 0 || n > capacity)
      throw new TypeError('Invalid resource limit');
    out[key] = n;
  }
  return out;
}

export function createCivilDayContext(options = {}) {
  const config = {};
  if (!record(options) || !plain(options)) throw new TypeError('Expected context settings');
  for (const key of Reflect.ownKeys(options)) {
    const value = Object.getOwnPropertyDescriptor(options, key).value;
    if (!['profile', 'capabilities', 'resourceLimits'].includes(key) || value === undefined)
      throw new TypeError('Invalid context setting');
    config[key] = value;
  }
  const { profile, capabilities = [CAPABILITY], resourceLimits = {} } = config;
  if (profile !== undefined && profile !== PROFILE) throw new TypeError('Invalid profile');
  if (
    !Array.isArray(capabilities) ||
    !plain(capabilities) ||
    capabilities.length > 1 ||
    (capabilities.length && Object.getOwnPropertyDescriptor(capabilities, 0)?.value !== CAPABILITY)
  )
    throw new TypeError('Invalid capabilities');
  const available = capabilities.length === 1;
  const limits = settings(LIMITS, resourceLimits);
  return Object.freeze({
    shiftCivilDay: (request, overrides = {}) =>
      evaluate(request, false, settings(limits, overrides), profile, available, native),
    shiftCivilDayText: (text, overrides = {}) =>
      evaluate(text, true, settings(limits, overrides), profile, available, native),
  });
}
export const { shiftCivilDay, shiftCivilDayText } = createCivilDayContext();
