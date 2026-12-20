// The Node entry point owns synchronous SHA-256 verification.
import { createHash } from 'node:crypto';
import { provisionTable } from './wtc/wtc-authority.js';
export * from './wtc/temporal-wtc.js';
export function createWtcTransitionAuthority(options) {
  return provisionTable(options, (bytes) => createHash('sha256').update(bytes).digest('hex'));
}
