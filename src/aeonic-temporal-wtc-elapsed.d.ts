import type { WtcAuthority, WtcResult, WtcTrustStore } from './aeonic-temporal-wtc.js';

export const PROFILE: 'aeon.wtc.elapsed.v1';
export const BINDING: 'aeonic.operations.temporal.wtc-elapsed.v1';
export const CAPABILITY: 'Aeonic.Operations.Temporal.WTC.ElapsedArithmetic';
export const LIMITS: Readonly<Record<OperationLimit, number>>;
type OperationLimit =
  | 'rawInputBytes'
  | 'logicalRequestBytes'
  | 'depth'
  | 'nodes'
  | 'textBytes'
  | 'assessmentBytes'
  | 'candidatesPerQuery'
  | 'candidatesTotal'
  | 'authorityResponseBytes'
  | 'authorityResponseBytesTotal'
  | 'authorityWork'
  | 'verificationWork'
  | 'verificationInputBytes'
  | 'verificationInputBytesTotal'
  | 'verificationResponseBytes'
  | 'verificationResponseBytesTotal'
  | 'resultBytes'
  | 'rawOutputBytes'
  | 'mappingWork'
  | 'numericCharacters'
  | 'coefficientDigits'
  | 'exponentDigits'
  | 'exponentMagnitude'
  | 'fractionDigits'
  | 'workspaceDigits';
type ConfigurationLimit =
  | 'rawBytes'
  | 'canonicalBytes'
  | 'depth'
  | 'nodes'
  | 'textBytes'
  | 'adjustments'
  | 'verificationWork'
  | 'verificationInputBytes'
  | 'verificationResponseBytes';
type Data = Readonly<Record<string, unknown>>;
type Slot = 'source' | 'left' | 'right';
type Pin = Readonly<{ authority: string; release: string; sha256: string }>;
type History = 'none-declared' | 'approximation-declared';
type ExactNumber = Readonly<{ category: 'exactNumber'; coefficient: string; exponent: string }>;
export type ElapsedDifference = Readonly<{ number: ExactNumber; history: History }>;
export type ElapsedDuration =
  | ElapsedDifference
  | Readonly<{ number: { readonly category: 'finiteNumber'; readonly value: string }; history?: History }>;
export interface ElapsedResolution {
  conflictAuthority?: 'reject' | 'temporal' | 'reference' | 'preserve';
  disambiguation?: 'preserve' | 'earlier' | 'later' | 'reject';
  gap?:
    | { action: 'reject' | 'preserveClaim' }
    | {
        action: 'previousValid' | 'nextValid';
        fractionScale: '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9';
      };
}
export type ElapsedOptions = {
  mapping: string | Uint8Array;
  authority?: WtcAuthority;
  trustStore?: WtcTrustStore;
  profile?: typeof PROFILE;
  policies?: ElapsedResolution;
  configurationLimits?: Partial<Record<ConfigurationLimit, number>>;
  capacity?: Partial<typeof LIMITS>;
  resourceLimits?: Partial<typeof LIMITS>;
  cache?: boolean;
  available?: boolean;
  verify?: (request: Readonly<{ record: unknown; evidence: string; kind?: 'assessment' }>) => {
    verified: boolean;
  };
} & (
  | { pin: Pin; verifyMapping?: never }
  | { pin?: never; verifyMapping: (canonicalEnvelope: string) => { verified: boolean } }
);
declare const token: unique symbol;
export type ElapsedHandle = { readonly [token]: 'elapsedInstant' };
export interface ElapsedCallOptions {
  handles?: Partial<
    Record<Slot, ElapsedHandle | WtcResult['assessmentHandle'] | WtcResult['materializationHandle']>
  >;
  resolvers?: Partial<Record<Slot, WtcAuthority>>;
  resourceLimits?: Partial<typeof LIMITS>;
  reassess?: boolean;
  evidence?: string;
  cancelled?: (phase: string) => boolean;
  now?: (phase: string) => number;
  deadline?: number;
}
export interface ElapsedPosition {
  readonly tai: ExactNumber;
  readonly utc: string;
  readonly local: string;
  readonly fraction: string;
  readonly leap: 'ordinary' | 'inserted';
  readonly offsetSeconds: string;
  readonly zone: string;
  readonly timezoneAuthority: Data;
  readonly mappingAuthority: Pin & Data;
}
export interface ElapsedInstant {
  readonly record: 'elapsedInstant.v1';
  readonly assessment: Data;
  readonly resolution: Readonly<Required<ElapsedResolution>>;
  readonly original: ElapsedPosition;
  readonly previousTimezone: ElapsedPosition | null;
  readonly previousMapping: ElapsedPosition | null;
  readonly current: ElapsedPosition;
  readonly timezoneReassessment: boolean;
  readonly utcMappingReassessment: boolean;
  readonly gapAdjusted: boolean;
  readonly history: History;
  readonly lastShift: ElapsedDuration | null;
}
export type ElapsedOperand = Readonly<{ datatype: 'wtc'; text: string }> | ElapsedInstant | Data;
type Work = Readonly<
  Record<'authority' | 'verification' | 'mapping' | 'providerCallbacks' | 'verifierCallbacks', string>
>;
type Evaluation = Readonly<{ profile: typeof PROFILE; unit: 'SI-second'; evaluation: 'exact-for-operands' }>;
type Diagnostic = Readonly<{
  outcome: 'diagnostic';
  reason: string;
  stage: string;
  location: string;
  work: Work;
}>;
type Shift = Readonly<{
  outcome: 'value';
  operation: 'shiftElapsed';
  value: ElapsedInstant;
  metadata: Evaluation;
  work: Work;
}>;
type Difference = Readonly<{
  outcome: 'value';
  operation: 'differenceElapsed';
  value: ElapsedDifference;
  metadata: Evaluation & { readonly left: ElapsedInstant; readonly right: ElapsedInstant };
  work: Work;
}>;
export type ElapsedResult<T extends Shift | Difference = Shift | Difference> =
  | { readonly result: Diagnostic; readonly handle: null }
  | (T extends Shift | Difference
      ? { readonly result: T; readonly handle: T extends Shift ? ElapsedHandle : null }
      : never);
type Policy<K extends Slot> = { profile?: typeof PROFILE } & Partial<Record<K, ElapsedResolution>>;
export interface ElapsedContext {
  readonly execution: 'sync';
  readonly controls: readonly ['cancelled', 'deadline'];
  evaluate(request: unknown, options?: ElapsedCallOptions): ElapsedResult;
  evaluateText(request: string | Uint8Array, options?: ElapsedCallOptions): ElapsedResult;
  shiftElapsed(
    source: ElapsedOperand,
    duration: ElapsedDuration,
    policy?: Policy<'source'>,
    options?: ElapsedCallOptions,
  ): ElapsedResult<Shift>;
  differenceElapsed(
    left: ElapsedOperand,
    right: ElapsedOperand,
    policy?: Policy<'left' | 'right'>,
    options?: ElapsedCallOptions,
  ): ElapsedResult<Difference>;
}
export function createElapsedContext(options: ElapsedOptions): ElapsedContext;

export const MATERIALIZATION_PROFILE: 'aeon.wtc.elapsed-materialization.v1';
export const MATERIALIZATION_BINDING: 'aeonic.operations.temporal.wtc-elapsed-materialization.v1';
export const MATERIALIZATION_CAPABILITY: 'Aeonic.Operations.Temporal.WTC.ElapsedMaterialization';
type MaterializationLimit =
  | Exclude<
      OperationLimit,
      | 'authorityResponseBytes'
      | 'authorityResponseBytesTotal'
      | 'candidatesPerQuery'
      | 'candidatesTotal'
      | 'authorityWork'
      | 'mappingWork'
      | 'workspaceDigits'
    >
  | 'literalCharacters';
export const MATERIALIZATION_LIMITS: Readonly<Record<MaterializationLimit, number>>;
export interface ElapsedMaterializationPolicy {
  profile?: typeof MATERIALIZATION_PROFILE;
  form: 'local-wtc' | 'utc-wtc';
  fractionScale: 'minimal' | '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9';
}
export interface ElapsedMaterializationOptions {
  allow: readonly Pick<ElapsedPosition, 'mappingAuthority' | 'timezoneAuthority'>[];
  profile?: typeof MATERIALIZATION_PROFILE;
  verify?: (input: Readonly<{ record: ElapsedInstant; evidence: string }>) => { verified: boolean };
  trustStore?: WtcTrustStore;
  available?: boolean;
  capacity?: Partial<typeof MATERIALIZATION_LIMITS>;
  resourceLimits?: Partial<typeof MATERIALIZATION_LIMITS>;
}
export interface ElapsedMaterializationCallOptions
  extends Pick<ElapsedCallOptions, 'cancelled' | 'now' | 'deadline' | 'evidence'> {
  handles?: { instant: ElapsedHandle };
  resourceLimits?: Partial<typeof MATERIALIZATION_LIMITS>;
}
export type ElapsedMaterializationResult =
  | { readonly result: Diagnostic; readonly handle: null }
  | {
      readonly handle: ElapsedHandle;
      readonly result: Readonly<{
        outcome: 'value';
        operation: 'materializeElapsed';
        value: Readonly<{ literal: Readonly<{ datatype: 'wtc'; text: string }>; instant: ElapsedInstant }>;
        metadata: Readonly<Required<ElapsedMaterializationPolicy> & { evaluation: 'exact-for-operands' }>;
        work: Work;
      }>;
    };
export interface ElapsedMaterializationContext {
  readonly execution: 'sync';
  readonly controls: readonly ['cancelled', 'deadline'];
  evaluate(request: unknown, options?: ElapsedMaterializationCallOptions): ElapsedMaterializationResult;
  evaluateText(
    request: string | Uint8Array,
    options?: ElapsedMaterializationCallOptions,
  ): ElapsedMaterializationResult;
  materializeElapsed(
    instant: ElapsedInstant,
    policy: ElapsedMaterializationPolicy,
    options?: ElapsedMaterializationCallOptions,
  ): ElapsedMaterializationResult;
}
export function createElapsedMaterializationContext(
  options: ElapsedMaterializationOptions,
): ElapsedMaterializationContext;
