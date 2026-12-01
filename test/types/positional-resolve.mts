import { parsePositionalAddress, resolvePositionalAddress, SansaParseError, type SansaParseErrorCode } from '../../src/index.js';

export function hasEmptyRangeParseError(source: string) {
  const result = parsePositionalAddress(source);
  return !result.ok && result.errors[0].code === 'SANSA_EMPTY_POSITION_RANGE';
}

export function hasEmptyRangeResolveError(source: string) {
  const result = resolvePositionalAddress(source, { root: {} });
  return !result.ok && result.errors[0].code === 'SANSA_EMPTY_POSITION_RANGE';
}

export function isInvalidPositionalCombination(error: unknown) {
  return error instanceof SansaParseError && error.code === 'SANSA_POSITION_INVALID_COMBINATION';
}

export function readParseErrorCode(error: unknown): SansaParseErrorCode | undefined {
  if (error instanceof SansaParseError) return error.code;
}
