import type { AeonicKnownOffsetResourceLimits, AeonicKnownOffsetOperand, AeonicDerivedKnownOffsetBundle, AeonicKnownOffsetDiagnostic } from './aeonic-temporal-known-offset.js';
export const AEONIC_TEMPORAL_KNOWN_OFFSET_MATERIALIZATION_PROFILE: 'aeonic.operations.temporal.known-offset-materialization.v1';
export interface AeonicKnownOffsetMaterializationResourceLimits extends AeonicKnownOffsetResourceLimits {
  readonly maxOutputCharacters: number;
}
export const AEONIC_TEMPORAL_KNOWN_OFFSET_MATERIALIZATION_DEFAULT_RESOURCE_LIMITS: Readonly<AeonicKnownOffsetMaterializationResourceLimits>;
export interface AeonicKnownOffsetMaterializationOptions {
  readonly resourceLimits?: Partial<AeonicKnownOffsetMaterializationResourceLimits>;
  /** Exactly the complete Materialization capability, without holes or duplicates. */
  readonly capabilities?: readonly ['materialization'];
}
export interface AeonicKnownOffsetMaterializationPolicy {
  readonly profile?: string;
  readonly dateGranularity: 'year' | 'month' | 'day';
  readonly clockForm: 'hour' | 'minute' | 'second';
}
export interface AeonicKnownOffsetMaterializationRequest {
  readonly operation: 'materialize';
  readonly input: {
    readonly value: AeonicKnownOffsetOperand;
    readonly context?: { readonly profile?: string };
    readonly policy: AeonicKnownOffsetMaterializationPolicy;
  };
}
export interface AeonicKnownOffsetMaterializedResult {
  readonly outcome: 'value';
  readonly literal: string;
  readonly value: AeonicDerivedKnownOffsetBundle;
  readonly metadata: {
    readonly evaluation: 'exact-for-policy';
    readonly clamping: 'not-applied';
    readonly effectivePolicy: {
      readonly profile: typeof AEONIC_TEMPORAL_KNOWN_OFFSET_MATERIALIZATION_PROFILE;
      readonly dateGranularity: 'year' | 'month' | 'day';
      readonly clockForm: 'hour' | 'minute' | 'second';
    };
  };
}
export type AeonicKnownOffsetMaterializationResult = AeonicKnownOffsetMaterializedResult | AeonicKnownOffsetDiagnostic;
/** Exact extent matching in the current frame. Native ingress requires Node proxy inspection. */
export function evaluateAeonicKnownOffsetMaterialization(request: AeonicKnownOffsetMaterializationRequest, options?: AeonicKnownOffsetMaterializationOptions): AeonicKnownOffsetMaterializationResult;
/** Portable logical JSON ingress, including browser workers. Diagnostics carry no value or literal. */
export function evaluateAeonicKnownOffsetMaterializationText(requestText: string, options?: AeonicKnownOffsetMaterializationOptions): AeonicKnownOffsetMaterializationResult;
