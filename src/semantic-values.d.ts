import type {
  SansaResolveOptions, SansaResolveDiagnostic, SansaQueryEvaluateOptions,
  SansaQueryEvaluateDiagnostic, SansaQueryScalarValue, SansaQueryObjectValue,
} from './index.js'
import type { NamespaceView, ViewBinding, ViewScope, BindingLocation } from './namespaces.js'
import type { SansaQueryValueMetadata } from './query-metadata.js'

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
  readonly source?: Origin
}

export interface Occurrence<T, O extends Origin = Origin> {
  readonly value: T
  readonly origins: readonly O[]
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
  readonly operations: readonly ('resolve' | 'query' | 'selectedBindings' | 'distinctBindings' | 'count' | 'relationships' | 'oneHop' | 'expand' | 'sequence' | 'relationshipQuery'
    | 'pathQuery' | 'extractPaths' | 'distinctPaths' | 'endpoints' | 'subgraph')[]
  readonly reasons: readonly string[]
  readonly valueProfile?: string
}

export interface Collection<K extends string, T, O extends Origin = Origin> {
  readonly type: K
  readonly envelope: EvaluationEnvelope
  readonly occurrences: readonly Occurrence<T, O>[]
}

export type BindingSet<B extends ViewBinding, O extends Origin = Origin> = Collection<'bindingSet', BindingValue<B>, O>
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

export declare function sameBinding(
  left: Pick<BindingValue<ViewBinding>, 'identity'>,
  right: Pick<BindingValue<ViewBinding>, 'identity'>
): boolean

export declare function selectedBindings<B extends ViewBinding>(
  input: ResultSet<B>, indices: readonly number[], limits?: { maxInputs: number, maxResults: number }
): BindingSet<B>

export declare function distinctBindings<B extends ViewBinding, O extends Origin = Origin>(
  input: BindingSet<B, O>, limits?: { maxInputs: number, maxResults: number }
): BindingSet<B, O>

export declare function countValues<B extends ViewBinding>(
  input: BindingSet<B> | ResultSet<B> | import('./graph.js').RelationshipSet<B> | import('./graph.js').PathSet<B>
    | import('./graph.js').RelationshipResultSet<B> | import('./graph.js').PathResultSet<B>
    | import('./graph.js').PathProjectionSet<B> | import('./graph.js').DistinctPathSet<B>,
  limits?: { maxInputs: number }
): { readonly type: 'count', readonly value: number, readonly envelope: EvaluationEnvelope }

export type CaptureAction = 'capture' | 'read' | 'export' | 'replay'
export type CaptureMode = 'bindings' | 'values'
export type CapturedPrimitive = string | number | boolean | bigint | null
export type CapturedData = CapturedPrimitive | readonly CapturedData[] | { readonly [key: string]: CapturedData }

export interface CapturedLocation {
  readonly identity: BindingValue<ViewBinding>['identity']
  readonly canonicalAddress: string
  readonly semanticType: string | undefined
}

export interface CapturedRecord {
  readonly origins: readonly Origin[]
  readonly candidate?: CapturedLocation
  readonly selected:
    | { readonly type: 'scalar' | 'object', readonly value: CapturedData }
    | { readonly type: 'bindingSet', readonly items: readonly {
        readonly location?: CapturedLocation
        readonly metadata: SansaQueryValueMetadata
        readonly origins: readonly Origin[]
        readonly semanticType: string | undefined
        readonly value: CapturedPrimitive
      }[] }
}

export interface CapturedResults {
  readonly mode: CaptureMode
  readonly envelope: EvaluationEnvelope
  readonly records: readonly CapturedRecord[]
}

export interface ManagedResults {
  read(): CapturedResults
  replay(source: string): CapturedResults
  exportValues(): Coverage & { readonly values: readonly CapturedData[] }
  dispose(): void
}

export declare function materializeResults<B extends ViewBinding>(
  input: ResultSet<B>,
  options: {
    mode: CaptureMode
    maxUnits: number
    authorize: (action: CaptureAction, envelope: EvaluationEnvelope) => boolean
  }
): ManagedResults

// Detached value-only copy of a Query result from openLocalView.
export declare function detachLocalValues<B extends ViewBinding>(
  input: ResultSet<B>, options?: { maxUnits?: number }
): CapturedResults & { readonly mode: 'values' }
