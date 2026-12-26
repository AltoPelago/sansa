export * from './aeonic-temporal-known-offset-materialization.js';
export * from './aeonic-temporal-known-offset-arithmetic.js';
export * from './aeonic-temporal-known-offset.js';
export * from './aeonic-temporal-civil-anchor.js';
export * from './aeonic-temporal-civil-clock.js';
export * from './aeonic-temporal-civil-datetime.js';
export * from './aeonic-temporal-civil-date.js';
export * from './aeonic-rational-arithmetic.js';
export * from './aeonic-convenience.js';
export * from './aeonic-arithmetic.js';
export * from './aeonic-comparison.js';

export type SansaParseErrorCode =
  | 'SANSA_UNKNOWN_PROPERTY_SELECTOR'
  | 'SANSA_EXPECTED_PROPERTY_ARGUMENT'
  | 'SANSA_PROPERTY_LIMIT_EXCEEDED'
  | 'SANSA_EXPECTED_IDENTITY'
  | 'SANSA_UNTERMINATED_IDENTITY'
  | 'SANSA_EMPTY_ADDRESS'
  | 'SANSA_EXPECTED_ROOT'
  | 'SANSA_EXPECTED_TOKEN'
  | 'SANSA_EXPECTED_IDENTIFIER'
  | 'SANSA_EXPECTED_INDEX'
  | 'SANSA_EXPECTED_QUALIFIER'
  | 'SANSA_EXPECTED_QUALIFIER_ARGUMENT'
  | 'SANSA_UNEXPECTED_CHARACTER'
  | 'SANSA_UNEXPECTED_WHITESPACE'
  | 'SANSA_TRAILING_INPUT'
  | 'SANSA_EMPTY_MEMBER_NAME'
  | 'SANSA_EMPTY_LOCAL_SPACE_NAME'
  | 'SANSA_LEADING_ZERO_INDEX'
  | 'SANSA_EMPTY_POSITION_RANGE'
  | 'SANSA_POSITION_INDEX_LIMIT_EXCEEDED'
  | 'SANSA_POSITION_INVALID_RANK'
  | 'SANSA_POSITION_RANK_LIMIT_EXCEEDED'
  | 'SANSA_POSITION_INVALID_COMBINATION'
  | 'SANSA_INVALID_QUALIFIER'
  | 'SANSA_INVALID_QUALIFIER_ARGUMENT'
  | 'SANSA_INVALID_QUALIFIER_ARGUMENT_CHAR'
  | 'SANSA_RAW_NEWLINE_IN_QUOTED_PAYLOAD'
  | 'SANSA_UNTERMINATED_QUOTED_PAYLOAD'
  | 'SANSA_UNTERMINATED_ESCAPE'
  | 'SANSA_INVALID_ESCAPE'
  | 'SANSA_UNTERMINATED_UNICODE_ESCAPE'
  | 'SANSA_INVALID_UNICODE_ESCAPE'
  | 'SANSA_INVALID_UNICODE_SCALAR'
  | 'SANSA_QUERY_EMPTY'
  | 'SANSA_QUERY_EXPECTED_FROM'
  | 'SANSA_QUERY_EXPECTED_SELECT'
  | 'SANSA_QUERY_SELECT_MUST_BE_TERMINAL'
  | 'SANSA_QUERY_DUPLICATE_CLAUSE'
  | 'SANSA_QUERY_INVALID_CLAUSE_ORDER'
  | 'SANSA_QUERY_UNTERMINATED_BLOCK_COMMENT'
  | 'SANSA_QUERY_EXPECTED_FROM_ADDRESS'
  | 'SANSA_QUERY_INVALID_FROM_ADDRESS'
  | 'SANSA_QUERY_INVALID_FROM_SOURCE'
  | 'SANSA_QUERY_EXPECTED_WHERE_EXPRESSION'
  | 'SANSA_QUERY_EXPECTED_SELECT_EXPRESSION'
  | 'SANSA_QUERY_EXPECTED_ORDER_EXPRESSION'
  | 'SANSA_QUERY_INVALID_OFFSET'
  | 'SANSA_QUERY_INVALID_LIMIT'
  | 'SANSA_QUERY_EXPECTED_EXPRESSION'
  | 'SANSA_QUERY_UNEXPECTED_EXPRESSION_TOKEN'
  | 'SANSA_QUERY_UNTERMINATED_EXPRESSION'
  | 'SANSA_QUERY_INVALID_NUMBER_LITERAL'
  | 'SANSA_QUERY_EXPECTED_LITERAL_PAYLOAD'
  | 'SANSA_QUERY_INVALID_HEX_LITERAL'
  | 'SANSA_QUERY_INVALID_RADIX_LITERAL'
  | 'SANSA_QUERY_INVALID_ENCODING_LITERAL'
  | 'SANSA_QUERY_INVALID_SEPARATOR_LITERAL'
  | 'SANSA_QUERY_INVALID_SYMBOL_LITERAL'
  | 'SANSA_QUERY_INVALID_NULL_LITERAL'
  | 'SANSA_QUERY_INVALID_TEMPORAL_LITERAL'
  | 'SANSA_QUERY_INVALID_RESOLUTION_EXPRESSION'
  | 'SANSA_QUERY_INVALID_FUNCTION_CALL'
  | 'SANSA_QUERY_INVALID_PROJECTION'
  | 'SANSA_INSTRUCTION_EMPTY'
  | 'SANSA_INSTRUCTION_EXPECTED_MUTATION'
  | 'SANSA_INSTRUCTION_UNTERMINATED_BLOCK_COMMENT'
  | 'SANSA_INSTRUCTION_UNSUPPORTED_QUERY_CLAUSE'
  | 'SANSA_INSTRUCTION_UNSUPPORTED_VERB'
  | 'SANSA_INSTRUCTION_MULTIPLE_MUTATION_VERBS'
  | 'SANSA_INSTRUCTION_DUPLICATE_CLAUSE'
  | 'SANSA_INSTRUCTION_INVALID_CLAUSE_ORDER'
  | 'SANSA_INSTRUCTION_EXPECTED_FROM_ADDRESS'
  | 'SANSA_INSTRUCTION_EXPECTED_WHERE_EXPRESSION'
  | 'SANSA_INSTRUCTION_EXPECTED_REQUIRE_EXPRESSION'
  | 'SANSA_INSTRUCTION_EXPECTED_BECAUSE_TEXT'
  | 'SANSA_INSTRUCTION_EXPECTED_BY_TEXT'
  | 'SANSA_INSTRUCTION_EXPECTED_WITH'
  | 'SANSA_INSTRUCTION_EXPECTED_IN'
  | 'SANSA_INSTRUCTION_EXPECTED_ADDRESS'
  | 'SANSA_INSTRUCTION_EXPECTED_CREATE_DESTINATION'
  | 'SANSA_INSTRUCTION_INVALID_CREATE_DESTINATION'
  | 'SANSA_INSTRUCTION_EXPECTED_VALUE'
  | 'SANSA_INSTRUCTION_INVALID_DATATYPE'
  | 'SANSA_INSTRUCTION_INVALID_VALUE_LITERAL'
  | 'SANSA_INSTRUCTION_INVALID_PLACEMENT'
  | 'SANSA_INSTRUCTION_NESTED_VALUE_INTENT_MISMATCH'
  | 'SANSA_INSTRUCTION_VALUE_INTENT_MISMATCH'
  | 'SANSA_PARSE_ERROR';

export type SansaWarningCode =
  | 'SANSA_INSTRUCTION_NESTED_VALUE_INTENT_FLATTENED'
  | 'SANSA_NON_PORTABLE_POSITION_INDEX';

export interface SansaDiagnostic {
  readonly path?: string;
  readonly limitKind?: 'payloadScalars' | 'selectors' | 'canonicalScalars';
  readonly limit?: number;
  readonly observed?: number;
  readonly code: SansaParseErrorCode;
  readonly message: string;
  readonly index: number;
}

export interface SansaWarning {
  readonly kind?: string;
  readonly datatype?: string;
  readonly path?: string;
  readonly code: SansaWarningCode;
  readonly message: string;
  readonly index: number;
  readonly observed?: number;
  readonly portableFloor?: number;
}

export interface SansaParseOptions {
  readonly maxPositionIndex?: number;
}

export interface SansaQueryExpressionParseOptions {
  readonly address?: SansaParseOptions;
}

export interface SansaQueryParseOptions {
  readonly address?: SansaParseOptions;
  readonly expression?: SansaQueryExpressionParseOptions;
}

export interface SansaInstructionParseOptions {
  readonly target?: 'header-prose';
  readonly readBacktick?: (source: string) => string;
  readonly address?: SansaParseOptions;
  readonly expression?: SansaQueryExpressionParseOptions;
}

export type SansaParseResult =
  | { readonly ok: true; readonly address: SansaAddress; readonly warnings: readonly SansaWarning[] }
  | { readonly ok: false; readonly errors: readonly SansaDiagnostic[] };

export type SansaQueryParseResult =
  | { readonly ok: true; readonly query: SansaQuery; readonly warnings: readonly SansaWarning[] }
  | { readonly ok: false; readonly errors: readonly SansaDiagnostic[] };

export type SansaQueryExpressionParseResult =
  | { readonly ok: true; readonly expression: SansaQueryExpression; readonly warnings: readonly SansaWarning[] }
  | { readonly ok: false; readonly errors: readonly SansaDiagnostic[] };

export type SansaInstructionParseResult =
  | { readonly ok: true; readonly instruction: SansaInstruction; readonly warnings: readonly SansaWarning[] }
  | { readonly ok: false; readonly errors: readonly SansaDiagnostic[] };

export type SansaResolveErrorCode =
  | 'SANSA_RESOLVE_INVALID_ADDRESS'
  | 'SANSA_RESOLVE_UNSUPPORTED_IDENTITY'
  | 'SANSA_RESOLVE_INVALID_IDENTITY'
  | 'SANSA_RESOLVE_AMBIGUOUS_IDENTITY'
  | 'SANSA_RESOLVE_INVALID_IDENTITY_LIMIT'
  | 'SANSA_RESOLVE_IDENTITY_LIMIT_EXCEEDED'
  | 'SANSA_RESOLVE_EXPECTED_NAMESPACE'
  | 'SANSA_RESOLVE_MISSING_ROOT'
  | 'SANSA_RESOLVE_UNSUPPORTED_CONTEXTUAL_ROOT'
  | 'SANSA_RESOLVE_UNSUPPORTED_ATTRIBUTE_SPACE'
  | 'SANSA_RESOLVE_UNSUPPORTED_LOCAL_SPACE'
  | 'SANSA_RESOLVE_UNSUPPORTED_PARENT'
  | 'SANSA_RESOLVE_PARENT_TRAVERSAL_FORBIDDEN'
  | 'SANSA_RESOLVE_BOUNDARY_ESCAPE_FORBIDDEN'
  | 'SANSA_RESOLVE_INVALID_BINDING_LIMIT'
  | 'SANSA_RESOLVE_BINDING_LIMIT_EXCEEDED'
  | 'SANSA_RESOLVE_EXACT_MULTIPLICITY_VIOLATION'
  | 'SANSA_RESOLVE_UNSUPPORTED_SELECTOR'
  | 'SANSA_RESOLVE_INVALID_PROPERTY_LIMIT'
  | 'SANSA_RESOLVE_UNSUPPORTED_PROPERTY_SCOPE'
  | 'SANSA_RESOLVE_UNSUPPORTED_KEY'
  | 'SANSA_RESOLVE_UNSUPPORTED_TAG'
  | 'SANSA_RESOLVE_PROPERTY_SCOPE_VIOLATION'
  | 'SANSA_RESOLVE_INVALID_PROPERTY_METADATA'
  | 'SANSA_RESOLVE_PROPERTY_ADAPTER_ERROR'
  | 'SANSA_RESOLVE_PROPERTY_LIMIT_EXCEEDED'
  | 'SANSA_RESOLVE_INVALID_POSITION_LIMIT'
  | 'SANSA_RESOLVE_INVALID_POSITION_CANCELLATION'
  | 'SANSA_RESOLVE_POSITION_CANCELLED'
  | 'SANSA_RESOLVE_UNSUPPORTED_POSITION'
  | 'SANSA_RESOLVE_POSITION_ADAPTER_ERROR'
  | 'SANSA_RESOLVE_POSITION_CANDIDATE_LIMIT_EXCEEDED'
  | 'SANSA_RESOLVE_POSITION_GROUP_LIMIT_EXCEEDED'
  | 'SANSA_RESOLVE_POSITION_BUFFER_LIMIT_EXCEEDED';

export type SansaGraphErrorCode =
  | 'SANSA_GRAPH_INVALID_INPUT'
  | 'SANSA_GRAPH_BUDGET_REQUIRED'
  | 'SANSA_GRAPH_INVALID_BUDGET'
  | 'SANSA_GRAPH_BUDGET_EXCEEDED'
  | 'SANSA_GRAPH_CYCLE_DETECTED'
  | 'SANSA_GRAPH_INVALID_DECLARATION'
  | 'SANSA_GRAPH_DUPLICATE_DECLARATION'
  | 'SANSA_GRAPH_SCHEMA_VERSION_UNSUPPORTED'
  | 'SANSA_GRAPH_START_ADDRESS_MISSING'
  | 'SANSA_GRAPH_SOURCE_TYPE_MISMATCH'
  | 'SANSA_GRAPH_EDGE_MISSING'
  | 'SANSA_GRAPH_EDGE_CARDINALITY_MISMATCH'
  | 'SANSA_GRAPH_EDGE_ADDRESS_MISSING'
  | 'SANSA_GRAPH_END_ADDRESS_MISSING'
  | 'SANSA_GRAPH_TARGET_TYPE_MISMATCH'
  | 'SANSA_GRAPH_INVALID_REFERENCE_TARGET'
  | 'SANSA_GRAPH_DANGLING_TARGET'
  | 'SANSA_GRAPH_STEP_UNAUTHORIZED';

export type SansaQueryEvaluateErrorCode =
  | 'SANSA_QUERY_POLICY_VIOLATION'
  | 'SANSA_QUERY_BUDGET_EXCEEDED'
  | 'SANSA_QUERY_PATH_ACTIVATION_POLICY_REQUIRED'
  | 'SANSA_QUERY_PATH_ACTIVATION_INVALID_POLICY'
  | 'SANSA_QUERY_PATH_ACTIVATION_DENIED'
  | 'SANSA_QUERY_PATH_ACTIVATION_BINDING_LIMIT_EXCEEDED'
  | 'SANSA_QUERY_EVALUATE_UNSUPPORTED_FUNCTION'
  | 'SANSA_QUERY_EVALUATE_UNSUPPORTED_EXTENSION'
  | 'SANSA_QUERY_EVALUATE_INVALID_FUNCTION_CALL'
  | 'SANSA_QUERY_EVALUATE_UNSUPPORTED_EXPRESSION'
  | 'SANSA_QUERY_EVALUATE_EXPECTED_BOOLEAN'
  | 'SANSA_QUERY_EVALUATE_EXPECTED_SCALAR'
  | 'SANSA_QUERY_EVALUATE_MISSING_SCALAR'
  | 'SANSA_QUERY_EVALUATE_CARDINALITY'
  | 'SANSA_QUERY_EVALUATE_INVALID_COMPARISON'
  | 'SANSA_QUERY_EVALUATE_INVALID_FROM_SOURCE'
  | 'SANSA_QUERY_EVALUATE_INVALID_PATH_LITERAL'
  | 'SANSA_QUERY_EVALUATE_INVALID_REFERENCE_TARGET'
  | 'SANSA_QUERY_EVALUATE_MISSING_REFERENCE_TARGET'
  | 'SANSA_QUERY_EVALUATE_INVALID_EXISTENCE_ARGUMENT'
  | 'SANSA_QUERY_EVALUATE_INVALID_CARDINALITY_ARGUMENT';

export type SansaMutateErrorCode =
  | 'SANSA_MUTATE_INVALID_REQUEST'
  | 'SANSA_MUTATE_INVALID_PLAN'
  | 'SANSA_MUTATE_INVALID_OPERATION'
  | 'SANSA_MUTATE_UNSUPPORTED_OPERATION'
  | 'SANSA_MUTATE_UNSUPPORTED_PLACEMENT'
  | 'SANSA_MUTATE_INVALID_TARGET'
  | 'SANSA_MUTATE_NON_EXACT_TARGET'
  | 'SANSA_MUTATE_TARGET_RESOLUTION_FAILED'
  | 'SANSA_MUTATE_TARGET_MISS'
  | 'SANSA_MUTATE_TARGET_MULTIPLICITY'
  | 'SANSA_MUTATE_TARGET_EXISTS'
  | 'SANSA_MUTATE_INVALID_PRECONDITION'
  | 'SANSA_MUTATE_INVALID_VALUE_SEMANTICS_PROFILE'
  | 'SANSA_MUTATE_INVALID_DATATYPE'
  | 'SANSA_MUTATE_INVALID_KIND'
  | 'SANSA_MUTATE_PRECONDITION_EVALUATION_FAILED'
  | 'SANSA_MUTATE_PRECONDITION_FAILED'
  | 'SANSA_MUTATE_BUDGET_EXCEEDED'
  | 'SANSA_MUTATE_DUPLICATE_TARGET'
  | 'SANSA_MUTATE_INVALID_NAME'
  | 'SANSA_MUTATE_ROOT_REMOVE_FORBIDDEN'
  | 'SANSA_MUTATE_INVALID_ANCHOR'
  | 'SANSA_MUTATE_INVALID_MOVE_ANCHOR'
  | 'SANSA_MUTATE_INVALID_MOVE_CONTAINER'
  | 'SANSA_MUTATE_STALE_TARGET'
  | 'SANSA_MUTATE_UNSUPPORTED_ADAPTER_OPERATION'
  | 'SANSA_MUTATE_ATOMIC_APPLY_UNAVAILABLE'
  | 'SANSA_MUTATE_TARGET_UNSUPPORTED_DATATYPE'
  | 'SANSA_MUTATE_TARGET_UNSUPPORTED_FEATURE'
  | 'SANSA_MUTATE_TARGET_UNSUPPORTED_VALUE'
  | 'SANSA_MUTATE_TARGET_UNSUPPORTED_OPERATION'
  | 'SANSA_MUTATE_APPLY_FAILED';

export interface SansaResolveDiagnostic {
  readonly code: SansaResolveErrorCode | SansaParseErrorCode;
  readonly message: string;
  readonly index?: number;
  readonly selectorIndex?: number;
  /** Authored identity selected by an identity-related resolution failure. */
  readonly identity?: string;
  readonly property?: 'key' | 'tag';
  readonly budget?: 'maxPropertyInspections' | 'maxPositionCandidates' | 'maxPositionGroups' | 'maxPositionBufferedBindings';
  readonly limitKind?: SansaDiagnostic['limitKind'] | 'addressCodeUnits';
  readonly causeCode?: string;
  readonly limit?: number;
  readonly observed?: number;
}

export interface SansaQueryEvaluateDiagnostic {
  readonly code: SansaQueryEvaluateErrorCode | SansaResolveErrorCode | SansaParseErrorCode;
  readonly message: string;
  readonly phase?: 'parse' | 'policy' | 'from' | 'where' | 'order' | 'select';
  readonly candidateAddress?: string;
  readonly index?: number;
  readonly selectorIndex?: number;
  readonly extension?: string;
  readonly selector?: string;
  readonly budget?: string;
  readonly limit?: number;
  readonly observed?: number;
}

export interface SansaMutateDiagnostic {
  readonly code: SansaMutateErrorCode | SansaResolveErrorCode | SansaParseErrorCode;
  readonly message: string;
  readonly phase?: 'plan' | 'policy' | 'target' | 'apply';
  readonly operationIndex?: number;
  readonly preconditionIndex?: number;
  readonly ruleIndex?: number;
  readonly policyField?: string;
  readonly policyScope?: string;
  readonly policyAddress?: string;
  readonly targetFormat?: string;
  readonly datatype?: string;
  readonly valuePath?: string;
  readonly budget?: string;
  readonly limit?: number;
  readonly observed?: number;
  readonly cause?: unknown;
}

export interface SansaResolveBinding {
  readonly address?: string;
  /** Opaque structural occurrence identity supplied by the host namespace. */
  readonly identity?: string;
  readonly name?: string;
  readonly key?: string;
  readonly index?: number;
  readonly semanticType?: string;
  readonly datatype?: string;
  readonly generics?: readonly SansaDatatypeGenericComponent[];
  readonly clarifiers?: readonly SansaDatatypeClarifierComponent[];
  readonly representationKind?: string;
  readonly kind?: string;
  readonly type?: string;
  readonly scalarKind?: string;
  readonly valueKind?: string;
  readonly literalKind?: string;
  readonly nullReason?: string;
  /** Canonical finite AEON numeric text used for lossless comparison. */
  readonly numericLexeme?: string;
  /** Resolved base for an AEON radix-family value. */
  readonly radixBase?: number;
  /** Count of represented fractional radix digits, excluding visual separators. */
  readonly radixScale?: number;
  readonly value?: unknown;
  readonly scalar?: unknown;
  readonly origin?: string;
  readonly span?: string;
  readonly children?: readonly SansaResolveBinding[];
  readonly parent?: SansaResolveBinding | null;
  readonly attributeSpace?: SansaResolveBinding;
  readonly attributes?: SansaResolveBinding;
}

export interface SansaDatatypeDescriptor {
  readonly datatype: string;
  readonly generics: readonly SansaDatatypeGenericComponent[];
  readonly clarifiers: readonly SansaDatatypeClarifierComponent[];
}

export interface SansaDatatypeStringComponent {
  readonly kind: 'StringLiteral';
  readonly value: string;
}

export interface SansaDatatypeNumberComponent {
  readonly kind: 'NumberLiteral';
  readonly value: string;
}

export type SansaDatatypeGenericComponent = SansaDatatypeDescriptor | SansaDatatypeNumberComponent;
export type SansaDatatypeClarifierComponent = SansaDatatypeStringComponent | SansaDatatypeNumberComponent;

export type PropertyName = 'key' | 'tag';
export type PropertyScopeRole = 'root' | 'inside' | 'outside';
export type PropertyNodeKind = 'NodeLiteral' | 'Other';
export interface PropertyAccessContext<B extends object> {
  readonly scopeRoot: B;
  readonly evaluationRoot: B;
}
export interface PropertyAccessFault {
  readonly type: 'SansaPropertyAccessFault';
  readonly kind: 'invalidMetadata' | 'scopeViolation' | 'adapterFailure';
}
/** Callback faults are thrown, not returned as successful metadata. */
export interface PropertyAccess<B extends object> {
  readonly scope: (binding: B, context: PropertyAccessContext<B>) => PropertyScopeRole;
  readonly key?: (binding: B, context: PropertyAccessContext<B>) => string | undefined;
  readonly nodeKind?: (binding: B, context: PropertyAccessContext<B>) => PropertyNodeKind;
  readonly nodeTag?: (binding: B, context: PropertyAccessContext<B>) => string | undefined;
}
export interface SansaResolveNamespace<TBinding extends object = SansaResolveBinding> {
  /** Explicit authoritative property capability; no name/tag field fallback. */
  readonly properties?: PropertyAccess<TBinding>;
  readonly root: TBinding | (() => TBinding | undefined);
  readonly contextualRoot?: TBinding;
  readonly children?: (binding: TBinding) => Iterable<TBinding> | readonly TBinding[] | undefined;
  readonly parent?: (binding: TBinding) => TBinding | null | undefined;
  readonly member?: (binding: TBinding, name: string) => TBinding | undefined;
  readonly position?: (binding: TBinding, index: number) => TBinding | undefined;
  readonly attributeSpace?: (binding: TBinding) => TBinding | undefined;
  /** Traversable namespace roots never project as bindings. */
  readonly isNamespaceRoot?: (binding: TBinding) => boolean;
  readonly localSpace?: (binding: TBinding, name: string) => TBinding | undefined;
  /** Presence explicitly supports authored structural identity inspection. */
  readonly identity?: (binding: TBinding) => string | undefined;
  readonly name?: (binding: TBinding) => string | undefined;
  readonly index?: (binding: TBinding) => number | undefined;
  readonly semanticType?: (binding: TBinding) => string | undefined;
  readonly representationKind?: (binding: TBinding) => string | undefined;
  readonly value?: (binding: TBinding) => unknown;
  readonly nullReason?: (binding: TBinding) => string | undefined;
  /** Return canonical finite numeric text without host-number coercion. */
  readonly numericLexeme?: (binding: TBinding) => string | undefined;
  /** Return the resolved base for a radix-family binding. */
  readonly radixBase?: (binding: TBinding) => number | undefined;
  /** Return the represented fractional radix digit count. */
  readonly radixScale?: (binding: TBinding) => number | undefined;
  readonly semanticTypeMatches?: (binding: TBinding, expected: string) => boolean;
  readonly representationKindMatches?: (binding: TBinding, expected: string) => boolean;
  /**
   * Optionally compare two same-kind container bindings without materializing them.
   * The result must implement the active value-semantics profile. Return
   * undefined to decline and use SANSA's generic structural comparison.
   */
  readonly structurallyEqual?: (
    left: TBinding,
    right: TBinding,
    context: SansaStructuralEqualityContext,
  ) => boolean | undefined;
  readonly bindingHandle?: (binding: TBinding) => unknown;
  readonly observedState?: (binding: TBinding) => unknown;
  readonly namespaceState?: (() => unknown) | unknown;
  readonly mutate?: SansaMutationAdapter<TBinding>;
}

export interface SansaStructuralEqualityContext {
  readonly operator: '==' | '!=';
  readonly valueSemantics: AeonValueSemanticsProfile;
}

export interface SansaGraphRelationshipDeclaration {
  readonly id: string;
  readonly direction: 'directed';
  readonly schemaVersions: readonly string[];
  readonly namespaceTransition: 'same-namespace';
  readonly referenceForm: 'absolute-address-reference';
  readonly sourceSemanticTypes: readonly string[];
  readonly targetSemanticTypes: readonly string[];
  readonly edgeAddress: string;
  readonly edgeCardinality: 'zero-or-one' | 'exactly-one' | 'zero-or-more' | 'one-or-more';
  readonly missingEdge: 'omit' | 'error';
  readonly danglingTarget: 'omit' | 'error';
}

export interface SansaGraphBudget {
  readonly maxDepth: number;
  readonly maxStartBindings: number;
  readonly maxVisitedNodes: number;
  readonly maxVisitedEdges: number;
  readonly maxResults: number;
}

export interface SansaGraphTraversalMetrics {
  readonly visitedNodes: number;
  readonly visitedEdges: number;
}

export interface SansaGraphTraversalStep<TBinding extends object = SansaResolveBinding> {
  readonly start: TBinding;
  readonly edge: TBinding;
  readonly end: TBinding;
  readonly declaration: SansaGraphRelationshipDeclaration;
}

export interface SansaGraphTraversalOptions<TBinding extends object = SansaResolveBinding> {
  readonly budget: SansaGraphBudget;
  readonly schemaVersion: string;
  readonly authorizeStep?: (step: SansaGraphTraversalStep<TBinding>) => boolean;
}

export interface SansaGraphPath<TBinding extends object = SansaResolveBinding> {
  readonly declarationId: string;
  readonly start: TBinding;
  readonly startAddress: string;
  readonly edge: TBinding;
  readonly edgeAddress: string;
  readonly end: TBinding;
  readonly endAddress: string;
}

export interface SansaGraphDiagnostic {
  readonly code: SansaGraphErrorCode | SansaResolveErrorCode | SansaParseErrorCode;
  readonly message: string;
  readonly declarationId?: string;
  readonly startAddress?: string;
  readonly edgeAddress?: string;
  readonly targetAddress?: string;
  readonly budget?: string;
  readonly limit?: number;
  readonly observed?: number;
}

export type SansaGraphTraversalResult<TBinding extends object = SansaResolveBinding> =
  | {
      readonly ok: true;
      readonly bindings: readonly TBinding[];
      readonly paths: readonly SansaGraphPath<TBinding>[];
      readonly metrics: SansaGraphTraversalMetrics;
      readonly diagnostics: readonly SansaGraphDiagnostic[];
    }
  | {
      readonly ok: false;
      readonly bindings: readonly [];
      readonly paths: readonly [];
      readonly errors: readonly SansaGraphDiagnostic[];
    };

export interface SansaGraphSequencePath<TBinding extends object = SansaResolveBinding> {
  readonly start: TBinding;
  readonly startAddress: string;
  readonly end: TBinding;
  readonly endAddress: string;
  readonly steps: readonly SansaGraphPath<TBinding>[];
}

export interface SansaGraphSequenceOptions<TBinding extends object = SansaResolveBinding>
  extends SansaGraphTraversalOptions<TBinding> {
  readonly cyclePolicy: 'omit' | 'error';
}

export type SansaGraphSequenceResult<TBinding extends object = SansaResolveBinding> =
  | {
      readonly ok: true;
      readonly bindings: readonly TBinding[];
      readonly paths: readonly SansaGraphSequencePath<TBinding>[];
      readonly metrics: SansaGraphTraversalMetrics;
      readonly diagnostics: readonly SansaGraphDiagnostic[];
    }
  | {
      readonly ok: false;
      readonly bindings: readonly [];
      readonly paths: readonly [];
      readonly errors: readonly SansaGraphDiagnostic[];
    };

export interface SansaResolveOptions<TBinding extends object = SansaResolveBinding> {
  /** Standalone Resolve logical inspections; integer 0..1000000, default10000.
   * No caller authority roots or mutable counter/session are accepted. */
  readonly maxPropertyInspections?: number;
  /** Logical child inspections; default 10000, including misses.
   * For evaluateQuery, shared across all clauses/candidates in one invocation. */
  readonly maxIdentityInspections?: number;
  readonly parse?: SansaParseOptions;
  readonly contextualRoot?: TBinding;
  readonly allowParentFromEffectiveRoot?: boolean;
  readonly parentTraversal?: 'allow' | 'forbid';
  readonly failOnParentFromEffectiveRoot?: boolean;
  readonly maxBindings?: number;
}

export type SansaResolveResult<TBinding extends object = SansaResolveBinding> =
  | { readonly ok: true; readonly bindings: readonly TBinding[]; readonly diagnostics: readonly SansaResolveDiagnostic[] }
  | { readonly ok: false; readonly bindings: readonly TBinding[]; readonly errors: readonly SansaResolveDiagnostic[] };

export interface SansaQueryEvaluateOptions<TBinding extends object = SansaResolveBinding> {
  readonly parse?: SansaQueryParseOptions;
  readonly resolve?: SansaResolveOptions<TBinding>;
  readonly addressActivation?: 'trusted' | SansaAddressActivationPolicy;
  readonly valueSemantics?: AeonValueSemanticsProfileInput;
  readonly policy?: 'validation' | { readonly mode?: 'validation'; readonly validation?: boolean };
  readonly extensions?: {
    readonly transform?: boolean;
    readonly objectFrom?: boolean;
    readonly fieldsFrom?: boolean;
  };
  readonly enabledExtensions?: readonly string[];
  readonly budget?: {
    readonly maxFromBindings?: number;
    readonly maxWhereCandidates?: number;
    readonly maxOrderCandidates?: number;
    readonly maxResultRecords?: number;
  };
}

export type SansaAddressActivationSelectorCapability =
  | 'childIdentity'
  | 'member'
  | 'position'
  | 'range'
  | 'wildcard'
  | 'recursive'
  | 'pattern'
  | 'semanticFilter'
  | 'representationFilter'
  | 'attribute'
  | 'local'
  | 'parent';

export interface SansaAddressActivationPolicy {
  readonly mode?: 'constrained' | 'trusted';
  /** For childIdentity, canonical structural binding paths; scope is proven before scanning. */
  readonly allowedRoots?: readonly (string | SansaAddress)[];
  /** childIdentity requires constrained mode; trusted mode does not enable it. */
  readonly allowedSelectors?: readonly SansaAddressActivationSelectorCapability[];
  readonly allowContextualRoot?: boolean;
  readonly maxAddressDepth?: number;
  readonly maxBindings?: number;
}

export type SansaQueryEvaluateResult<TBinding extends object = SansaResolveBinding> =
  | { readonly ok: true; readonly results: readonly SansaQueryResult<TBinding>[]; readonly diagnostics: readonly SansaQueryEvaluateDiagnostic[] }
  | { readonly ok: false; readonly results: readonly SansaQueryResult<TBinding>[]; readonly errors: readonly SansaQueryEvaluateDiagnostic[] };

export interface SansaQueryResult<TBinding extends object = SansaResolveBinding> {
  readonly type: 'queryResult';
  /** Canonical candidate address retained for backwards-compatible result consumers. */
  readonly address?: string;
  readonly candidateAddress?: string;
  readonly valueAddress?: string;
  readonly kind: 'binding' | 'derived';
  readonly binding: TBinding;
  readonly value: SansaQueryValue<TBinding>;
}

export interface SansaMutationAdapter<TBinding extends object = SansaResolveBinding> {
  readonly supportsCreate?: boolean;
  readonly supportsReplace?: boolean;
  readonly supportsRemove?: boolean;
  readonly supportsOrderedInsert?: boolean;
  readonly supportsMove?: boolean;
  readonly supportsStableBindingIdentity?: boolean;
  readonly supportsAtomicApply?: boolean;
  readonly namespaceState?: () => unknown;
  readonly bindingHandle?: (binding: TBinding) => unknown;
  readonly observedState?: (binding: TBinding) => unknown;
  readonly sameBinding?: (left: TBinding, right: TBinding) => boolean;
  readonly create?: (
    parent: TBinding,
    name: string,
    value: unknown,
    operation: SansaCreateMutationOperation<TBinding>,
  ) => SansaMutationAdapterResult<TBinding> | void;
  readonly replace?: (
    target: TBinding,
    value: unknown,
    operation: SansaReplaceMutationOperation<TBinding>,
  ) => SansaMutationAdapterResult<TBinding> | void;
  readonly remove?: (
    target: TBinding,
    operation: SansaRemoveMutationOperation<TBinding>,
  ) => SansaMutationAdapterResult<TBinding> | void;
  readonly insert?: (
    container: TBinding,
    placement: SansaMutationPlacement<TBinding>,
    value: unknown,
    operation: SansaInsertMutationOperation<TBinding>,
  ) => SansaMutationAdapterResult<TBinding> | void;
  readonly move?: (
    source: TBinding,
    container: TBinding,
    placement: SansaMutationPlacement<TBinding>,
    operation: SansaMoveMutationOperation<TBinding>,
  ) => SansaMutationAdapterResult<TBinding> | void;
}

export type SansaMutationAdapterResult<TBinding extends object = SansaResolveBinding> =
  | {
      readonly ok?: true;
      readonly binding?: TBinding;
      readonly affectedBinding?: TBinding;
      readonly affectedAddress?: string;
      readonly resultingAddress?: string;
    }
  | { readonly ok: false; readonly message?: string; readonly error?: Error };

export type SansaMutationRequest<TBinding extends object = SansaResolveBinding> =
  | SansaMutationRequestEnvelope<TBinding>
  | SansaRequestedMutationOperation
  | readonly SansaRequestedMutationOperation[];

export interface SansaMutationRequestEnvelope<TBinding extends object = SansaResolveBinding> {
  readonly operations: readonly SansaRequestedMutationOperation[];
  readonly preconditions?: readonly SansaMutationPreconditionInput[];
  readonly provenance?: unknown;
}

export interface SansaMutationPreconditionInput {
  readonly expression: string;
  readonly target?: string | SansaAddress;
}

export type SansaRequestedMutationOperation =
  | SansaRequestedCreateOperation
  | SansaRequestedReplaceOperation
  | SansaRequestedRemoveOperation
  | SansaRequestedInsertOperation
  | SansaRequestedMoveOperation;

export interface SansaRequestedCreateOperation {
  readonly op: 'create';
  readonly parent: string | SansaAddress;
  readonly name: string;
  readonly datatype?: string;
  readonly kind?: string;
  readonly value: unknown;
  readonly provenance?: unknown;
}

export interface SansaRequestedReplaceOperation {
  readonly op: 'replace';
  readonly target: string | SansaAddress;
  readonly datatype?: string;
  readonly kind?: string;
  readonly value: unknown;
  readonly provenance?: unknown;
}

export interface SansaRequestedRemoveOperation {
  readonly op: 'remove';
  readonly target: string | SansaAddress;
  readonly provenance?: unknown;
}

export interface SansaRequestedInsertOperation {
  readonly op: 'insert';
  readonly container: string | SansaAddress;
  readonly placement: SansaRequestedMutationPlacement;
  readonly datatype?: string;
  readonly kind?: string;
  readonly value: unknown;
  readonly provenance?: unknown;
}

export interface SansaRequestedMoveOperation {
  readonly op: 'move';
  readonly source: string | SansaAddress;
  readonly container: string | SansaAddress;
  readonly placement: SansaRequestedMutationPlacement;
  readonly provenance?: unknown;
}

export type SansaRequestedMutationPlacement =
  | 'first'
  | 'last'
  | { readonly kind: 'first' | 'last' }
  | { readonly kind: 'before' | 'after'; readonly anchor: string | SansaAddress }
  | { readonly kind: 'before' | 'after'; readonly target: string | SansaAddress };

export type SansaPlanMutationResult<TBinding extends object = SansaResolveBinding> =
  | { readonly ok: true; readonly plan: SansaMutationPlan<TBinding>; readonly diagnostics: readonly SansaMutateDiagnostic[] }
  | { readonly ok: false; readonly errors: readonly SansaMutateDiagnostic[] };

/**
 * Current-process mutation execution artifact.
 *
 * Plans retain live resolver bindings and local adapter continuity artifacts.
 * They are inspectable but are not a portable serialized plan format.
 */
export interface SansaMutationPlan<TBinding extends object = SansaResolveBinding> {
  readonly type: 'SansaMutationPlan';
  readonly planVersion: 'sansa.mutate.plan.v1';
  readonly planId?: string;
  readonly namespaceState?: unknown;
  readonly operations: readonly SansaMutationOperation<TBinding>[];
  readonly preconditions: readonly SansaMutationPrecondition<TBinding>[];
  readonly sourceProvenance?: unknown;
  readonly portabilityWarnings?: readonly SansaDiagnostic[];
  readonly diagnostics: readonly SansaMutateDiagnostic[];
}

export type SansaMutationTargetSurfaceInput<TBinding extends object = SansaResolveBinding> =
  | 'aeon'
  | 'header-prose'
  | 'json'
  | 'json-compatible'
  | 'telex'
  | 'telex.aes'
  | SansaMutationTargetSurface<TBinding>;

export interface SansaMutationTargetSurface<TBinding extends object = SansaResolveBinding> {
  readonly id?: string;
  readonly validateOperation: (
    operation: SansaMutationOperation<TBinding>,
    context: SansaMutationTargetSurfaceContext<TBinding>,
  ) => SansaMutationTargetSurfaceOperationResult;
}

export interface SansaMutationTargetSurfaceContext<TBinding extends object = SansaResolveBinding> {
  readonly plan: SansaMutationPlan<TBinding>;
  readonly operationIndex: number;
  readonly targetFormat: string;
}

export type SansaMutationTargetSurfaceOperationResult =
  | boolean
  | void
  | { readonly ok: true }
  | { readonly ok: false; readonly error?: SansaMutateDiagnostic; readonly errors?: readonly SansaMutateDiagnostic[]; readonly code?: SansaMutateErrorCode; readonly message?: string };

export type SansaValidateMutationPlanTargetResult =
  | { readonly ok: true; readonly diagnostics: readonly SansaMutateDiagnostic[] }
  | { readonly ok: false; readonly errors: readonly SansaMutateDiagnostic[] };

export interface SansaMutationPrecondition<TBinding extends object = SansaResolveBinding> {
  readonly expression: string;
  readonly canonical: string;
  readonly target?: SansaMutationTarget<TBinding>;
}

export type SansaMutationOperation<TBinding extends object = SansaResolveBinding> =
  | SansaCreateMutationOperation<TBinding>
  | SansaReplaceMutationOperation<TBinding>
  | SansaRemoveMutationOperation<TBinding>
  | SansaInsertMutationOperation<TBinding>
  | SansaMoveMutationOperation<TBinding>;

/**
 * Exact binding reference captured during planning.
 *
 * `binding`, `bindingHandle`, and `observedState` are local namespace-adapter
 * artifacts used for same-process stale-target checks.
 */
export interface SansaMutationTarget<TBinding extends object = SansaResolveBinding> {
  readonly requestedAddress: string;
  readonly canonicalAddress: string;
  readonly address: SansaAddress;
  readonly binding: TBinding;
  readonly bindingHandle?: unknown;
  readonly observedState?: unknown;
  readonly portabilityWarnings?: readonly SansaDiagnostic[];
}

export interface SansaCreateMutationOperation<TBinding extends object = SansaResolveBinding> {
  readonly op: 'create';
  readonly parent: SansaMutationTarget<TBinding>;
  readonly name: string;
  readonly datatype?: string;
  readonly kind?: string;
  readonly value: unknown;
  readonly provenance?: unknown;
}

export interface SansaReplaceMutationOperation<TBinding extends object = SansaResolveBinding> {
  readonly op: 'replace';
  readonly target: SansaMutationTarget<TBinding>;
  readonly datatype?: string;
  readonly kind?: string;
  readonly value: unknown;
  readonly provenance?: unknown;
}

export interface SansaRemoveMutationOperation<TBinding extends object = SansaResolveBinding> {
  readonly op: 'remove';
  readonly target: SansaMutationTarget<TBinding>;
  readonly provenance?: unknown;
}

export interface SansaInsertMutationOperation<TBinding extends object = SansaResolveBinding> {
  readonly op: 'insert';
  readonly container: SansaMutationTarget<TBinding>;
  readonly placement: SansaMutationPlacement<TBinding>;
  readonly datatype?: string;
  readonly kind?: string;
  readonly value: unknown;
  readonly provenance?: unknown;
}

export interface SansaMoveMutationOperation<TBinding extends object = SansaResolveBinding> {
  readonly op: 'move';
  readonly source: SansaMutationTarget<TBinding>;
  readonly container: SansaMutationTarget<TBinding>;
  readonly placement: SansaMutationPlacement<TBinding>;
  readonly provenance?: unknown;
}

export type SansaMutationPlacement<TBinding extends object = SansaResolveBinding> =
  | { readonly kind: 'first' | 'last' }
  | { readonly kind: 'before' | 'after'; readonly anchor: SansaMutationTarget<TBinding> };

export interface SansaApplyMutationOptions<TBinding extends object = SansaResolveBinding> {
  readonly target?: 'header-prose';
  readonly resolve?: SansaResolveOptions<TBinding>;
  readonly requireAtomic?: boolean;
  readonly recheckPreconditions?: boolean;
  readonly valueSemantics?: AeonValueSemanticsProfileInput;
  readonly budget?: SansaMutationBudgetOptions;
  readonly parse?: SansaParseOptions | {
    readonly address?: SansaParseOptions;
    readonly expression?: SansaQueryExpressionParseOptions;
  };
}

export interface SansaMutationBudgetOptions {
  readonly maxOperations?: number;
  readonly maxPreconditions?: number;
  readonly maxValueNodes?: number;
  readonly maxValueDepth?: number;
  readonly maxStringLength?: number;
}

export interface SansaPlanMutationOptions<TBinding extends object = SansaResolveBinding> {
  readonly parse?: SansaParseOptions | {
    readonly address?: SansaParseOptions;
    readonly expression?: SansaQueryExpressionParseOptions;
  };
  readonly resolve?: SansaResolveOptions<TBinding>;
  readonly contextualRoot?: TBinding;
  readonly allowParentFromEffectiveRoot?: boolean;
  readonly parentTraversal?: 'allow' | 'forbid';
  readonly failOnParentFromEffectiveRoot?: boolean;
  readonly namespaceState?: unknown;
  readonly valueSemantics?: AeonValueSemanticsProfileInput;
  readonly budget?: SansaMutationBudgetOptions;
}

export type SansaApplyMutationPlanResult<TBinding extends object = SansaResolveBinding> =
  | {
      readonly ok: true;
      readonly planId?: string;
      readonly stateBefore?: unknown;
      readonly stateAfter?: unknown;
      readonly operationResults: readonly SansaMutationOperationResult<TBinding>[];
      readonly diagnostics: readonly SansaMutateDiagnostic[];
    }
  | {
      readonly ok: false;
      readonly operationResults: readonly SansaMutationOperationResult<TBinding>[];
      readonly errors: readonly SansaMutateDiagnostic[];
    };

export interface SansaMutationOperationResult<TBinding extends object = SansaResolveBinding> {
  readonly operationIndex: number;
  readonly status: 'applied';
  readonly targetAddress?: string;
  readonly parentAddress?: string;
  readonly containerAddress?: string;
  readonly sourceAddress?: string;
  readonly anchorAddress?: string;
  readonly previousAddress?: string;
  readonly affectedAddress?: string;
  readonly resultingAddress?: string;
  readonly affectedBinding?: TBinding;
}

export type SansaInstructionLowerErrorCode =
  | 'SANSA_INSTRUCTION_NESTED_VALUE_INTENT_LOSS'
  | 'SANSA_INSTRUCTION_NESTED_VALUE_INTENT_MISMATCH'
  | 'SANSA_INSTRUCTION_VALUE_INTENT_MISMATCH'
  | 'SANSA_INSTRUCTION_PARSE_FAILED'
  | 'SANSA_INSTRUCTION_LOWERING_REQUIRES_NAMESPACE'
  | 'SANSA_INSTRUCTION_LOWERING_REQUIRES_CANDIDATE_EVALUATION'
  | 'SANSA_INSTRUCTION_INVALID_VALUE_SEMANTICS_PROFILE'
  | 'SANSA_INSTRUCTION_CANDIDATE_RESOLUTION_FAILED'
  | 'SANSA_INSTRUCTION_WHERE_EVALUATION_FAILED'
  | 'SANSA_INSTRUCTION_CANDIDATE_ADDRESS_UNAVAILABLE'
  | 'SANSA_INSTRUCTION_TARGET_RESOLUTION_FAILED'
  | 'SANSA_INSTRUCTION_TARGET_MISS'
  | 'SANSA_INSTRUCTION_TARGET_MULTIPLICITY'
  | 'SANSA_INSTRUCTION_TARGET_ADDRESS_UNAVAILABLE'
  | 'SANSA_INSTRUCTION_NON_EXACT_TARGET'
  | 'SANSA_INSTRUCTION_UNSUPPORTED_VERB'
  | 'SANSA_INSTRUCTION_CREATE_DESTINATION_NOT_MEMBER';

export interface SansaInstructionLowerDiagnostic {
  readonly path?: string;
  readonly code: SansaInstructionLowerErrorCode;
  readonly message: string;
  readonly phase: 'parse' | 'lower';
  readonly cause?: unknown;
}

export interface SansaLowerInstructionOptions extends SansaInstructionParseOptions {
  readonly authorizeLoss?: readonly {
    readonly path: string;
    readonly kind: SansaInstructionValueKind;
    readonly datatype?: string;
  }[];
  readonly parse?: SansaInstructionParseOptions;
  readonly namespace?: SansaResolveNamespace;
  readonly resolve?: SansaResolveOptions;
  readonly contextualRoot?: SansaResolveBinding;
  readonly valueSemantics?: AeonValueSemanticsProfileInput;
}

export type SansaLowerInstructionResult =
  | {
      readonly ok: true;
      readonly request: SansaMutationRequestEnvelope | SansaRequestedMutationOperation | readonly SansaRequestedMutationOperation[];
      readonly provenance: SansaInstructionProvenance;
      readonly diagnostics: readonly SansaInstructionLowerDiagnostic[];
      readonly warnings: readonly SansaWarning[];
    }
  | {
      readonly ok: false;
      readonly errors: readonly SansaInstructionLowerDiagnostic[];
    };

export interface SansaPlanInstructionOptions extends SansaLowerInstructionOptions {
  readonly mutate?: SansaPlanMutationOptions;
}

export type SansaPlanInstructionResult<TBinding extends object = SansaResolveBinding> =
  | {
      readonly ok: true;
      readonly plan: SansaMutationPlan<TBinding>;
      readonly loweredRequest: SansaMutationRequestEnvelope | SansaRequestedMutationOperation | readonly SansaRequestedMutationOperation[];
      readonly diagnostics: readonly SansaMutateDiagnostic[];
      readonly warnings: readonly SansaWarning[];
    }
  | {
      readonly ok: false;
      readonly phase: 'lower';
      readonly errors: readonly SansaInstructionLowerDiagnostic[];
    }
  | {
      readonly ok: false;
      readonly phase: 'plan';
      readonly loweredRequest: SansaMutationRequestEnvelope | SansaRequestedMutationOperation | readonly SansaRequestedMutationOperation[];
      readonly errors: readonly SansaMutateDiagnostic[];
      readonly warnings: readonly SansaWarning[];
    };

export type SansaQueryValue<TBinding extends object = SansaResolveBinding> =
  | SansaQueryScalarValue
  | SansaQueryBindingSetValue<TBinding>
  | SansaQueryObjectValue;

export interface SansaQueryScalarValue {
  readonly type: 'scalar';
  readonly value: unknown;
}

export interface SansaQueryBindingSetValue<TBinding extends object = SansaResolveBinding> {
  readonly type: 'bindingSet';
  readonly bindings: readonly TBinding[];
}

export interface SansaQueryObjectValue {
  readonly type: 'object';
  readonly value: Record<string, unknown>;
}

export type AeonValueSemanticsOperation =
  | 'equal'
  | 'notEqual'
  | 'compare'
  | 'isValue'
  | 'radixScale'
  | 'temporalRelation';

export type AeonValueSemanticsCategory =
  | 'finiteNumber'
  | 'positiveInfinity'
  | 'negativeInfinity'
  | 'nan'
  | 'string'
  | 'boolean'
  | 'toggle'
  | 'hex'
  | 'radix'
  | 'encoding'
  | 'separator'
  | 'symbol'
  | 'sansaAddress'
  | 'referenceForm'
  | 'temporal'
  | 'lexicalStructuredScalar'
  | 'explicitNull'
  | 'explicitAbsence'
  | 'missing'
  | 'container'
  | 'bindingSet';

export interface AeonValueSemanticsProfile {
  readonly id?: string;
  readonly locale?: string | readonly string[];
  readonly stringOrder?: string;
  readonly temporalOrder?: string;
  readonly caseMapping?: string;
  readonly radixComparison?: string;
  readonly compareStrings: (left: string, right: string) => number;
  readonly compareTemporal: (left: AeonTemporalSemanticValue, right: AeonTemporalSemanticValue) => number;
  readonly compareRadix?: (left: AeonRadixSemanticValue, right: AeonRadixSemanticValue) => number | null;
  readonly lowerString: (value: string) => string;
  readonly upperString: (value: string) => string;
}

export interface AeonTemporalSemanticValue {
  readonly payload: string;
  readonly semanticType?: string;
}

export type AeonTemporalClaimRelation =
  | 'equal'
  | 'before'
  | 'after'
  | 'contains'
  | 'containedBy'
  | 'overlaps'
  | 'incomparable';

export interface AeonRadixSemanticValue {
  readonly payload: string;
  readonly base: number;
  readonly semanticType?: string;
}

export interface AeonValueSemanticsProfileOptions {
  readonly id?: string;
  readonly locale?: string | readonly string[];
  readonly usage?: 'sort' | 'search';
  readonly sensitivity?: 'base' | 'accent' | 'case' | 'variant';
  readonly ignorePunctuation?: boolean;
  readonly numeric?: boolean;
  readonly caseFirst?: 'upper' | 'lower' | 'false';
  readonly compareTemporal?: (left: AeonTemporalSemanticValue, right: AeonTemporalSemanticValue) => number;
  readonly compareRadix?: (left: AeonRadixSemanticValue, right: AeonRadixSemanticValue) => number | null;
}

export type AeonValueSemanticsProfileInput =
  | 'default'
  | string
  | AeonValueSemanticsProfile
  | AeonValueSemanticsProfileOptions
  | { readonly profile: AeonValueSemanticsProfileInput };

export interface AeonValueSemanticsValueDescriptor {
  readonly category: AeonValueSemanticsCategory;
  readonly value?: unknown;
  readonly reason?: string;
  readonly semanticType?: string;
  readonly radixBase?: number;
  readonly radixScale?: number;
  readonly containerKind?: string;
  readonly count?: number;
}

export type AeonValueSemanticsOperationInput =
  | {
      readonly left: AeonValueSemanticsValueDescriptor;
      readonly right: AeonValueSemanticsValueDescriptor;
      readonly valueSemantics?: AeonValueSemanticsProfileInput;
      readonly profile?: AeonValueSemanticsProfileInput;
    }
  | {
      readonly value: AeonValueSemanticsValueDescriptor;
      readonly valueSemantics?: AeonValueSemanticsProfileInput;
      readonly profile?: AeonValueSemanticsProfileInput;
    };

export interface AeonValueSemanticsOperationOptions {
  readonly valueSemantics?: AeonValueSemanticsProfileInput;
}

export type AeonValueSemanticsResult =
  | {
      readonly ok: true;
      readonly outcome: 'value';
      readonly value?: boolean | number;
      readonly relation?: 'less' | 'equal' | 'greater' | AeonTemporalClaimRelation;
    }
  | {
      readonly ok: false;
      readonly outcome: 'diagnostic';
      readonly reason: string;
      readonly error: {
        readonly code: string;
        readonly reason: string;
        readonly message: string;
      };
    };

export function evaluateValueSemanticsOperation(
  operation: AeonValueSemanticsOperation,
  input: AeonValueSemanticsOperationInput,
  options?: AeonValueSemanticsOperationOptions,
): AeonValueSemanticsResult;

export const aeonValueSemanticsDefaultProfile: AeonValueSemanticsProfile;
export function createIntlValueSemanticsProfile(options?: AeonValueSemanticsProfileOptions): AeonValueSemanticsProfile;
export function createFrenchValueSemanticsProfile(
  options?: Omit<AeonValueSemanticsProfileOptions, 'locale'> & { readonly locale?: 'fr' | 'fr-FR' },
): AeonValueSemanticsProfile;
export function createNaturalAsciiValueSemanticsProfile(options?: Omit<AeonValueSemanticsProfileOptions, 'locale'>): AeonValueSemanticsProfile;
export function createRadixNumericValueSemanticsProfile(
  options?: { readonly id?: string },
): AeonValueSemanticsProfile;
export function createCrossBaseRadixNumericValueSemanticsProfile(
  options?: { readonly id?: string },
): AeonValueSemanticsProfile;
export function compareExactRadixValues(left: string, right: string, base: number): -1 | 0 | 1 | null;
export function compareExactCrossBaseRadixValues(
  left: string,
  leftBase: number,
  right: string,
  rightBase: number,
): -1 | 0 | 1 | null;
export function compareTemporalClaims(
  left: AeonTemporalSemanticValue,
  right: AeonTemporalSemanticValue,
): AeonTemporalClaimRelation;
/** Return represented fractional radix digits, excluding `_`, or `null` for an invalid payload. */
export function radixScaleOf(value: string, base?: number): number | null;

export interface SansaAddress {
  readonly type: 'SansaAddress';
  readonly root: RootSelector;
  readonly selectors: readonly SansaSelector[];
  readonly qualifierExpression: QualifierExpression | null;
  readonly isExact: boolean;
  readonly canonical: string;
}

export interface LocalRankSelector {
  readonly type: 'localRank';
  readonly direction: 'first' | 'last';
  readonly rank: number;
}

export interface SansaPositionalAddress extends Omit<SansaAddress, 'type' | 'selectors'> {
  readonly type: 'SansaPositionalAddress';
  readonly steps: readonly (SansaSelector | LocalRankSelector)[];
}

export type SansaPositionalParseResult =
  | { readonly ok: true; readonly address: SansaPositionalAddress; readonly warnings: readonly SansaWarning[] }
  | { readonly ok: false; readonly errors: readonly (Omit<SansaDiagnostic, 'code' | 'limitKind'> & {
      readonly code: SansaParseErrorCode;
      readonly limitKind?: SansaDiagnostic['limitKind'] | 'addressCodeUnits';
    })[] };

export interface SansaOrderedPositionTraversal<TBinding extends object> {
  /** Explicit promise of deterministic order and cooperative, bounded callbacks. */
  readonly ordered: true;
  readonly children?: (binding: TBinding) => Iterable<TBinding>;
  readonly member?: (binding: TBinding, name: string) => TBinding | undefined;
  readonly position?: (binding: TBinding, index: number) => TBinding | undefined;
  readonly name?: (binding: TBinding) => string | undefined;
  readonly index?: (binding: TBinding) => number | undefined;
}

export interface SansaPositionalResolveNamespace<TBinding extends object = SansaResolveBinding>
  extends SansaResolveNamespace<TBinding> {
  readonly positionTraversal?: SansaOrderedPositionTraversal<TBinding>;
}

export interface SansaPositionalResolveOptions<TBinding extends object = SansaResolveBinding> extends SansaResolveOptions<TBinding> {
  readonly maxPositionCandidates?: number;
  readonly maxPositionGroups?: number;
  readonly maxPositionBufferedBindings?: number;
  readonly shouldCancel?: () => boolean;
}

export type SansaPositionalResolveResult<TBinding extends object = SansaResolveBinding> =
  | { readonly ok: true; readonly bindings: readonly TBinding[]; readonly diagnostics: readonly SansaResolveDiagnostic[] }
  | { readonly ok: false; readonly bindings: readonly []; readonly errors: readonly SansaResolveDiagnostic[] };

export interface SansaQuery {
  readonly type: 'SansaQuery';
  readonly from: SansaQueryFromClause;
  readonly where: SansaQueryExpressionClause | null;
  readonly orderBy: SansaQueryOrderByClause | null;
  readonly offset: SansaQueryIntegerClause | null;
  readonly limit: SansaQueryIntegerClause | null;
  readonly select: SansaQueryExpressionClause;
  readonly clauses: readonly SansaQueryClauseName[];
  readonly canonical: string;
}

export type SansaQueryClauseName = 'from' | 'where' | 'order' | 'offset' | 'limit' | 'select';

export type SansaQueryFromClause = SansaQueryAddressFromClause | SansaQueryExpressionFromClause;

export interface SansaQueryAddressFromClause {
  readonly type: 'fromClause';
  readonly source: 'address';
  readonly address: SansaAddress;
}

export interface SansaQueryExpressionFromClause {
  readonly type: 'fromClause';
  readonly source: 'expression';
  readonly expression: string;
  readonly ast: SansaQueryExpression;
}

export interface SansaQueryExpressionClause {
  readonly type: 'whereClause' | 'selectClause';
  readonly expression: string;
  readonly ast: SansaQueryExpression;
}

export interface SansaQueryOrderByClause {
  readonly type: 'orderByClause';
  readonly keys: readonly SansaQueryOrderKey[];
}

export interface SansaQueryOrderKey {
  readonly type: 'orderKey';
  readonly expression: string;
  readonly ast: SansaQueryExpression;
  readonly direction: 'asc' | 'desc';
}

export interface SansaQueryIntegerClause {
  readonly type: 'offsetClause' | 'limitClause';
  readonly value: number;
}

export type SansaQueryExpression =
  | SansaQueryLiteralExpression
  | SansaQueryCurrentBindingExpression
  | SansaQueryResolutionExpression
  | SansaQueryGroupExpression
  | SansaQueryUnaryExpression
  | SansaQueryBinaryExpression
  | SansaQueryFunctionCallExpression
  | SansaQueryExistenceExpression
  | SansaQueryCardinalityExpression
  | SansaQueryProjectionExpression;

export interface SansaQueryLiteralExpression {
  readonly type: 'literalExpression';
  readonly kind:
    | 'string'
    | 'number'
    | 'boolean'
    | 'toggle'
    | 'hex'
    | 'radix'
    | 'encoding'
    | 'separator'
    | 'symbol'
    | 'date'
    | 'time'
    | 'datetime'
    | 'wtc'
    | 'null';
  readonly value: string | number | boolean | null;
  readonly nullReason?: string;
  readonly canonical: string;
}

export interface SansaQueryCurrentBindingExpression {
  readonly type: 'currentBindingExpression';
  readonly canonical: string;
}

export interface SansaQueryResolutionExpression {
  readonly type: 'resolutionExpression';
  readonly scope: 'current' | 'absolute' | 'contextual';
  readonly address: SansaAddress;
  readonly canonical: string;
}

export interface SansaQueryGroupExpression {
  readonly type: 'groupExpression';
  readonly expression: SansaQueryExpression;
  readonly canonical: string;
}

export interface SansaQueryUnaryExpression {
  readonly type: 'unaryExpression';
  readonly operator: 'not';
  readonly argument: SansaQueryExpression;
  readonly canonical: string;
}

export interface SansaQueryBinaryExpression {
  readonly type: 'binaryExpression';
  readonly operator: 'or' | 'and' | '==' | '!=' | '<' | '<=' | '>' | '>=' | 'in';
  readonly left: SansaQueryExpression;
  readonly right: SansaQueryExpression;
  readonly canonical: string;
}

export interface SansaQueryFunctionCallExpression {
  readonly type: 'functionCallExpression';
  readonly name: string;
  readonly arguments: readonly SansaQueryExpression[];
  readonly canonical: string;
}

export interface SansaQueryExistenceExpression {
  readonly type: 'existenceExpression';
  readonly operator: 'exists' | 'absent';
  readonly argument: SansaQueryExpression;
  readonly canonical: string;
}

export interface SansaQueryCardinalityExpression {
  readonly type: 'cardinalityExpression';
  readonly operator: 'any' | 'all' | 'none';
  readonly argument: SansaQueryExpression;
  readonly canonical: string;
}

export interface SansaQueryProjectionExpression {
  readonly type: 'projectionExpression';
  readonly fields: readonly SansaQueryProjectionField[];
  readonly canonical: string;
}

export interface SansaQueryProjectionField {
  readonly type: 'projectionField';
  readonly name: string;
  readonly expression: SansaQueryExpression;
}

export interface SansaInstruction {
  readonly target?: 'header-prose';
  readonly type: 'SansaInstruction';
  readonly provenance: SansaInstructionProvenance;
  readonly from: SansaInstructionFromClause | null;
  readonly where: SansaInstructionWhereClause | null;
  readonly requires: readonly SansaInstructionRequireClause[];
  readonly mutation: SansaInstructionMutationClause;
  readonly clauses: readonly SansaInstructionClauseName[];
  readonly canonical: string;
}

export interface SansaInstructionProvenance {
  readonly reason?: string;
  readonly claimedAuthor?: string;
}

export type SansaInstructionClauseName = 'because' | 'by' | 'from' | 'where' | 'require' | 'create' | 'replace' | 'remove' | 'insert' | 'append' | 'move';

export interface SansaInstructionFromClause {
  readonly type: 'fromClause';
  readonly source: 'address';
  readonly address: SansaAddress;
}

export interface SansaInstructionWhereClause {
  readonly type: 'whereClause';
  readonly expression: string;
  readonly ast: SansaQueryExpression;
}

export interface SansaInstructionRequireClause {
  readonly type: 'requireClause';
  readonly expression: string;
  readonly ast: SansaQueryExpression;
}

export type SansaInstructionMutationClause =
  | SansaInstructionCreateClause
  | SansaInstructionReplaceClause
  | SansaInstructionRemoveClause
  | SansaInstructionInsertClause
  | SansaInstructionMoveClause;

export interface SansaInstructionCreateClause {
  readonly type: 'mutationClause';
  readonly verb: 'create';
  readonly destination: SansaInstructionCreateDestination;
  readonly value: SansaInstructionValue;
}

export interface SansaInstructionReplaceClause {
  readonly type: 'mutationClause';
  readonly verb: 'replace';
  readonly target: SansaInstructionAddress;
  readonly value: SansaInstructionValue;
}

export interface SansaInstructionRemoveClause {
  readonly type: 'mutationClause';
  readonly verb: 'remove';
  readonly target: SansaInstructionAddress;
}

export interface SansaInstructionInsertClause {
  readonly type: 'mutationClause';
  readonly verb: 'insert';
  readonly placement: SansaInstructionPlacement;
  readonly container: SansaInstructionAddress;
  readonly value: SansaInstructionValue;
}

export interface SansaInstructionMoveClause {
  readonly type: 'mutationClause';
  readonly verb: 'move';
  readonly source: SansaInstructionAddress;
  readonly placement: SansaInstructionPlacement;
  readonly container: SansaInstructionAddress;
}

export type SansaInstructionCreateDestination =
  | {
      readonly type: 'createDestination';
      readonly kind: 'member';
      readonly name: string;
      readonly canonical: string;
    }
  | {
      readonly type: 'createDestination';
      readonly kind: 'address';
      readonly address: SansaAddress;
      readonly canonical: string;
    };

export interface SansaInstructionAddress {
  readonly type: 'instructionAddress';
  readonly source: string;
  readonly address: SansaAddress;
  readonly canonical: string;
}

export type SansaInstructionPlacement =
  | {
      readonly type: 'placement';
      readonly kind: 'first' | 'last';
    }
  | {
      readonly type: 'placement';
      readonly kind: 'before' | 'after';
      readonly anchor: SansaInstructionAddress;
    };

export interface SansaInstructionValue {
  readonly type: 'InstructionValue';
  readonly datatype?: string;
  readonly kind: SansaInstructionValueKind;
  readonly value: SansaInstructionValuePayload;
  readonly literal: SansaInstructionValueLiteral;
  readonly canonical: string;
}

export type SansaInstructionValueKind =
  | 'prose'
  | SansaQueryLiteralExpression['kind']
  | 'sansa'
  | 'object'
  | 'list'
  | 'tuple'
  | 'node';

export type SansaInstructionScalarPayload = string | number | boolean | null;

export type SansaInstructionValuePayload =
  | SansaInstructionScalarPayload
  | readonly SansaInstructionValuePayload[]
  | { readonly [key: string]: SansaInstructionValuePayload }
  | {
      readonly tag: string;
      readonly children: readonly SansaInstructionValuePayload[];
    };

export type SansaInstructionValueLiteral =
  | {
      readonly type: 'instructionValueLiteral';
      readonly kind: 'prose' | 'string';
      readonly value: string;
      readonly canonical: string;
    }
  | {
      readonly type: 'instructionValueLiteral';
      readonly kind: 'sansa';
      readonly value: string;
      readonly address: SansaAddress;
      readonly canonical: string;
    }
  | {
      readonly type: 'instructionValueLiteral';
      readonly kind: SansaQueryLiteralExpression['kind'];
      readonly value: string | number | boolean | null;
      readonly expression: SansaQueryLiteralExpression;
      readonly canonical: string;
    }
  | {
      readonly type: 'instructionValueLiteral';
      readonly kind: 'object';
      readonly value: { readonly [key: string]: SansaInstructionValuePayload };
      readonly fields: readonly {
        readonly name: string;
        readonly canonicalName: string;
        readonly value: SansaInstructionValue;
      }[];
      readonly canonical: string;
    }
  | {
      readonly type: 'instructionValueLiteral';
      readonly kind: 'list';
      readonly value: readonly SansaInstructionValuePayload[];
      readonly items: readonly SansaInstructionValue[];
      readonly canonical: string;
    }
  | {
      readonly type: 'instructionValueLiteral';
      readonly kind: 'tuple';
      readonly value: readonly SansaInstructionValuePayload[];
      readonly items: readonly SansaInstructionValue[];
      readonly canonical: string;
    }
  | {
      readonly type: 'instructionValueLiteral';
      readonly kind: 'node';
      readonly value: {
        readonly tag: string;
        readonly children: readonly SansaInstructionValuePayload[];
      };
      readonly tag: string;
      readonly children: readonly SansaInstructionValue[];
      readonly canonical: string;
    };

export interface RootSelector {
  readonly type: 'root';
  readonly kind: 'absolute' | 'contextual';
}

export interface ChildIdentitySelector {
  readonly type: 'childIdentity';
  readonly identity: string;
}

export interface PropertyFilterSelector {
  readonly type: 'propertyFilter';
  readonly property: 'key' | 'tag';
  readonly value: string;
}

export type SansaSelector =
  | PropertyFilterSelector
  | ChildIdentitySelector
  | MemberSelector
  | PositionSelector
  | PositionRangeSelector
  | ParentSelector
  | AttributeSpaceSelector
  | LocalSpaceSelector
  | DirectExpansionSelector
  | DescendantExpansionSelector
  | NamePatternSelector
  | SemanticTypeFilterSelector
  | RepresentationKindFilterSelector;

export interface MemberSelector {
  readonly type: 'member';
  readonly name: string;
  readonly quoted: boolean;
}

export interface PositionSelector {
  readonly type: 'position';
  readonly index: number;
}

export interface PositionRangeSelector {
  readonly type: 'positionRange';
  readonly start: number | null;
  readonly end: number | null;
}

export interface ParentSelector {
  readonly type: 'parent';
}

export interface AttributeSpaceSelector {
  readonly type: 'attributeSpace';
}

export interface LocalSpaceSelector {
  readonly type: 'localSpace';
  readonly name: string;
}

export interface DirectExpansionSelector {
  readonly type: 'directExpansion';
}

export interface DescendantExpansionSelector {
  readonly type: 'descendantExpansion';
}

export interface NamePatternSelector {
  readonly type: 'namePattern';
  readonly pattern: string;
}

export interface SemanticTypeFilterSelector {
  readonly type: 'semanticTypeFilter';
  readonly name: string;
}

export interface RepresentationKindFilterSelector {
  readonly type: 'representationKindFilter';
  readonly name: string;
}

export interface QualifierExpression {
  readonly type: 'QualifierExpression';
  readonly terms: readonly QualifierTerm[];
}

export interface QualifierTerm {
  readonly type: 'QualifierTerm';
  readonly name: string;
  /** Flattened convenience view across all parameter groups. */
  readonly parameters: readonly QualifierTerm[];
  /** Source-preserving parameter groups rendered as repeated <...> segments. */
  readonly parameterGroups: readonly (readonly QualifierTerm[])[];
  readonly arguments: readonly QualifierArgument[];
}

export type QualifierArgument = QualifierTokenArgument | QualifierQuotedArgument | QualifierNumberArgument;

export interface QualifierTokenArgument {
  readonly kind: 'token';
  readonly value: string;
}

export interface QualifierQuotedArgument {
  readonly kind: 'quoted';
  readonly value: string;
}

export interface QualifierNumberArgument {
  readonly kind: 'number';
  readonly value: number;
}

export class SansaParseError extends Error {
  readonly code: SansaParseErrorCode;
  readonly index: number;
  constructor(message: string, index: number, code?: SansaParseErrorCode);
}

export declare const SANSA_MAX_POSITION_INDEX: number;
export declare const SANSA_MAX_QUERY_INTEGER: number;

export function parseAddress(input: string, options?: SansaParseOptions): SansaParseResult;
export function parseAddressOrThrow(input: string, options?: SansaParseOptions): SansaAddress;
export function parsePositionalAddress(input: string, options?: SansaParseOptions): SansaPositionalParseResult;
export function renderPositionalAddress(address: SansaPositionalAddress, options?: SansaParseOptions): string;
export function resolvePositionalAddress<TBinding extends object = SansaResolveBinding>(
  input: string | SansaPositionalAddress,
  namespace: SansaPositionalResolveNamespace<TBinding>,
  options?: SansaPositionalResolveOptions<TBinding>,
): SansaPositionalResolveResult<TBinding>;
export function parseQuery(input: string, options?: SansaQueryParseOptions): SansaQueryParseResult;
export function parseQueryOrThrow(input: string, options?: SansaQueryParseOptions): SansaQuery;
export function parseQueryExpression(input: string, options?: SansaQueryExpressionParseOptions): SansaQueryExpressionParseResult;
export function parseQueryExpressionOrThrow(input: string, options?: SansaQueryExpressionParseOptions): SansaQueryExpression;
export function parseInstruction(input: string, options?: SansaInstructionParseOptions): SansaInstructionParseResult;
export function parseInstructionOrThrow(input: string, options?: SansaInstructionParseOptions): SansaInstruction;
export function lowerInstruction(input: string | SansaInstruction, options?: SansaLowerInstructionOptions): SansaLowerInstructionResult;
export function lowerInstruction(
  input: string | SansaInstruction,
  namespace: SansaResolveNamespace,
  options?: Omit<SansaLowerInstructionOptions, 'namespace'>,
): SansaLowerInstructionResult;
export function planInstruction<TBinding extends object = SansaResolveBinding>(
  input: string | SansaInstruction,
  namespace: SansaResolveNamespace<TBinding>,
  options?: SansaPlanInstructionOptions,
): SansaPlanInstructionResult<TBinding>;
export function evaluateQuery<TBinding extends object = SansaResolveBinding>(
  input: string | SansaQuery,
  namespace: SansaResolveNamespace<TBinding>,
  options?: SansaQueryEvaluateOptions<TBinding>,
): SansaQueryEvaluateResult<TBinding>;
export function planMutation<TBinding extends object = SansaResolveBinding>(
  input: SansaMutationRequest<TBinding>,
  namespace: SansaResolveNamespace<TBinding>,
  options?: SansaPlanMutationOptions<TBinding>,
): SansaPlanMutationResult<TBinding>;
export function validateMutationPlanTarget<TBinding extends object = SansaResolveBinding>(
  plan: SansaMutationPlan<TBinding>,
  targetSurface?: SansaMutationTargetSurfaceInput<TBinding>,
): SansaValidateMutationPlanTargetResult;
export function applyMutationPlan<TBinding extends object = SansaResolveBinding>(
  plan: SansaMutationPlan<TBinding>,
  namespace: SansaResolveNamespace<TBinding>,
  options?: SansaApplyMutationOptions<TBinding>,
): SansaApplyMutationPlanResult<TBinding>;
export function resolveAddress<TBinding extends object = SansaResolveBinding>(
  input: string | SansaAddress,
  namespace: SansaResolveNamespace<TBinding>,
  options?: SansaResolveOptions<TBinding>,
): SansaResolveResult<TBinding>;
export function resolveAddress<TBinding extends object = SansaResolveBinding>(
  input: string | SansaAddress | SansaPositionalAddress,
  namespace: SansaPositionalResolveNamespace<TBinding>,
  options?: SansaPositionalResolveOptions<TBinding>,
): SansaResolveResult<TBinding>;
export function traverseGraph<TBinding extends object = SansaResolveBinding>(
  starts: readonly TBinding[],
  namespace: SansaResolveNamespace<TBinding>,
  declarations: readonly SansaGraphRelationshipDeclaration[],
  options: SansaGraphTraversalOptions<TBinding>,
): SansaGraphTraversalResult<TBinding>;
export function traverseGraphSequence<TBinding extends object = SansaResolveBinding>(
  starts: readonly TBinding[],
  namespace: SansaResolveNamespace<TBinding>,
  hops: readonly (readonly SansaGraphRelationshipDeclaration[])[],
  options: SansaGraphSequenceOptions<TBinding>,
): SansaGraphSequenceResult<TBinding>;
export function renderAddress(address: SansaAddress): string;
export function renderQuery(query: SansaQuery): string;
export function renderQueryExpression(expression: SansaQueryExpression): string;
export function renderQualifierExpression(expression: QualifierExpression): string;
export function renderQualifierTerm(term: QualifierTerm): string;

/** Validated, complete portable streams with independent header and payload addresses. */
export interface HeaderProseNamespace<TEvent = unknown> extends SansaResolveNamespace {
  readonly record: (binding: SansaResolveBinding) => TEvent | undefined;
}
interface HeaderProseReader<TStream> {
  importAesEvents(stream: TStream, options: { nodes: 'tagged' }): { readonly events: readonly unknown[] };
}
type HeaderProseStream = { readonly events: readonly unknown[] };
type HeaderProseOptions = { readonly mode?: 'strict' | 'custom' | 'transport' };
export declare function createHeaderProseNamespace<T extends HeaderProseStream>(
  stream: T, aes: HeaderProseReader<T>,
): HeaderProseNamespace<T['events'][number]>;
export declare function createHeaderProseConsumer<
  T extends HeaderProseStream, D extends { readonly events: readonly unknown[] },
>(
  core: {
    inspectAeon(source: string, options?: HeaderProseOptions): D;
    checkDocumentConformance(result: D): { readonly code: string } | null;
  },
  aes: HeaderProseReader<T> & {
    adaptTypeScriptAssignmentEventsToPortableAes(events: D['events'], options: {
      includeHeaders: true; headerMapping: 'revised';
    }): HeaderProseStream;
  },
): {
  readonly fromSource: (source: string, options?: HeaderProseOptions) => HeaderProseNamespace<T['events'][number]>;
  readonly fromStream: (stream: T) => HeaderProseNamespace<T['events'][number]>;
  readonly instruction: { readonly target: 'header-prose'; readonly readBacktick: (source: string) => string };
};
