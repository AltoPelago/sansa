import type { AeonicCivilDateTimeHistory, AeonicCivilDateTimeOrigin } from './aeonic-temporal-civil-datetime.js';
import type { AeonicKnownOffsetResourceLimits, AeonicKnownOffsetOperand, AeonicDerivedKnownOffsetBundle, AeonicKnownOffsetDiagnostic } from './aeonic-temporal-known-offset.js';
import type { AeonicArithmeticHistory, AeonicFiniteNumber, AeonicExactNumber } from './aeonic-arithmetic.js';
export const AEONIC_TEMPORAL_KNOWN_OFFSET_ARITHMETIC_PROFILE: 'aeonic.operations.temporal.known-offset-arithmetic.v1';
export interface AeonicKnownOffsetArithmeticResourceLimits extends AeonicKnownOffsetResourceLimits {
  readonly maxNumericCharacters: number;
  readonly maxCoefficientDigits: number;
  readonly maxExponentMagnitude: number;
  readonly maxWorkspaceDigits: number;
}
export const AEONIC_TEMPORAL_KNOWN_OFFSET_ARITHMETIC_DEFAULT_RESOURCE_LIMITS: Readonly<AeonicKnownOffsetArithmeticResourceLimits>;
export interface AeonicKnownOffsetArithmeticOptions {
  readonly resourceLimits?: Partial<AeonicKnownOffsetArithmeticResourceLimits>;
  /** Exactly the complete Arithmetic capability, without holes or duplicates. */
  readonly capabilities?: readonly ['arithmetic'];
}
export type AeonicKnownOffsetShiftAmount =
  | { readonly number: AeonicFiniteNumber; readonly history?: AeonicArithmeticHistory }
  | { readonly number: AeonicExactNumber; readonly history: AeonicArithmeticHistory };
export interface AeonicKnownOffsetArithmeticProfile { readonly profile?: string }
export interface AeonicKnownOffsetShiftRequest {
  readonly operation: 'shiftClock';
  readonly input: { readonly value: AeonicKnownOffsetOperand; readonly amount: AeonicKnownOffsetShiftAmount;
    readonly context?: AeonicKnownOffsetArithmeticProfile; readonly policy?: AeonicKnownOffsetArithmeticProfile };
}
export interface AeonicKnownOffsetDifferenceRequest {
  readonly operation: 'difference';
  readonly input: { readonly left: AeonicKnownOffsetOperand; readonly right: AeonicKnownOffsetOperand;
    readonly context?: AeonicKnownOffsetArithmeticProfile; readonly policy?: AeonicKnownOffsetArithmeticProfile };
}
export type AeonicKnownOffsetArithmeticRequest = AeonicKnownOffsetShiftRequest | AeonicKnownOffsetDifferenceRequest;
export interface AeonicKnownOffsetArithmeticDiagnostic extends Omit<AeonicKnownOffsetDiagnostic, 'reason'> {
  readonly reason: AeonicKnownOffsetDiagnostic['reason'] | 'incompatible_operand';
}
interface KnownOffsetArithmeticMetadata {
  readonly evaluation: 'exact-for-policy';
  readonly clamping: 'not-applied';
  readonly effectivePolicy: { readonly profile: typeof AEONIC_TEMPORAL_KNOWN_OFFSET_ARITHMETIC_PROFILE };
}
export interface AeonicKnownOffsetShiftResult {
  readonly outcome: 'value'; readonly value: AeonicDerivedKnownOffsetBundle;
  readonly metadata: KnownOffsetArithmeticMetadata;
}
export interface AeonicKnownOffsetDifferenceResult {
  readonly outcome: 'value';
  readonly value: { readonly number: AeonicExactNumber; readonly history: AeonicArithmeticHistory };
  readonly metadata: KnownOffsetArithmeticMetadata & {
    readonly operandHistory: { readonly left: AeonicCivilDateTimeHistory; readonly right: AeonicCivilDateTimeHistory };
    readonly operandOrigin: { readonly left: AeonicCivilDateTimeOrigin; readonly right: AeonicCivilDateTimeOrigin };
    readonly operandOffset: { readonly left: string; readonly right: string };
    readonly operandOriginalOffset: { readonly left: string; readonly right: string };
  };
}
export type AeonicKnownOffsetArithmeticResult = AeonicKnownOffsetShiftResult | AeonicKnownOffsetDifferenceResult | AeonicKnownOffsetArithmeticDiagnostic;
/** Standalone coordinate arithmetic; native graph admission requires Node proxy inspection. */
export function evaluateAeonicKnownOffsetArithmetic(request: AeonicKnownOffsetShiftRequest, options?: AeonicKnownOffsetArithmeticOptions): AeonicKnownOffsetShiftResult | AeonicKnownOffsetArithmeticDiagnostic;
export function evaluateAeonicKnownOffsetArithmetic(request: AeonicKnownOffsetDifferenceRequest, options?: AeonicKnownOffsetArithmeticOptions): AeonicKnownOffsetDifferenceResult | AeonicKnownOffsetArithmeticDiagnostic;
export function evaluateAeonicKnownOffsetArithmetic(request: AeonicKnownOffsetArithmeticRequest, options?: AeonicKnownOffsetArithmeticOptions): AeonicKnownOffsetArithmeticResult;
/** Portable logical JSON ingress, including browser workers; diagnostics never carry values. */
export function evaluateAeonicKnownOffsetArithmeticText(requestText: string, options?: AeonicKnownOffsetArithmeticOptions): AeonicKnownOffsetArithmeticResult;
