import { createHash } from 'node:crypto';
import { native } from './wtc/native.js';
import { provisionElapsed, provisionMaterialization } from './wtc/elapsed.js';
export {
  MATERIALIZATION_BINDING,
  MATERIALIZATION_PROFILE,
  MATERIALIZATION_CAPABILITY,
  MATERIALIZATION_LIMITS,
  BINDING,
  PROFILE,
  CAPABILITY,
  LIMITS,
} from './wtc/elapsed.js';

export function createElapsedContext(options) {
  return provisionElapsed(options, (data) => createHash('sha256').update(data).digest('hex'), native);
}

export function createElapsedMaterializationContext(options) {
  return provisionMaterialization(options, native);
}
