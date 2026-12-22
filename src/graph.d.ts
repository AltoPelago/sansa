import type { NamespaceView, ViewBinding } from './namespaces.js'
import type { BindingValue, BindingSet, Collection, EvaluationEnvelope, Origin } from './semantic-values.js'

export interface StringPredicate {
  readonly type: 'string'
  readonly value: string
}

export type GraphPredicate = StringPredicate
  | { readonly type: 'symbol', readonly value: string }
  | { readonly type: 'toggle', readonly value: 'yes' | 'no' | 'on' | 'off' }

export type PredicateType = GraphPredicate['type']

export interface LocalAssertion {
  readonly source: string
  readonly target: string
  readonly evidence: string
  readonly predicate: GraphPredicate
}

export interface LocalDeclaration {
  readonly id: string
  readonly version: string
  readonly schemaVersions?: readonly string[]
  readonly mapping?: Declaration['mapping']
  readonly predicateTypes?: readonly PredicateType[]
  readonly assertions: readonly LocalAssertion[]
}

export interface LocalGraphOptions {
  readonly lookupPlan?: 'scan' | 'index' | 'scan-and-index'
  readonly schemaVersion?: string
  readonly maxDeclarations?: number
  readonly maxSchemaVersions?: number
  readonly maxRelationships?: number
  readonly maxIdentityInspections?: number
}

export interface Declaration {
  readonly schemaVersions?: readonly string[]
  readonly id: string
  readonly version: string
  readonly semantics: 'directed-string-v1' | 'directed-typed-v1'
  readonly valueProfile: 'aeon.value.default.v1'
  readonly predicateTypes: readonly PredicateType[]
  readonly mapping: 'local-address-v1' | 'local-identity-v1'
}

export interface Relationship<B extends ViewBinding> {
  readonly type: 'relationship'
  readonly declaration: Declaration
  readonly selectors: Pick<LocalAssertion, 'source' | 'target' | 'evidence'>
  readonly source: BindingValue<B>
  readonly target: BindingValue<B>
  readonly evidence: BindingValue<B>
  readonly predicate: GraphPredicate
  readonly occurrenceKey: readonly []
}

export interface Step<B extends ViewBinding> {
  readonly type: 'step'
  readonly start: BindingValue<B>
  readonly end: BindingValue<B>
  readonly relationship: Relationship<B>
  readonly orientation: 'forward'
  readonly interpretation: 'asserted'
  readonly predicate: GraphPredicate
}

export interface Path<B extends ViewBinding> {
  readonly type: 'path'
  readonly start: BindingValue<B>
  readonly end: BindingValue<B>
  readonly depth: number
  readonly steps: readonly [Step<B>, ...Step<B>[]]
}

export interface OneHopPath<B extends ViewBinding> extends Path<B> {
  readonly depth: 1
  readonly steps: readonly [Step<B>]
}

export interface HopLimits {
  readonly maxStarts?: number
  readonly maxExamined?: number
  readonly maxIndexLookups?: number
  readonly maxResults?: number
}

export interface ExpansionLimits extends HopLimits {
  readonly maxDepth?: number
  readonly maxFrontier?: number
  readonly maxVisitedNodes?: number
  readonly maxRetainedSteps?: number
}

export interface CompletionPolicy {
  readonly completion?: 'strict' | 'bounded'
}

export interface StartPolicy extends CompletionPolicy {
  readonly allowIncompleteStarts?: boolean
}

export interface ExpansionRequest extends ExpansionLimits, StartPolicy {
  readonly depth: number
  readonly cyclePolicy?: 'omit' | 'error'
}

export interface SequenceRequest extends ExpansionLimits, StartPolicy {
  readonly declarationIndices: readonly number[]
  readonly cyclePolicy?: 'omit' | 'error'
}

export declare class GraphCycleError extends Error {
  readonly code: 'cycle'
}

interface GraphEnvelope<B extends ViewBinding> extends EvaluationEnvelope {
  readonly completion: 'strict' | 'bounded'
  readonly declaration?: Declaration
  readonly declarations: readonly Declaration[]
  readonly schemaVersion?: string
  readonly predicateTypes: readonly PredicateType[]
  readonly valueProfile: 'aeon.value.default.v1'
  readonly population: readonly BindingValue<B>['identity'][]
  readonly limits: Required<Omit<LocalGraphOptions, 'schemaVersion' | 'lookupPlan'>> & { readonly maxResults: number }
}

export interface RelationshipSet<B extends ViewBinding> extends Collection<'relationshipSet', Relationship<B>> {
  readonly envelope: GraphEnvelope<B> & { readonly predicateType?: PredicateType,
    readonly limits: { readonly maxExamined: number, readonly maxIndexLookups: number }
  }
}

export interface PathSet<B extends ViewBinding, P extends Path<B> = Path<B>> extends Collection<'pathSet', P> {
  readonly envelope: GraphEnvelope<B> & {
    readonly direction: 'outgoing'
    readonly starts: BindingSet<B>
    readonly allowIncompleteStarts: boolean
    readonly limits: Required<HopLimits>
  }
  readonly occurrences: readonly {
    readonly value: P
    readonly origins: readonly [Origin & { readonly contributors: readonly Origin[] }]
  }[]
}

export interface ExpandedPathSet<B extends ViewBinding> extends PathSet<B> {
  readonly envelope: PathSet<B>['envelope'] & {
    readonly depth: number
    readonly cyclePolicy: 'omit' | 'error'
    readonly limits: Required<ExpansionLimits>
  }
}

export interface SequencePathSet<B extends ViewBinding> extends ExpandedPathSet<B> {
  readonly envelope: ExpandedPathSet<B>['envelope'] & {
    readonly sequence: readonly Declaration[]
  }
}

type GraphOutput<T, Single extends boolean> = Single extends true
  ? T & { readonly envelope: { readonly declaration: Declaration } }
  : T

export interface LocalGraph<B extends ViewBinding, Single extends boolean = true> {
  enumerate(options?: CompletionPolicy & { maxResults?: number, maxExamined?: number, maxIndexLookups?: number, predicateType?: PredicateType }):
    GraphOutput<RelationshipSet<B>, Single>
  oneHop(starts: BindingSet<B>, options?: HopLimits & StartPolicy): GraphOutput<PathSet<B, OneHopPath<B>>, Single>
  sequence(starts: BindingSet<B>, request: SequenceRequest): GraphOutput<SequencePathSet<B>, Single>
  expand(starts: BindingSet<B>, request: ExpansionRequest): GraphOutput<ExpandedPathSet<B>, Single>
}

export declare function createLocalGraph<B extends ViewBinding>(
  view: NamespaceView<B>, declaration: LocalDeclaration, options?: LocalGraphOptions
): LocalGraph<B>

export declare function createLocalGraph<B extends ViewBinding>(
  view: NamespaceView<B>, declarations: readonly LocalDeclaration[], options?: LocalGraphOptions
): LocalGraph<B, false>

export declare const RELATIONSHIP_QUERY: 'sansa.graph.relationship-equality.v1'

export interface RelationshipRecord<B extends ViewBinding> {
  readonly candidate: Relationship<B>
  readonly selected: Relationship<B>
}

export interface RelationshipResultSet<B extends ViewBinding>
  extends Collection<'relationshipResultSet', RelationshipRecord<B>, Origin & { readonly contributors: readonly Origin[] }> {
  readonly envelope: RelationshipSet<B>['envelope'] & {
    readonly inputEnvelope: RelationshipSet<B>['envelope'] | SubgraphEnvelope<B>
    readonly query: typeof RELATIONSHIP_QUERY
    readonly equals: GraphPredicate
    readonly inputEvaluation: symbol
    readonly queryLimits: { readonly maxInputs: number, readonly maxResults: number }
  }
}

export declare function queryRelationships<B extends ViewBinding>(
  input: RelationshipSet<B>, request: { equals: GraphPredicate, maxInputs?: number, maxResults?: number }
): { ok: true, value: RelationshipResultSet<B> } | { ok: false, error: 'incompatible-comparison' }

export declare const PATH_ORDER_QUERY: 'sansa.graph.path-depth-order.v1'
export declare const PATH_QUERY: 'sansa.graph.path-end-equality.v1'

export interface PathLimits {
  readonly maxInputs?: number
  readonly maxResults?: number
}

export interface PathRecord<B extends ViewBinding> {
  readonly candidate: Path<B>
  readonly selected: Path<B>
}

export interface PathResultSet<B extends ViewBinding> extends Collection<'pathResultSet', PathRecord<B>> {
  readonly envelope: PathSet<B>['envelope'] & {
    readonly inputEnvelope: PathSet<B>['envelope']
    readonly query: typeof PATH_QUERY | typeof PATH_ORDER_QUERY
    readonly querySource: string
    readonly inputEvaluation: symbol
    readonly inputOrder?: readonly number[]
    readonly queryLimits: Required<PathLimits>
  }
}

export declare const PATH_DEPTH_PROJECTION: 'sansa.graph.path-depth-projection.v1'

export interface PathDepthRecord<B extends ViewBinding> {
  readonly candidate: Path<B>
  readonly selected: {
    readonly type: 'object'
    readonly value: { readonly location: unknown, readonly oceanDepth: unknown, readonly depth: number }
  }
}

export interface PathProjectionSet<B extends ViewBinding> extends Collection<'pathProjectionSet', PathDepthRecord<B>> {
  readonly envelope: Omit<PathResultSet<B>['envelope'], 'query'> & { readonly query: typeof PATH_DEPTH_PROJECTION }
}

export declare function projectPathDepths<B extends ViewBinding>(
  input: PathSet<B>, source: string, options?: PathLimits & { inputOrder?: readonly number[] }
): { ok: true, value: PathProjectionSet<B> }
  | { ok: false, errors: readonly import('./index.js').SansaQueryEvaluateDiagnostic[] }

export interface ExtractedPathSet<B extends ViewBinding> extends PathSet<B> {
  readonly envelope: PathResultSet<B>['envelope'] & {
    readonly extractionLimits: Required<PathLimits>
    readonly indices?: readonly number[]
  }
  readonly occurrences: readonly {
    readonly value: Path<B>
    readonly origins: readonly [Origin & { readonly contributors: readonly Origin[], readonly queryOrigin: Origin }]
  }[]
}

export declare function queryPaths<B extends ViewBinding>(
  input: PathSet<B>, source: string, options?: PathLimits & { readonly inputOrder?: readonly number[] }
): { ok: true, value: PathResultSet<B> }
  | { ok: false, errors: readonly import('./index.js').SansaQueryEvaluateDiagnostic[] }

export declare function extractPaths<B extends ViewBinding>(
  input: PathResultSet<B>, options?: PathLimits & { readonly indices?: readonly number[] }
): ExtractedPathSet<B>

export interface DistinctPathLimits extends PathLimits {
  readonly maxSteps?: number
  readonly maxContributors?: number
}

export interface DistinctPathOrigin<B extends ViewBinding> extends Origin {
  readonly source: Origin
  readonly path: Path<B>
  readonly pathOrdinal: number
  readonly contributors: readonly Origin[]
  readonly queryOrigin?: Origin
}

export interface DistinctPathSet<B extends ViewBinding>
  extends Collection<'distinctPathSet', Path<B>, DistinctPathOrigin<B>> {
  readonly envelope: PathSet<B>['envelope'] & {
    readonly distinctLimits: Required<DistinctPathLimits>
  }
}

export declare function distinctPaths<B extends ViewBinding>(
  input: PathSet<B> | DistinctPathSet<B>, options?: DistinctPathLimits
): DistinctPathSet<B>

export interface EndpointSet<B extends ViewBinding> extends BindingSet<B> {
  readonly occurrences: readonly {
    readonly value: BindingValue<B>
    readonly origins: readonly [Origin & {
      readonly source: Origin
      readonly path: Path<B>
      readonly contributors: readonly Origin[]
      readonly queryOrigin?: Origin
    }]
  }[]
}

export declare function endpoints<B extends ViewBinding>(
  input: PathSet<B>, options?: PathLimits
): EndpointSet<B>

export declare function endpoints<B extends ViewBinding>(
  input: DistinctPathSet<B>, options?: PathLimits
): BindingSet<B, DistinctPathOrigin<B>>

export interface SubgraphLimits extends PathLimits {
  readonly maxContributors?: number
}

export interface SubgraphOrigin<B extends ViewBinding> extends Origin {
  readonly source: Origin
  readonly path: Path<B>
  readonly pathOrdinal: number
  readonly position: number
  readonly contributors: readonly Origin[]
  readonly queryOrigin?: Origin
}

type SubgraphEnvelope<B extends ViewBinding> = (PathSet<B>['envelope'] | ExtractedPathSet<B>['envelope']) & {
  readonly subgraphLimits: Required<SubgraphLimits>
}

export interface Subgraph<B extends ViewBinding> {
  readonly type: 'subgraph'
  readonly envelope: SubgraphEnvelope<B>
  readonly nodes: BindingSet<B, SubgraphOrigin<B>> & { readonly envelope: SubgraphEnvelope<B> }
  readonly relationships: Collection<'relationshipSet', Relationship<B>, SubgraphOrigin<B>> & {
    readonly envelope: SubgraphEnvelope<B>
  }
}

export declare function subgraph<B extends ViewBinding>(
  input: PathSet<B>, options?: SubgraphLimits
): Subgraph<B>
