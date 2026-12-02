//! Experimental standalone Resolve for ordered per-parent ranks.

use crate::address::{
    ParseError, ParseOptions, PositionalAddress, PositionalStep, RankDirection, Selector,
    parse_positional_address_with_options,
};
use crate::property::{MAX_PROPERTY_INSPECTIONS, PropertyAccessContext, PropertyInspection};
use crate::resolve::{
    Namespace, ResolveOptions, ResolveOutput, binding_limit_error, resolve_error,
    resolve_prepared_address, resolve_root,
};
use crate::{Diagnostic, DiagnosticPhase};

/// A checked failure from a bounded traversal callback.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct PositionAdapterError;

pub type PositionAdapterResult<T> = Result<T, PositionAdapterError>;

/// An ordered cursor that offers one opaque binding per advance.
///
/// Dropping the cursor must release it without advancing or panicking, even on
/// early rejection. Creating or advancing it must not build an eager child set.
pub type PositionCursor<'a, B> = Box<dyn Iterator<Item = PositionAdapterResult<B>> + 'a>;

/// Incremental children in the namespace's declared structural order.
pub trait OrderedChildren<B> {
    fn open(&self, parent: &B) -> PositionAdapterResult<PositionCursor<'_, B>>;
}

/// Bounded direct lookup of at most one named child.
pub trait PositionMember<B> {
    fn member(&self, parent: &B, name: &str) -> PositionAdapterResult<Option<B>>;
}

/// Bounded direct lookup using the namespace's ordinary zero-based index rule.
pub trait PositionIndex<B> {
    fn position(&self, parent: &B, index: usize) -> PositionAdapterResult<Option<B>>;
}

/// Checked metadata for individual admitted children during a scan.
pub trait PositionMetadata<B> {
    fn name(&self, _binding: &B) -> PositionAdapterResult<Option<String>> {
        Ok(None)
    }
    /// Compare the incoming name of one admitted offer. Adapters with
    /// borrowed metadata can compare it without copying.
    fn matches_name(&self, binding: &B, expected: &str) -> PositionAdapterResult<bool> {
        self.name(binding)
            .map(|name| name.as_deref() == Some(expected))
    }
    fn index(&self, _binding: &B) -> PositionAdapterResult<Option<usize>> {
        Ok(None)
    }
}

/// A snapshot of the namespace's authorized ordered traversal callbacks.
///
/// Without a direct lookup, the resolver uses ordered children. A snapshot
/// without metadata exposes unnamed children indexed by their cursor ordinals.
/// Ordinal-only scans stop at the requested index or inclusive range end.
pub struct PositionTraversal<'a, B> {
    pub children: Option<&'a dyn OrderedChildren<B>>,
    pub member: Option<&'a dyn PositionMember<B>>,
    pub position: Option<&'a dyn PositionIndex<B>>,
    pub metadata: Option<&'a dyn PositionMetadata<B>>,
}

impl<B> Default for PositionTraversal<'_, B> {
    fn default() -> Self {
        Self {
            children: None,
            member: None,
            position: None,
            metadata: None,
        }
    }
}

/// Opt-in namespace for standalone local-rank Resolve.
///
/// All ranked callbacks, including existing root, property and filter methods,
/// are synchronous, bounded and non-reentrant. Fail checked traversal through
/// [`PositionAdapterResult`]. The resolver does not catch adapter panics.
pub trait PositionalNamespace: Namespace {
    /// Return an ordered snapshot once, after effective-root acquisition.
    /// `None` denies ranked traversal, including rank on the root singleton.
    fn position_traversal(
        &self,
    ) -> PositionAdapterResult<Option<PositionTraversal<'_, Self::Binding>>>;
}

/// Options for the experimental Resolve entry points.
pub struct PositionalResolveOptions<'a, B> {
    /// Limits for source parsing. A prepared address carries its admission from
    /// the parse call that constructed it.
    pub parse: ParseOptions,
    pub resolve: ResolveOptions<B>,
    pub max_position_candidates: usize,
    pub max_position_groups: usize,
    pub max_position_buffered_bindings: usize,
    pub should_cancel: Option<&'a dyn Fn() -> bool>,
}

impl<B> Default for PositionalResolveOptions<'_, B> {
    fn default() -> Self {
        Self {
            parse: ParseOptions::default(),
            resolve: ResolveOptions::default(),
            max_position_candidates: 10_000,
            max_position_groups: 1_000,
            max_position_buffered_bindings: 8_192,
            should_cancel: None,
        }
    }
}

#[must_use]
pub fn resolve_positional_address<N: PositionalNamespace>(
    source: &str,
    namespace: &N,
    options: &PositionalResolveOptions<'_, N::Binding>,
) -> ResolveOutput<N::Binding> {
    match parse_positional_address_with_options(source, options.parse) {
        Ok(parsed) => resolve_parsed_positional_address(&parsed.address, namespace, options),
        Err(error) => ResolveOutput::failure(parse_diagnostic(error)),
    }
}

#[must_use]
pub fn resolve_parsed_positional_address<N: PositionalNamespace>(
    address: &PositionalAddress,
    namespace: &N,
    options: &PositionalResolveOptions<'_, N::Binding>,
) -> ResolveOutput<N::Binding> {
    let ranked = address
        .steps()
        .iter()
        .any(|step| matches!(step, PositionalStep::LocalRank { .. }));
    let limits = Limits {
        candidates: options.max_position_candidates,
        groups: options.max_position_groups,
        retained: options.max_position_buffered_bindings,
        bindings: options.resolve.max_bindings,
    };
    if let Err(error) = limits.validate() {
        return ResolveOutput::failure(*error);
    }
    if ranked && options.resolve.max_property_inspections > MAX_PROPERTY_INSPECTIONS {
        return ResolveOutput::failure(resolve_error(
            "SANSA_RESOLVE_INVALID_PROPERTY_LIMIT",
            "Invalid property inspection limit",
            None,
        ));
    }

    let mut state = Accounting {
        limits,
        should_cancel: options.should_cancel,
        candidates: 0,
        groups: 0,
        retained: 0,
        index: None,
    };
    if let Err(error) = state.checkpoint() {
        return ResolveOutput::failure(*error);
    }
    if !ranked {
        return match address.ordinary_address() {
            Ok(address) => resolve_prepared_address(&address, namespace, &options.resolve),
            Err(error) => ResolveOutput::failure(parse_diagnostic(error)),
        };
    }

    match resolve_ranked(address, namespace, &options.resolve, &mut state) {
        Ok(bindings) => ResolveOutput::success(bindings),
        Err(error) => ResolveOutput::failure(*error),
    }
}

fn parse_diagnostic(error: ParseError) -> Diagnostic {
    let mut diagnostic = Diagnostic::new(error.code, error.message);
    diagnostic.phase = Some(DiagnosticPhase::Parse);
    diagnostic.budget = error.limit_kind.map(str::to_owned);
    diagnostic.limit = error.limit;
    diagnostic.observed = error.observed;
    diagnostic
}

type Resolution<T> = Result<T, Box<Diagnostic>>;
const MAX_LIMIT: usize = 1_000_000;

struct Limits {
    candidates: usize,
    groups: usize,
    retained: usize,
    bindings: Option<usize>,
}

impl Limits {
    fn validate(&self) -> Resolution<()> {
        for (budget, value) in [
            ("maxPositionCandidates", self.candidates),
            ("maxPositionGroups", self.groups),
            ("maxPositionBufferedBindings", self.retained),
        ] {
            if value > MAX_LIMIT {
                let mut error = resolve_error(
                    "SANSA_RESOLVE_INVALID_POSITION_LIMIT",
                    "Positional Resolve allowances must be from 0 through 1000000",
                    None,
                );
                error.budget = Some(budget.into());
                return Err(Box::new(error));
            }
        }
        Ok(())
    }
}

struct Accounting<'a> {
    limits: Limits,
    should_cancel: Option<&'a dyn Fn() -> bool>,
    candidates: usize,
    groups: usize,
    retained: usize,
    index: Option<usize>,
}

impl Accounting<'_> {
    fn checkpoint(&self) -> Resolution<()> {
        if self.should_cancel.is_some_and(|cancel| cancel()) {
            return Err(self.error(
                "SANSA_RESOLVE_POSITION_CANCELLED",
                "Positional Resolve was cancelled",
            ));
        }
        Ok(())
    }

    fn callback<T>(&self, run: impl FnOnce() -> PositionAdapterResult<T>) -> Resolution<T> {
        self.checkpoint()?;
        let result = run();
        self.checkpoint()?;
        result.map_err(|_| {
            self.error(
                "SANSA_RESOLVE_POSITION_ADAPTER_ERROR",
                "Positional Resolve host callback failed",
            )
        })
    }

    fn error(&self, code: &str, message: &str) -> Box<Diagnostic> {
        Box::new(resolve_error(code, message, self.index))
    }

    fn inspect(&mut self) -> Resolution<()> {
        self.checkpoint()?;
        self.candidates = self.charge(
            self.candidates,
            self.limits.candidates,
            "maxPositionCandidates",
            "SANSA_RESOLVE_POSITION_CANDIDATE_LIMIT_EXCEEDED",
        )?;
        Ok(())
    }

    fn group(&mut self) -> Resolution<()> {
        self.checkpoint()?;
        self.groups = self.charge(
            self.groups,
            self.limits.groups,
            "maxPositionGroups",
            "SANSA_RESOLVE_POSITION_GROUP_LIMIT_EXCEEDED",
        )?;
        Ok(())
    }

    fn retain(&mut self) -> Resolution<()> {
        self.retained = self.charge(
            self.retained,
            self.limits.retained,
            "maxPositionBufferedBindings",
            "SANSA_RESOLVE_POSITION_BUFFER_LIMIT_EXCEEDED",
        )?;
        Ok(())
    }

    fn charge(&self, current: usize, limit: usize, budget: &str, code: &str) -> Resolution<usize> {
        if current == limit {
            let mut error = self.error(code, "Positional Resolve limit exceeded");
            error.budget = Some(budget.into());
            error.limit = Some(limit);
            error.observed = Some(limit + 1);
            return Err(error);
        }
        Ok(current + 1)
    }

    fn check_bindings(&self, observed: usize) -> Resolution<()> {
        if let Some(limit) = self.limits.bindings
            && observed > limit
        {
            return Err(Box::new(binding_limit_error(limit, observed, self.index)));
        }
        Ok(())
    }
}

fn ordinary_step(step: &PositionalStep) -> Option<&Selector> {
    match step {
        PositionalStep::Selector(selector) => Some(selector),
        PositionalStep::LocalRank { .. } => None,
    }
}

fn is_filter(selector: &Selector) -> bool {
    matches!(
        selector,
        Selector::PropertyFilter { .. }
            | Selector::SemanticTypeFilter { .. }
            | Selector::RepresentationKindFilter { .. }
    )
}

fn prepare_traversal<'a, N: PositionalNamespace>(
    namespace: &'a N,
    steps: &[PositionalStep],
    state: &mut Accounting<'_>,
) -> Resolution<PositionTraversal<'a, N::Binding>> {
    for (index, selector) in steps
        .iter()
        .enumerate()
        .filter_map(|(i, step)| ordinary_step(step).map(|s| (i, s)))
    {
        if !is_filter(selector)
            && !matches!(
                selector,
                Selector::Member { .. }
                    | Selector::Position { .. }
                    | Selector::PositionRange { .. }
                    | Selector::DirectExpansion
                    | Selector::DescendantExpansion
            )
        {
            state.index = Some(index);
            return Err(state.error(
                "SANSA_RESOLVE_UNSUPPORTED_POSITION",
                "Unsupported navigation in Positional Resolve",
            ));
        }
    }
    let hooks = state
        .callback(|| namespace.position_traversal())?
        .ok_or_else(|| {
            state.error(
                "SANSA_RESOLVE_UNSUPPORTED_POSITION",
                "Positional Resolve requires ordered bounded traversal",
            )
        })?;
    if hooks.children.is_none() {
        for (index, step) in steps.iter().enumerate() {
            let requires_children = match ordinary_step(step) {
                Some(Selector::Member { .. }) => hooks.member.is_none(),
                Some(Selector::Position { .. }) => hooks.position.is_none(),
                Some(
                    Selector::PositionRange { .. }
                    | Selector::DirectExpansion
                    | Selector::DescendantExpansion,
                ) => true,
                _ => false,
            };
            if requires_children {
                state.index = Some(index);
                return Err(state.error(
                    "SANSA_RESOLVE_UNSUPPORTED_POSITION",
                    "Bounded child traversal is unavailable",
                ));
            }
        }
    }
    Ok(hooks)
}

// The root anchor can also serve as the initial occurrence without duplicating
// its handle. The anchor in property scope is separate from staged occurrences.
enum Held<B> {
    Root,
    Binding(B),
}

impl<B> Held<B> {
    fn binding<'a>(&'a self, root: &'a B) -> &'a B {
        match self {
            Self::Root => root,
            Self::Binding(binding) => binding,
        }
    }
}

fn resolve_ranked<N: PositionalNamespace>(
    address: &PositionalAddress,
    namespace: &N,
    options: &ResolveOptions<N::Binding>,
    state: &mut Accounting<'_>,
) -> Resolution<Vec<N::Binding>> {
    let root = resolve_root(address.root(), namespace, options);
    state.checkpoint()?;
    let root = root?;
    let steps = address.steps();
    let hooks = prepare_traversal(namespace, steps, state)?;
    let mut properties = if steps
        .iter()
        .filter_map(ordinary_step)
        .any(|s| matches!(s, Selector::PropertyFilter { .. }))
    {
        state.checkpoint()?;
        let facet = namespace.properties();
        state.checkpoint()?;
        let selectors = steps
            .iter()
            .enumerate()
            .filter_map(|(i, step)| ordinary_step(step).map(|s| (i, s)));
        Some(PropertyInspection::prepare_checked(
            facet,
            selectors,
            options.max_property_inspections,
            || state.checkpoint(),
        )?)
    } else {
        None
    };
    let context = PropertyAccessContext {
        scope_root: &root,
        evaluation_root: &root,
    };
    state.group()?;
    state.retain()?;
    let mut groups = vec![vec![Held::Root]];
    for (index, step) in steps.iter().enumerate() {
        state.index = Some(index);
        state.checkpoint()?;
        match step {
            PositionalStep::LocalRank { direction, rank } => {
                let mut written = 0;
                for group in &mut groups {
                    state.checkpoint()?;
                    let previous = group.len();
                    if *rank <= previous {
                        state.check_bindings(written + 1)?;
                        let offset = match direction {
                            RankDirection::First => rank - 1,
                            RankDirection::Last => previous - rank,
                        };
                        group.swap(0, offset);
                        group.truncate(1);
                        written += 1;
                    } else {
                        group.clear();
                    }
                    state.retained -= previous - group.len();
                }
            }
            PositionalStep::Selector(selector) if is_filter(selector) => {
                let mut written = 0;
                for group in &mut groups {
                    let mut result = Ok(());
                    let previous = group.len();
                    group.retain(|entry| {
                        if result.is_err() {
                            return false;
                        }
                        let binding = entry.binding(&root);
                        match check_filter(
                            namespace,
                            properties.as_mut(),
                            &context,
                            selector,
                            binding,
                            index,
                            state,
                            written,
                        ) {
                            Ok(keep) => {
                                written += usize::from(keep);
                                keep
                            }
                            Err(error) => {
                                result = Err(error);
                                false
                            }
                        }
                    });
                    result?;
                    state.retained -= previous - group.len();
                }
            }
            PositionalStep::Selector(selector) => {
                let mut next = Vec::new();
                let mut written = 0;
                for parent in groups.iter().flatten() {
                    state.group()?;
                    let mut output = OutputGroup {
                        bindings: Vec::new(),
                        written: &mut written,
                    };
                    navigate(parent.binding(&root), selector, &hooks, state, &mut output)?;
                    next.push(output.bindings);
                }
                state.retained -= groups.iter().map(Vec::len).sum::<usize>();
                groups = next;
            }
        }
        if state.retained == 0 {
            break;
        }
    }
    state.checkpoint()?;
    let mut root = Some(root);
    Ok(groups
        .into_iter()
        .flatten()
        .map(|entry| match entry {
            Held::Root => root.take().expect("one root occurrence"),
            Held::Binding(binding) => binding,
        })
        .collect())
}

#[allow(clippy::too_many_arguments)]
fn check_filter<N: Namespace>(
    namespace: &N,
    properties: Option<&mut PropertyInspection<'_, N::Binding>>,
    context: &PropertyAccessContext<'_, N::Binding>,
    selector: &Selector,
    binding: &N::Binding,
    index: usize,
    state: &mut Accounting<'_>,
    written: usize,
) -> Resolution<bool> {
    state.inspect()?;
    let keep = match selector {
        Selector::PropertyFilter { property, value } => properties
            .expect("property facet was prepared")
            .matches_checked(binding, context, *property, value, index, || {
                state.checkpoint()
            })?,
        Selector::SemanticTypeFilter { name } => namespace.semantic_type_matches(binding, name),
        Selector::RepresentationKindFilter { name } => {
            namespace.representation_kind_matches(binding, name)
        }
        _ => unreachable!("filter was classified"),
    };
    state.checkpoint()?;
    if keep {
        state.check_bindings(written + 1)?;
    }
    Ok(keep)
}

fn next_offer<B>(
    cursor: &mut PositionCursor<'_, B>,
    state: &mut Accounting<'_>,
) -> Resolution<Option<B>> {
    let offer = state.callback(|| cursor.next().transpose())?;
    if offer.is_some() {
        state.inspect()?;
    }
    Ok(offer)
}

struct OutputGroup<'a, B> {
    bindings: Vec<Held<B>>,
    written: &'a mut usize,
}

impl<B> OutputGroup<'_, B> {
    fn push(&mut self, binding: B, state: &mut Accounting<'_>) -> Resolution<()> {
        state.checkpoint()?;
        state.check_bindings(*self.written + 1)?;
        state.retain()?;
        self.bindings.push(Held::Binding(binding));
        *self.written += 1;
        Ok(())
    }
}

fn navigate<B>(
    parent: &B,
    selector: &Selector,
    hooks: &PositionTraversal<'_, B>,
    state: &mut Accounting<'_>,
    output: &mut OutputGroup<'_, B>,
) -> Resolution<()> {
    let lookup = match selector {
        Selector::Member { name, .. } => hooks
            .member
            .map(|lookup| state.callback(|| lookup.member(parent, name))),
        Selector::Position { index } => hooks
            .position
            .map(|lookup| state.callback(|| lookup.position(parent, *index))),
        _ => None,
    };
    if let Some(lookup) = lookup {
        if let Some(binding) = lookup? {
            state.inspect()?;
            output.push(binding, state)?;
        }
        return Ok(());
    }

    let ordinal_only = hooks.metadata.is_none();
    if ordinal_only && matches!(selector, Selector::Member { .. }) {
        return Ok(());
    }

    if let Selector::PositionRange {
        start: Some(start),
        end: Some(end),
    } = selector
        && start > end
    {
        return Ok(());
    }

    let children = hooks.children.expect("ordered children were prepared");
    if matches!(selector, Selector::DescendantExpansion) {
        return descend(parent, children, state, output);
    }

    let mut cursor = state.callback(|| children.open(parent))?;
    let mut ordinal = 0;
    let mut fallback = None;
    while let Some(binding) = next_offer(&mut cursor, state)? {
        match selector {
            Selector::Member { name, .. } => {
                if let Some(metadata) = hooks.metadata
                    && state.callback(|| metadata.matches_name(&binding, name))?
                {
                    output.push(binding, state)?;
                }
            }
            Selector::Position { index } => {
                let matched = if ordinal_only {
                    ordinal == *index
                } else {
                    read_index(hooks, &binding, state)? == Some(*index)
                };
                if matched {
                    output.push(binding, state)?;
                    state.retained -= usize::from(fallback.is_some());
                    return Ok(());
                }
                if !ordinal_only && ordinal == *index {
                    state.retain()?;
                    fallback = Some(binding);
                }
            }
            Selector::PositionRange { start, end } => {
                let index = read_index(hooks, &binding, state)?.unwrap_or(ordinal);
                if index >= start.unwrap_or(0) && end.is_none_or(|end| index <= end) {
                    output.push(binding, state)?;
                }
                if ordinal_only && *end == Some(ordinal) {
                    return Ok(());
                }
            }
            Selector::DirectExpansion => output.push(binding, state)?,
            _ => unreachable!("navigation was validated"),
        }
        ordinal += 1;
    }
    if let Some(binding) = fallback {
        // The saved occurrence is moved from scratch into the next stage.
        state.retained -= 1;
        output.push(binding, state)?;
    }
    Ok(())
}

fn read_index<B>(
    hooks: &PositionTraversal<'_, B>,
    binding: &B,
    state: &Accounting<'_>,
) -> Resolution<Option<usize>> {
    match hooks.metadata {
        Some(metadata) => state.callback(|| metadata.index(binding)),
        None => Ok(None),
    }
}

fn descend<B>(
    parent: &B,
    children: &dyn OrderedChildren<B>,
    state: &mut Accounting<'_>,
    output: &mut OutputGroup<'_, B>,
) -> Resolution<()> {
    // An open cursor may hold its parent. Charge that slot before acquisition.
    state.checkpoint()?;
    state.retain()?;
    let mut stack = vec![state.callback(|| children.open(parent))?];
    let result = (|| {
        while let Some(cursor) = stack.last_mut() {
            match next_offer(cursor, state)? {
                Some(child) => {
                    // Stage admission happens before opening the next cursor.
                    output.push(child, state)?;
                    let Some(Held::Binding(child)) = output.bindings.last() else {
                        unreachable!("child was just buffered");
                    };
                    state.checkpoint()?;
                    state.retain()?;
                    stack.push(state.callback(|| children.open(child))?);
                }
                None => {
                    stack.pop();
                    state.retained -= 1;
                }
            }
        }
        Ok(())
    })();
    // Close descendants before their parents if traversal stopped early.
    while let Some(cursor) = stack.pop() {
        drop(cursor);
    }
    result
}

#[cfg(test)]
#[path = "positional_resolve_tests.rs"]
mod tests;
