import type { NamespaceView, ViewBinding } from './namespaces.js'
import type { BindingValue, BindingSet, Collection, EvaluationEnvelope, Origin } from './semantic-values.js'

export interface StringPredicate {
  readonly type: 'string'
  readonly value: string
}

export interface LocalAssertion {
  readonly source: string
  readonly target: string
  readonly evidence: string
  readonly predicate: StringPredicate
}

export interface Declaration {
  readonly id: string
  readonly version: string
  readonly semantics: 'directed-string-v1'
  readonly mapping: 'local-address-v1'
}

export interface Relationship<B extends ViewBinding> {
  readonly type: 'relationship'
  readonly declaration: Declaration
  readonly source: BindingValue<B>
  readonly target: BindingValue<B>
  readonly evidence: BindingValue<B>
  readonly predicate: StringPredicate
  readonly occurrenceKey: readonly []
}

export interface Step<B extends ViewBinding> {
  readonly type: 'step'
  readonly start: BindingValue<B>
  readonly end: BindingValue<B>
  readonly relationship: Relationship<B>
  readonly orientation: 'forward'
  readonly interpretation: 'asserted'
  readonly predicate: StringPredicate
}

export interface Path<B extends ViewBinding> {
  readonly type: 'path'
  readonly start: BindingValue<B>
  readonly end: BindingValue<B>
  readonly depth: 1
  readonly steps: readonly [Step<B>]
}

export interface HopLimits {
  readonly maxStarts?: number
  readonly maxExamined?: number
  readonly maxResults?: number
}

interface GraphEnvelope<B extends ViewBinding> extends EvaluationEnvelope {
  readonly declaration: Declaration
  readonly population: readonly BindingValue<B>['identity'][]
  readonly limits: { readonly maxRelationships: number, readonly maxResults: number }
}

export interface RelationshipSet<B extends ViewBinding> extends Collection<'relationshipSet', Relationship<B>> {
  readonly envelope: GraphEnvelope<B>
}

export interface PathSet<B extends ViewBinding> extends Collection<'pathSet', Path<B>> {
  readonly envelope: GraphEnvelope<B> & {
    readonly direction: 'outgoing'
    readonly starts: BindingSet<B>
    readonly limits: Required<HopLimits>
  }
  readonly occurrences: readonly {
    readonly value: Path<B>
    readonly origins: readonly [Origin & { readonly contributors: readonly Origin[] }]
  }[]
}

export interface LocalGraph<B extends ViewBinding> {
  enumerate(options?: { maxResults?: number }): RelationshipSet<B>
  oneHop(starts: BindingSet<B>, options?: HopLimits): PathSet<B>
}

export declare function createLocalGraph<B extends ViewBinding>(
  view: NamespaceView<B>,
  declaration: { id: string, version: string, assertions: readonly LocalAssertion[] },
  options?: { maxRelationships?: number }
): LocalGraph<B>
