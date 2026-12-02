//! Optional authoritative property access for standalone read-only Resolve.
use crate::Diagnostic;
use crate::address::{PropertyName, Selector};

pub const DEFAULT_PROPERTY_INSPECTIONS: u32 = 10_000;
pub const MAX_PROPERTY_INSPECTIONS: u32 = 1_000_000;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PropertyScopeRole {
    Root,
    Inside,
    Outside,
}
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PropertyNodeKind {
    NodeLiteral,
    Other,
}
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PropertyAccessError {
    InvalidMetadata,
    ScopeViolation,
    AdapterFailure,
}

/// Engine-created context, borrowed read-only during access. No Resolve option
/// accepts these roots, and no context is attached to returned binding handles.
pub struct PropertyAccessContext<'a, B> {
    pub scope_root: &'a B,
    pub evaluation_root: &'a B,
}

pub trait PropertyAccess {
    type Binding: Clone + Eq;
    fn supports_key(&self) -> bool {
        false
    }
    fn supports_nodes(&self) -> bool {
        false
    }
    fn scope(
        &self,
        binding: &Self::Binding,
        context: &PropertyAccessContext<'_, Self::Binding>,
    ) -> Result<PropertyScopeRole, PropertyAccessError>;
    fn key(
        &self,
        _binding: &Self::Binding,
        _context: &PropertyAccessContext<'_, Self::Binding>,
    ) -> Result<Option<String>, PropertyAccessError> {
        Ok(None)
    }
    /// Compare the incoming key after scope authorization and root hiding.
    /// Adapters with borrowed metadata can compare it without copying.
    fn matches_key(
        &self,
        binding: &Self::Binding,
        context: &PropertyAccessContext<'_, Self::Binding>,
        expected: &str,
    ) -> Result<bool, PropertyAccessError> {
        self.key(binding, context)
            .map(|key| key.as_deref() == Some(expected))
    }
    fn node_kind(
        &self,
        _binding: &Self::Binding,
        _context: &PropertyAccessContext<'_, Self::Binding>,
    ) -> Result<PropertyNodeKind, PropertyAccessError> {
        Ok(PropertyNodeKind::Other)
    }
    fn node_tag(
        &self,
        _binding: &Self::Binding,
        _context: &PropertyAccessContext<'_, Self::Binding>,
    ) -> Result<Option<String>, PropertyAccessError> {
        Ok(None)
    }

    /// Compare the intrinsic tag after confirming that this binding is a
    /// NodeLiteral. A missing tag is invalid metadata; an empty tag is valid.
    fn matches_node_tag(
        &self,
        binding: &Self::Binding,
        context: &PropertyAccessContext<'_, Self::Binding>,
        expected: &str,
    ) -> Result<bool, PropertyAccessError> {
        let tag = self.node_tag(binding, context)?;
        let tag = tag.ok_or(PropertyAccessError::InvalidMetadata)?;
        Ok(tag == expected)
    }
}

pub(crate) struct PropertyInspection<'a, B> {
    facet: &'a dyn PropertyAccess<Binding = B>,
    inspected: u32,
    limit: u32,
}
fn diagnostic(code: &str, property: PropertyName, index: usize) -> Box<Diagnostic> {
    let mut error = Diagnostic::new(code, "Property resolution failed");
    error.property = Some(property.as_str().into());
    error.selector_index = Some(index);
    Box::new(error)
}
fn fault(error: PropertyAccessError, property: PropertyName, index: usize) -> Box<Diagnostic> {
    diagnostic(
        match error {
            PropertyAccessError::InvalidMetadata => "SANSA_RESOLVE_INVALID_PROPERTY_METADATA",
            PropertyAccessError::ScopeViolation => "SANSA_RESOLVE_PROPERTY_SCOPE_VIOLATION",
            PropertyAccessError::AdapterFailure => "SANSA_RESOLVE_PROPERTY_ADAPTER_ERROR",
        },
        property,
        index,
    )
}
impl<'a, B: Clone + Eq> PropertyInspection<'a, B> {
    pub(crate) fn prepare(
        facet: Option<&'a dyn PropertyAccess<Binding = B>>,
        selectors: &[Selector],
        limit: u32,
    ) -> Result<Self, Box<Diagnostic>> {
        Self::prepare_checked(facet, selectors.iter().enumerate(), limit, || Ok(()))
    }

    pub(crate) fn prepare_checked<'s>(
        facet: Option<&'a dyn PropertyAccess<Binding = B>>,
        selectors: impl Iterator<Item = (usize, &'s Selector)>,
        limit: u32,
        checkpoint: impl Fn() -> Result<(), Box<Diagnostic>>,
    ) -> Result<Self, Box<Diagnostic>> {
        for (index, selector) in selectors {
            if let Selector::PropertyFilter { property, .. } = selector {
                let Some(access) = facet else {
                    return Err(diagnostic(
                        "SANSA_RESOLVE_UNSUPPORTED_PROPERTY_SCOPE",
                        *property,
                        index,
                    ));
                };
                checkpoint()?;
                let supported = match property {
                    PropertyName::Key => access.supports_key(),
                    PropertyName::Tag => access.supports_nodes(),
                };
                checkpoint()?;
                if !supported {
                    return Err(diagnostic(
                        match property {
                            PropertyName::Key => "SANSA_RESOLVE_UNSUPPORTED_KEY",
                            PropertyName::Tag => "SANSA_RESOLVE_UNSUPPORTED_TAG",
                        },
                        *property,
                        index,
                    ));
                }
            }
        }
        Ok(Self {
            facet: facet.expect("property selectors require a facet"),
            inspected: 0,
            limit,
        })
    }
    fn charge(&mut self, property: PropertyName, index: usize) -> Result<(), Box<Diagnostic>> {
        if self.inspected >= self.limit {
            let mut error = diagnostic("SANSA_RESOLVE_PROPERTY_LIMIT_EXCEEDED", property, index);
            error.budget = Some("maxPropertyInspections".into());
            error.limit = Some(self.limit as usize);
            error.observed = Some(self.limit as usize + 1);
            return Err(error);
        }
        self.inspected += 1;
        Ok(())
    }
    fn authorize(
        &self,
        binding: &B,
        context: &PropertyAccessContext<'_, B>,
        property: PropertyName,
        index: usize,
        checkpoint: &impl Fn() -> Result<(), Box<Diagnostic>>,
    ) -> Result<PropertyScopeRole, Box<Diagnostic>> {
        checkpoint()?;
        let role = self.facet.scope(binding, context);
        checkpoint()?;
        let role = role.map_err(|e| fault(e, property, index))?;
        if role == PropertyScopeRole::Outside {
            return Err(fault(PropertyAccessError::ScopeViolation, property, index));
        }
        if (role == PropertyScopeRole::Root) != (binding == context.scope_root) {
            return Err(fault(PropertyAccessError::InvalidMetadata, property, index));
        }
        Ok(role)
    }
    pub(crate) fn matches(
        &mut self,
        binding: &B,
        context: &PropertyAccessContext<'_, B>,
        property: PropertyName,
        value: &str,
        index: usize,
    ) -> Result<bool, Box<Diagnostic>> {
        self.matches_checked(binding, context, property, value, index, || Ok(()))
    }

    pub(crate) fn matches_checked(
        &mut self,
        binding: &B,
        context: &PropertyAccessContext<'_, B>,
        property: PropertyName,
        value: &str,
        index: usize,
        checkpoint: impl Fn() -> Result<(), Box<Diagnostic>>,
    ) -> Result<bool, Box<Diagnostic>> {
        self.charge(property, index)?;
        let role = self.authorize(binding, context, property, index, &checkpoint)?;
        let facet = self.facet;
        if property == PropertyName::Key {
            if role == PropertyScopeRole::Root {
                return Ok(false);
            }
            checkpoint()?;
            let matched = facet.matches_key(binding, context, value);
            checkpoint()?;
            return matched.map_err(|e| fault(e, property, index));
        }
        checkpoint()?;
        let kind = facet.node_kind(binding, context);
        checkpoint()?;
        if kind.map_err(|e| fault(e, property, index))? != PropertyNodeKind::NodeLiteral {
            return Ok(false);
        }
        let matched = facet.matches_node_tag(binding, context, value);
        checkpoint()?;
        matched.map_err(|e| fault(e, property, index))
    }
}
