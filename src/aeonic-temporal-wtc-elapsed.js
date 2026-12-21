import { createHash } from 'node:crypto';
import { native } from './wtc/native.js';
import { provisionElapsed } from './wtc/elapsed.js';
export { BINDING, PROFILE, CAPABILITY, LIMITS } from './wtc/elapsed.js';

export function createElapsedContext(options) {
  return provisionElapsed(options, (data) => createHash('sha256').update(data).digest('hex'), native);
}
