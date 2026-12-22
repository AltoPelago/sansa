export const BINDING: 'aeonic.operations.string.v1';
export const PROFILE: 'aeon.string.scalar.v1';
export const CAPABILITY: 'StringOperations';
type Limit = 'rawInputBytes' | 'logicalRequestBytes' | 'depth' | 'nodes' | 'textBytes'
  | 'numericBytes' | 'inputScalars' | 'outputScalars' | 'concatOperands' | 'stringWork' | 'resultBytes';
export const LIMITS: Readonly<Record<Limit, number>>;
export interface StringCallOptions {
  readonly resourceLimits?: Partial<typeof LIMITS>;
}
export interface StringOptions extends StringCallOptions {
  readonly profile?: typeof PROFILE;
  readonly capabilities?: readonly [] | readonly [typeof CAPABILITY];
}
export type StringValue = { readonly category: 'string'; readonly value: string };
type NumberValue = { readonly category: 'finiteNumber'; readonly value: string };
type History = 'none-declared' | 'approximation-declared';
export type StringIndex = NumberValue
  | { readonly number: NumberValue; readonly history?: History }
  | { readonly number: { readonly category: 'exactNumber'; readonly coefficient: string; readonly exponent: string }; readonly history: History };
interface Operands {
  length: readonly [StringValue];
  charAt: readonly [StringValue, StringIndex];
  slice: readonly [StringValue, StringIndex] | readonly [StringValue, StringIndex, StringIndex];
  concat: readonly [StringValue, StringValue, ...StringValue[]];
  contains: readonly [StringValue, StringValue];
  trim: readonly [StringValue];
}
export type StringOperation = keyof Operands;
type Policy<K> = { readonly profile?: typeof PROFILE; readonly mode?: K extends 'trim' ? 'both' | 'start' | 'end' : never };
export type StringRequest = {
  [K in StringOperation]: {
    readonly binding: typeof BINDING;
    readonly operation: K;
    readonly input: { readonly operands: Operands[K] };
    readonly policy?: Policy<K>;
  }
}[StringOperation];
type Output<K> = K extends 'length' ? NumberValue :
  K extends 'contains' ? { readonly category: 'boolean'; readonly value: boolean } : StringValue;
export type StringResult<Op extends StringOperation = StringOperation> =
  | { [K in Op]: { readonly outcome: 'value'; readonly operation: K; readonly value: Output<K>; readonly work: string } }[Op]
  | {
      readonly outcome: 'diagnostic';
      readonly reason: 'invalid_request' | 'resource_limit' | 'unsupported_binding' | 'unsupported_operation'
        | 'unsupported_capability' | 'invalid_policy' | 'unsupported_profile' | 'invalid_operand'
        | 'incompatible_operand' | 'invalid_index' | 'index_out_of_range';
      readonly stage: 'admission' | 'shape' | 'policy' | 'operand' | 'work' | 'bounds' | 'output';
      readonly work: string;
    };
export interface StringContext {
  readonly evaluate: (request: StringRequest, options?: StringCallOptions) => StringResult;
  readonly evaluateText: (text: string | Uint8Array, options?: StringCallOptions) => StringResult;
}
export function createStringContext(options?: StringOptions): StringContext;
export function evaluateString(request: StringRequest, options?: StringOptions): StringResult;
export function evaluateStringText(text: string | Uint8Array, options?: StringOptions): StringResult;
type StringArguments = {
  [P in StringOperation]: [operation: P, operands: Operands[P], policy?: Policy<P>, options?: StringOptions]
}[StringOperation];
export function stringOperation<T extends StringArguments>(...args: T): StringResult<T[0]>;
