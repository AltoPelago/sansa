import type { AeonicCivilDateTimeHistory, AeonicCivilDateTimeOrigin, AeonicCivilDateTimePoint, AeonicCivilDateTimeInterval } from './aeonic-temporal-civil-datetime.js';
export const AEONIC_TEMPORAL_KNOWN_OFFSET_PROFILE: 'aeonic.operations.temporal.known-offset.v1';
export interface AeonicKnownOffsetResourceLimits {
  readonly maxRequestBytes: number;
  readonly maxRequestDepth: number;
  readonly maxTemporalCharacters: number;
  readonly maxInputPieces: number;
  readonly maxIntermediatePieces: number;
  readonly maxOutputPieces: number;
  readonly maxWork: number;
  readonly maxFractionDigits: number;
  readonly maxResultBytes: number;
}
export const AEONIC_TEMPORAL_KNOWN_OFFSET_DEFAULT_RESOURCE_LIMITS: Readonly<AeonicKnownOffsetResourceLimits>;
/** Nonempty complete capabilities, without duplicates. */
export type AeonicKnownOffsetCapabilities = readonly ['conversion'] | readonly ['relations']
  | readonly ['conversion', 'relations'] | readonly ['relations', 'conversion'];
export interface AeonicKnownOffsetOptions {
  readonly resourceLimits?: Partial<AeonicKnownOffsetResourceLimits>;
  readonly capabilities?: AeonicKnownOffsetCapabilities;
}
export interface AeonicAuthoredKnownOffsetBundle {
  readonly temporal: { readonly category: 'knownOffsetDateTime'; readonly value: string };
  readonly originDateGranularity?: AeonicCivilDateTimeOrigin['dateGranularity'];
  readonly originClockForm?: AeonicCivilDateTimeOrigin['clockForm'];
  readonly history?: AeonicCivilDateTimeHistory;
  /** Valid explicit claims are preserved at admission but deferred by this profile. */
  readonly clockModel?: string;
  readonly timescale?: string;
}
export interface AeonicDerivedKnownOffsetBundle {
  readonly temporal: {
    readonly category: 'knownOffsetDateTimeSet';
    /** One explicit known offset for all local coordinates: Z or +/-HH:MM. */
    readonly offset: string;
    readonly pieces: readonly (AeonicCivilDateTimePoint | AeonicCivilDateTimeInterval)[];
  };
  readonly originDateGranularity: AeonicCivilDateTimeOrigin['dateGranularity'];
  readonly originClockForm: AeonicCivilDateTimeOrigin['clockForm'];
  readonly history: AeonicCivilDateTimeHistory;
  /** First authored suffix, or undeclared for a constructed derived bundle. */
  readonly originalOffset: string;
  readonly clockModel?: string;
  readonly timescale?: string;
}
export type AeonicKnownOffsetOperand = AeonicAuthoredKnownOffsetBundle | AeonicDerivedKnownOffsetBundle;
export interface AeonicKnownOffsetProfile { readonly profile?: string }
export interface AeonicKnownOffsetConvertRequest {
  readonly operation: 'convert';
  readonly input: { readonly value: AeonicKnownOffsetOperand; readonly context?: AeonicKnownOffsetProfile;
    readonly policy: AeonicKnownOffsetProfile & { readonly destinationOffset: string } };
}
export interface AeonicKnownOffsetRelationRequest {
  readonly operation: 'equal' | 'compare' | 'relate';
  readonly input: { readonly left: AeonicKnownOffsetOperand; readonly right: AeonicKnownOffsetOperand;
    readonly context?: AeonicKnownOffsetProfile; readonly policy?: AeonicKnownOffsetProfile };
}
export type AeonicKnownOffsetRequest = AeonicKnownOffsetConvertRequest | AeonicKnownOffsetRelationRequest;
export interface AeonicKnownOffsetDiagnostic {
  readonly outcome: 'diagnostic';
  readonly reason: 'invalid_operand' | 'invalid_policy' | 'unsupported_profile' | 'unsupported_operation'
    | 'unsupported_domain' | 'unrepresentable_result' | 'resource_limit';
  readonly context: { readonly stage: 1 | 2 | 3 | 4 | 5 | 6 | 7; readonly path: string | null };
  readonly message?: string;
}
interface KnownOffsetMetadata {
  readonly evaluation: 'exact-for-policy';
  readonly clamping: 'not-applied';
}
export interface AeonicKnownOffsetConversionResult {
  readonly outcome: 'value';
  readonly value: AeonicDerivedKnownOffsetBundle;
  readonly metadata: KnownOffsetMetadata & { readonly effectivePolicy: {
    readonly profile: typeof AEONIC_TEMPORAL_KNOWN_OFFSET_PROFILE; readonly destinationOffset: string } };
}
export interface AeonicKnownOffsetRelationResult {
  readonly outcome: 'value';
  readonly value: { readonly category: 'symbol'; readonly value: 'equal' | 'notEqual' | 'before' | 'after' | 'indeterminate' | 'contains' | 'containedBy' | 'overlaps' | 'disjoint' };
  readonly metadata: KnownOffsetMetadata & {
    readonly effectivePolicy: { readonly profile: typeof AEONIC_TEMPORAL_KNOWN_OFFSET_PROFILE };
    readonly operandHistory: { readonly left: AeonicCivilDateTimeHistory; readonly right: AeonicCivilDateTimeHistory };
    readonly operandOrigin: { readonly left: AeonicCivilDateTimeOrigin; readonly right: AeonicCivilDateTimeOrigin };
    readonly operandOriginalOffset: { readonly left: string; readonly right: string };
  };
}
export type AeonicKnownOffsetResult = AeonicKnownOffsetConversionResult | AeonicKnownOffsetRelationResult | AeonicKnownOffsetDiagnostic;
/** Native JSON graph admission requires Node proxy inspection. Use the portable text API otherwise. */
export function evaluateAeonicKnownOffset(request: AeonicKnownOffsetConvertRequest, options?: AeonicKnownOffsetOptions): AeonicKnownOffsetConversionResult | AeonicKnownOffsetDiagnostic;
export function evaluateAeonicKnownOffset(request: AeonicKnownOffsetRelationRequest, options?: AeonicKnownOffsetOptions): AeonicKnownOffsetRelationResult | AeonicKnownOffsetDiagnostic;
export function evaluateAeonicKnownOffset(request: AeonicKnownOffsetRequest, options?: AeonicKnownOffsetOptions): AeonicKnownOffsetResult;
/** Portable logical JSON ingress, including browser workers. Preserves duplicate keys and raw numeric evidence. */
export function evaluateAeonicKnownOffsetText(requestText: string, options?: AeonicKnownOffsetOptions): AeonicKnownOffsetResult;
