export const BINDING: 'aeonic.operations.temporal.wtc-civil-day.v1';
export const PROFILE: 'aeon.wtc.civil-day.v1';
export const CAPABILITY: 'Aeonic.Operations.Temporal.WTC.CivilDayShift';
type Limit =
  | 'rawInputBytes'
  | 'logicalRequestBytes'
  | 'depth'
  | 'nodes'
  | 'textBytes'
  | 'countDigits'
  | 'calendarWork'
  | 'resultBytes'
  | 'rawOutputBytes';
export const LIMITS: Readonly<Record<Limit, number>>;
export type CivilDayLimits = Partial<typeof LIMITS>;
export interface CivilDayClaim {
  readonly datatype: 'wtc';
  readonly text: string;
}
export interface CivilDayRequest {
  readonly binding: typeof BINDING;
  readonly operation: 'shiftCivilDay';
  readonly input: { readonly claim: CivilDayClaim };
  readonly policy: { readonly profile?: typeof PROFILE; readonly count: string };
}
export type CivilDayResult =
  | {
      readonly outcome: 'derived';
      readonly operation: 'shiftCivilDay';
      readonly count: string;
      readonly claim: CivilDayClaim;
      readonly derivedClaim: CivilDayClaim;
      readonly offsetDisposition: 'absent' | 'preserved' | 'unknownPreserved' | 'knownOffsetOmitted';
      readonly work: { readonly calendar: '1' };
    }
  | {
      readonly outcome: 'diagnostic';
      readonly claim?: CivilDayClaim;
      readonly reason:
        | 'invalid_request'
        | 'resource_limit'
        | 'unsupported_binding'
        | 'unsupported_operation'
        | 'unsupported_capability'
        | 'invalid_policy'
        | 'unsupported_profile'
        | 'invalid_operand'
        | 'malformed_wtc'
        | 'unsupported_second'
        | 'unsupported_fraction_precision'
        | 'incomplete_civil_fields'
        | 'unsupported_temporal_anchor'
        | 'unsupported_temporal_context'
        | 'target_year_out_of_range';
      readonly stage: 'admission' | 'shape' | 'policy' | 'input' | 'calendar' | 'output';
      readonly location: 'root' | 'policy' | 'claim' | 'work' | 'target' | 'result';
      readonly work: { readonly calendar: '0' | '1' };
    };
export interface CivilDayOptions {
  readonly profile?: typeof PROFILE;
  readonly capabilities?: readonly [] | readonly [typeof CAPABILITY];
  readonly resourceLimits?: CivilDayLimits;
}
export function shiftCivilDay(request: CivilDayRequest, overrides?: CivilDayLimits): CivilDayResult;
export function shiftCivilDayText(text: string | Uint8Array, overrides?: CivilDayLimits): CivilDayResult;
export interface CivilDayContext {
  readonly shiftCivilDay: typeof shiftCivilDay;
  readonly shiftCivilDayText: typeof shiftCivilDayText;
}
export function createCivilDayContext(options?: CivilDayOptions): CivilDayContext;
