export const WTC_BINDING: 'aeonic.operations.temporal.wtc.v1';
export const WTC_PROFILE: 'aeon.wtc.zone-resolution.v1';
export type WtcCapability = 'resolution' | 'materialization' | 'export';
type Dimension =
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
  | 'rawOutputBytes';
export const WTC_LIMITS: Readonly<Record<Dimension, number>>;
type Limits = Partial<typeof WTC_LIMITS>;
type Data = Readonly<Record<string, unknown>>;
type Coverage = { readonly from: string; readonly untilExclusive: string };
type Pin = {
  readonly provider: string;
  readonly release: string;
  readonly sha256: string;
  readonly coverage: Coverage;
};
declare const token: unique symbol;
type Token<K extends string> = { readonly [token]: K };
export type WtcAuthority = Token<'authority'> & { readonly pin: Pin; readonly kind: string };
export interface WtcTrustStore extends Token<'store'> {
  grant(producer: Token<'producer'>): void;
  revoke(producer: Token<'producer'>): void;
  recognizes(producer: Token<'producer'>): boolean;
}
export function createWtcTrustStore(): WtcTrustStore;
export function createWtcTransitionAuthority(options: {
  artifact: string | Uint8Array;
  expectedDigest: string;
  maxArtifactBytes?: number;
  maxTransitions?: number;
  maxZones?: number;
  maxOffsetCharacters?: number;
}): WtcAuthority;
type Execution = 'sync' | 'async';
export function registerWtcAuthority(options: {
  pin: Pin;
  zones: readonly string[];
  aliases?: Readonly<Record<string, string>>;
  verify: (pin: Pin) => boolean;
  query: (request: Data) => Data | Promise<Data>;
  identity: string;
  execution?: Execution;
}): WtcAuthority;
type Verdict = { accepted: boolean; evidence: string };
type Verifier = (request: Data) => Verdict | Promise<Verdict>;
export interface WtcOptions {
  authority?: WtcAuthority | null;
  coverage?: Coverage;
  capabilities?: readonly [WtcCapability, ...WtcCapability[]];
  resourceLimits?: Limits;
  capacity?: Limits;
  policies?: Data;
  clockInterpretation?: string;
  trustStore?: WtcTrustStore;
  verifyAssessment?: Verifier;
  verifyReceipt?: Verifier;
  verificationExecution?: Execution;
  cache?: boolean;
  assessmentSourceAvailable?: boolean;
}
interface Handles {
  readonly assessmentHandle: Token<'assessment'> | null;
  readonly materializationHandle: Token<'materialization'> | null;
  readonly receipt: Token<'receipt'> | null;
}
export interface WtcCallOptions extends Partial<Handles> {
  resourceLimits?: Limits;
  allowReassess?: boolean;
  evidence?: string;
  receiptEvidence?: string;
  cancelled?: (phase: string) => boolean;
  deadline?: number;
  now?: (phase: string) => number;
}
export interface WtcResult extends Handles {
  readonly state: Readonly<Record<'assessment' | 'materialization' | 'receipt', string>>;
  readonly trace: readonly string[];
  readonly result: {
    readonly work: Readonly<
      Record<'authority' | 'verification' | 'providerCallbacks' | 'verifierCallbacks', string>
    >;
  } & (
    | {
        readonly outcome: 'failure';
        readonly reason: string;
        readonly stage: string;
        readonly location: string;
      }
    | { readonly outcome: 'assessment'; readonly assessment: Data }
    | {
        readonly outcome: 'value';
        readonly assessment: Data;
        readonly target: Data;
        readonly outputPolicy: Data;
        readonly transformations: readonly string[];
        readonly losses: readonly string[];
      }
  );
}
export interface WtcContext extends Token<'context'> {
  readonly authority: Pin | null;
  readonly producer: Token<'producer'>;
  readonly capabilities: readonly WtcCapability[];
  readonly limits: typeof WTC_LIMITS;
  readonly capacity: typeof WTC_LIMITS;
  readonly evaluate: (request: unknown, options?: WtcCallOptions) => WtcResult;
  readonly evaluateText: (text: string | Uint8Array, options?: WtcCallOptions) => WtcResult;
  readonly evaluateAsync: (request: unknown, options?: WtcCallOptions) => Promise<WtcResult>;
}
export function createWtcContext(options?: WtcOptions): WtcContext;
export function evaluateWtcStructuredJson(
  request: unknown,
  context: WtcContext,
  options?: WtcCallOptions,
): WtcResult;
export function evaluateWtcText(
  text: string | Uint8Array,
  context: WtcContext,
  options?: WtcCallOptions,
): WtcResult;
export function evaluateWtcAsync(
  request: unknown,
  context: WtcContext,
  options?: WtcCallOptions,
): Promise<WtcResult>;
export function evaluateWtcTextAsync(
  text: string | Uint8Array,
  context: WtcContext,
  options?: WtcCallOptions,
): Promise<WtcResult>;
