import type { SansaResolveNamespace } from './index.js'

// The current JS evaluator reads binding.address. Opaque source handles stay private.
export interface ViewBinding {
  readonly address: string
}

type ExcludedHooks = 'mutate' | 'observedState' | 'namespaceState' | 'bindingHandle'
export type ReadNamespace<B extends ViewBinding> =
  Omit<SansaResolveNamespace<B>, ExcludedHooks> & { readonly [K in ExcludedHooks]?: never }

export type Capability =
  | 'resolve' | 'query' | 'structural-identity' | 'parent' | 'attributes'
  | 'local-space' | 'follow' | 'graph-step'

export interface ViewSelection {
  readonly definition: { readonly id: string, readonly version: string }
  readonly exposureRef: string
  readonly root: { readonly kind: 'fresh' } | { readonly kind: 'scoped', readonly bindingRef: string }
  readonly mounts: Readonly<Record<string, string>>
  readonly profiles: Readonly<Record<string, string>>
}

export interface OpenRequest {
  readonly selection: ViewSelection
  readonly sourcePin: string
  readonly required: readonly Capability[]
  readonly assurance: 'ordinary' | 'authorised'
}

// The host owns the balances. A refusal stops this operation before the action.
export interface Execution {
  readonly schedule: string
  charge(pool: string, action: string, units: number): void
  checkActive(): void
}

export interface BindingLocation {
  readonly bindingId: string
  readonly canonicalAddress: string
}

export interface ViewScope {
  readonly selection: ViewSelection
  readonly namespaceId: string
  readonly snapshotId: string
}

export interface NamespaceView<B extends ViewBinding> {
  readonly sourcePin: string
  readonly scope: ViewScope
  readonly namespace: ReadNamespace<B>
  readonly capabilities: readonly Capability[]
  readonly assurance: 'ordinary' | 'authorised'
  readonly location: (binding: B) => BindingLocation
  close(): Promise<void>
}

export type OpenResult<B extends ViewBinding> =
  | { readonly ok: true, readonly view: NamespaceView<B> }
  | { readonly ok: false, readonly code: 'unsupported' | 'incompatible' | 'unavailable'
        | 'denied' | 'invalid-mapping' | 'exhausted' | 'cancelled' }

export type NamespaceFailure = Extract<OpenResult<ViewBinding>, { ok: false }>['code']
export declare class NamespaceFault extends Error {
  readonly used?: number
  readonly refused?: number
  readonly code: NamespaceFailure
  constructor(code: NamespaceFailure)
}

export interface NamespaceProvider<B extends ViewBinding> {
  open(request: OpenRequest, execution: Execution): Promise<OpenResult<B>>
}

// Convenience provider over one immutable, already prepared logical snapshot.
// The returned provider accepts that exact snapshotId as its pin, ordinary use only.
export declare function createNamespace<B extends ViewBinding>(
  prepared: Pick<NamespaceView<B>, 'scope' | 'namespace' | 'capabilities'> & {
    readonly location: (binding: B) => BindingLocation | undefined
  }
): NamespaceProvider<B>

// Checked host entry point. Validate the returned view before handing it to SANSA.
export declare function openView<B extends ViewBinding>(
  provider: NamespaceProvider<B>,
  request: OpenRequest,
  execution: Execution
): Promise<OpenResult<B>>

// Ordinary prepared snapshots only. The finite check allowance spans the view lifetime.
export declare function openLocalView<B extends ViewBinding>(
  prepared: Parameters<typeof createNamespace<B>>[0],
  options?: { maxChecks?: number }
): Promise<OpenResult<B>>
