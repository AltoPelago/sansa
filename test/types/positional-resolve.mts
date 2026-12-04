import { parsePositionalAddress, resolveAddress, resolvePositionalAddress, SansaParseError, type SansaParseErrorCode } from '../../src/index.js';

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

export function readRankedLimit(source: string) {
  const parsed = parsePositionalAddress(source);
  if (!parsed.ok) return;
  const root = { id: 'root' };
  const result = resolveAddress(parsed.address, {
    root,
    positionTraversal: { ordered: true, children: () => [root] },
  }, { maxPositionCandidates: 1, shouldCancel: () => false });
  return !result.ok && result.errors[0].code === 'SANSA_RESOLVE_POSITION_CANDIDATE_LIMIT_EXCEEDED'
    ? result.errors[0].budget : undefined;
}

export function resolveOrdinaryWithUnorderedFacet() {
  const root = { id: 'root' };
  const namespace = { root, positionTraversal: { ordered: false as const } };
  return resolveAddress('$', namespace);
}
