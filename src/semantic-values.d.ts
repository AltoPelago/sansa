import type {
  SansaResolveOptions, SansaResolveDiagnostic, SansaQueryEvaluateOptions,
  SansaQueryEvaluateDiagnostic, SansaQueryScalarValue, SansaQueryObjectValue,
} from './index.js'
import type { NamespaceView, ViewBinding, ViewScope, BindingLocation } from './namespaces.js'

export interface BindingValue<B extends ViewBinding> {
  readonly binding: B
  readonly canonicalAddress: string
  readonly identity: {
    readonly namespaceId: string
    readonly snapshotId: string
    readonly bindingId: string
  }
}

export interface Origin {
  readonly evaluation: symbol
  readonly ordinal: number
  readonly child?: number
}

export interface Occurrence<T> {
  readonly value: T
  readonly origins: readonly Origin[]
}

export interface Coverage {
  readonly complete: boolean
  readonly reasons?: readonly string[]
}

export interface EvaluationEnvelope extends Coverage {
  readonly status: 'completed'
  readonly scope: ViewScope
  readonly root: BindingLocation
  readonly context?: BindingLocation
  readonly source: string
  readonly evaluation: symbol
  readonly operations: readonly ('resolve' | 'query' | 'distinctBindings' | 'count')[]
  readonly reasons: readonly string[]
  readonly valueProfile?: string
}

export interface Collection<K extends string, T> {
  readonly type: K
  readonly envelope: EvaluationEnvelope
  readonly occurrences: readonly Occurrence<T>[]
}

export type BindingSet<B extends ViewBinding> = Collection<'bindingSet', BindingValue<B>>
export type ResultSet<B extends ViewBinding> = Collection<'resultSet', ResultRecord<B>>

export interface ResultRecord<B extends ViewBinding> {
  readonly candidate: BindingValue<B>
  readonly selected: BindingSet<B> | SansaQueryScalarValue | SansaQueryObjectValue
  readonly valueAddress?: string
}

export type Evaluation<T, D> =
  | { readonly ok: true, readonly value: T, readonly diagnostics: readonly D[] }
  | { readonly ok: false, readonly errors: readonly D[] }

export declare function resolveValues<B extends ViewBinding>(
  view: NamespaceView<B>, source: string, options?: SansaResolveOptions<B>, coverage?: Coverage
): Evaluation<BindingSet<B>, SansaResolveDiagnostic>

export declare function queryValues<B extends ViewBinding>(
  view: NamespaceView<B>, source: string, options?: SansaQueryEvaluateOptions<B>, coverage?: Coverage
): Evaluation<ResultSet<B>, SansaQueryEvaluateDiagnostic>

export declare function sameBinding(left: BindingValue<ViewBinding>, right: BindingValue<ViewBinding>): boolean

export declare function distinctBindings<B extends ViewBinding>(
  input: BindingSet<B>, limits: { maxInputs: number, maxResults: number }
): BindingSet<B>

export declare function countValues<B extends ViewBinding>(
  input: BindingSet<B> | ResultSet<B>, limits: { maxInputs: number }
): { readonly type: 'count', readonly value: number, readonly envelope: EvaluationEnvelope }
