use std::cell::Cell;

use crate::address::{
    ParseOptions, parse_positional_address, parse_positional_address_with_options,
};
use crate::positional_resolve::{
    OrderedChildren, PositionAdapterError, PositionAdapterResult, PositionCursor, PositionIndex,
    PositionMember, PositionMetadata, PositionTraversal, PositionalNamespace,
    PositionalResolveOptions, resolve_parsed_positional_address, resolve_positional_address,
};
use crate::property::{
    PropertyAccess, PropertyAccessContext, PropertyAccessError, PropertyNodeKind, PropertyScopeRole,
};
use crate::resolve::{Namespace, ResolveOutput};

#[derive(Default, Clone, Copy)]
struct Node {
    name: Option<&'static str>,
    index: Option<usize>,
    tag: Option<&'static str>,
    semantic_type: Option<&'static str>,
    children: &'static [usize],
}

#[derive(Default)]
struct Snapshot {
    nodes: Vec<Node>,
    missing_root: bool,
    no_traversal: bool,
    no_children: bool,
    no_metadata: bool,
    checked_comparisons: bool,
    direct_lookups: bool,
    fail_at_offer: Option<usize>,
    cancel_at: Option<&'static str>,
    cancelled: Cell<bool>,
    roots: Cell<usize>,
    facets: Cell<usize>,
    views: Cell<usize>,
    offers: Cell<usize>,
    closes: Cell<usize>,
    legacy_views: Cell<usize>,
    lookups: Cell<usize>,
    index_reads: Cell<usize>,
    property_facet_reads: Cell<usize>,
    scope_reads: Cell<usize>,
    kinds: Cell<usize>,
    tags: Cell<usize>,
    types: Cell<usize>,
}

fn bump(counter: &Cell<usize>) -> usize {
    let count = counter.get() + 1;
    counter.set(count);
    count
}

impl Snapshot {
    fn fixture() -> Self {
        let nodes = vec![
            Node {
                children: &[1, 10, 11],
                ..Node::default()
            },
            Node {
                name: Some("catalog"),
                children: &[2, 3, 4, 2],
                ..Node::default()
            },
            Node {
                tag: Some("category"),
                index: Some(0),
                children: &[5, 6, 7],
                ..Node::default()
            },
            Node {
                tag: Some("category"),
                index: Some(1),
                children: &[8, 9],
                ..Node::default()
            },
            Node {
                tag: Some("category"),
                index: Some(2),
                children: &[5],
                ..Node::default()
            },
            Node {
                tag: Some("note"),
                ..Node::default()
            },
            Node {
                tag: Some("product"),
                ..Node::default()
            },
            Node {
                tag: Some("product"),
                semantic_type: Some("Sale"),
                ..Node::default()
            },
            Node {
                tag: Some("product"),
                semantic_type: Some("Sale"),
                ..Node::default()
            },
            Node {
                tag: Some("product"),
                ..Node::default()
            },
            Node {
                name: Some("dup"),
                index: Some(0),
                ..Node::default()
            },
            Node {
                name: Some("dup"),
                index: Some(1),
                ..Node::default()
            },
        ];
        Self {
            nodes,
            ..Self::default()
        }
    }

    fn signal(&self, stage: &str) {
        if self.cancel_at == Some(stage) {
            self.cancelled.set(true);
        }
    }
}
impl PositionMember<usize> for Snapshot {
    fn member(&self, parent: &usize, name: &str) -> PositionAdapterResult<Option<usize>> {
        self.signal("member");
        bump(&self.lookups);
        Ok(self.nodes[*parent]
            .children
            .iter()
            .copied()
            .find(|&child| self.nodes[child].name == Some(name)))
    }
}
impl PositionIndex<usize> for Snapshot {
    fn position(&self, parent: &usize, index: usize) -> PositionAdapterResult<Option<usize>> {
        bump(&self.lookups);
        let children = self.nodes[*parent].children;
        Ok(children
            .iter()
            .copied()
            .find(|&child| self.nodes[child].index == Some(index))
            .or_else(|| children.get(index).copied()))
    }
}

impl PositionMetadata<usize> for Snapshot {
    fn name(&self, binding: &usize) -> PositionAdapterResult<Option<String>> {
        assert!(
            !self.checked_comparisons,
            "no owned name read for a checked comparison"
        );
        Ok(self.nodes[*binding].name.map(str::to_owned))
    }
    fn matches_name(&self, binding: &usize, expected: &str) -> PositionAdapterResult<bool> {
        if self.checked_comparisons {
            return Ok(self.nodes[*binding].name == Some(expected));
        }
        PositionMetadata::name(self, binding).map(|name| name.as_deref() == Some(expected))
    }
    fn index(&self, binding: &usize) -> PositionAdapterResult<Option<usize>> {
        bump(&self.index_reads);
        Ok(self.nodes[*binding].index)
    }
}

impl Namespace for Snapshot {
    type Binding = usize;
    fn root(&self) -> Option<usize> {
        bump(&self.roots);
        self.signal("root");
        (!self.missing_root).then_some(0)
    }
    fn children(&self, binding: &usize) -> Vec<usize> {
        bump(&self.legacy_views);
        self.nodes[*binding].children.to_vec()
    }
    fn properties(&self) -> Option<&dyn PropertyAccess<Binding = usize>> {
        bump(&self.property_facet_reads);
        self.signal("property_facet");
        Some(self)
    }
    fn semantic_type(&self, binding: &usize) -> Option<String> {
        bump(&self.types);
        self.nodes[*binding].semantic_type.map(str::to_owned)
    }
    fn representation_kind(&self, binding: &usize) -> Option<String> {
        self.nodes[*binding].tag.map(|_| "Node".into())
    }
}

impl PositionalNamespace for Snapshot {
    fn position_traversal(&self) -> PositionAdapterResult<Option<PositionTraversal<'_, usize>>> {
        bump(&self.facets);
        self.signal("facet");
        Ok((!self.no_traversal).then_some(PositionTraversal {
            children: (!self.no_children).then_some(self),
            member: self.direct_lookups.then_some(self),
            position: self.direct_lookups.then_some(self),
            metadata: (!self.no_metadata).then_some(self),
        }))
    }
}

struct Cursor<'a> {
    snapshot: &'a Snapshot,
    entries: std::slice::Iter<'a, usize>,
    exhausted: bool,
}

impl Iterator for Cursor<'_> {
    type Item = PositionAdapterResult<usize>;
    fn next(&mut self) -> Option<Self::Item> {
        let Some(&entry) = self.entries.next() else {
            self.exhausted = true;
            return None;
        };
        let count = bump(&self.snapshot.offers);
        self.snapshot.signal("offer");
        if self.snapshot.fail_at_offer == Some(count) {
            return Some(Err(PositionAdapterError));
        }
        Some(Ok(entry))
    }
}

impl Drop for Cursor<'_> {
    fn drop(&mut self) {
        if !self.exhausted {
            bump(&self.snapshot.closes);
        }
    }
}

impl OrderedChildren<usize> for Snapshot {
    fn open(&self, parent: &usize) -> PositionAdapterResult<PositionCursor<'_, usize>> {
        bump(&self.views);
        self.signal("open");
        Ok(Box::new(Cursor {
            snapshot: self,
            entries: self.nodes[*parent].children.iter(),
            exhausted: false,
        }))
    }
}

impl PropertyAccess for Snapshot {
    type Binding = usize;
    fn supports_key(&self) -> bool {
        true
    }
    fn supports_nodes(&self) -> bool {
        self.signal("supports");
        true
    }
    fn scope(
        &self,
        binding: &usize,
        context: &PropertyAccessContext<'_, usize>,
    ) -> Result<PropertyScopeRole, PropertyAccessError> {
        self.signal("scope");
        bump(&self.scope_reads);
        assert_eq!(context.scope_root, context.evaluation_root);
        Ok(if binding == context.scope_root {
            PropertyScopeRole::Root
        } else {
            PropertyScopeRole::Inside
        })
    }
    fn key(
        &self,
        binding: &usize,
        _: &PropertyAccessContext<'_, usize>,
    ) -> Result<Option<String>, PropertyAccessError> {
        assert!(
            !self.checked_comparisons,
            "no owned key read for a checked comparison"
        );
        Ok(self.nodes[*binding].name.map(str::to_owned))
    }
    fn matches_key(
        &self,
        binding: &usize,
        context: &PropertyAccessContext<'_, usize>,
        expected: &str,
    ) -> Result<bool, PropertyAccessError> {
        if self.checked_comparisons {
            return Ok(self.nodes[*binding].name == Some(expected));
        }
        self.key(binding, context)
            .map(|key| key.as_deref() == Some(expected))
    }
    fn node_kind(
        &self,
        binding: &usize,
        _: &PropertyAccessContext<'_, usize>,
    ) -> Result<PropertyNodeKind, PropertyAccessError> {
        bump(&self.kinds);
        self.signal("kind");
        Ok(if self.nodes[*binding].tag.is_some() {
            PropertyNodeKind::NodeLiteral
        } else {
            PropertyNodeKind::Other
        })
    }
    fn node_tag(
        &self,
        binding: &usize,
        _: &PropertyAccessContext<'_, usize>,
    ) -> Result<Option<String>, PropertyAccessError> {
        assert!(
            !self.checked_comparisons,
            "no owned tag read for a checked comparison"
        );
        bump(&self.tags);
        Ok(self.nodes[*binding].tag.map(str::to_owned))
    }
    fn matches_node_tag(
        &self,
        binding: &usize,
        context: &PropertyAccessContext<'_, usize>,
        expected: &str,
    ) -> Result<bool, PropertyAccessError> {
        if self.checked_comparisons {
            bump(&self.tags);
            self.signal("tag_comparison");
            return self.nodes[*binding]
                .tag
                .map(|tag| tag == expected)
                .ok_or(PropertyAccessError::InvalidMetadata);
        }
        self.node_tag(binding, context)?
            .map(|tag| tag == expected)
            .ok_or(PropertyAccessError::InvalidMetadata)
    }
}

fn resolve(
    snapshot: &Snapshot,
    source: &str,
    options: &PositionalResolveOptions<'_, usize>,
) -> ResolveOutput<usize> {
    resolve_positional_address(source, snapshot, options)
}

fn failure(output: &ResolveOutput<usize>, code: &str, selector_index: Option<usize>) {
    assert!(output.bindings.is_empty());
    assert_eq!(output.errors.len(), 1);
    assert_eq!(output.errors[0].code, code, "{output:?}");
    assert_eq!(output.errors[0].selector_index, selector_index);
}

#[test]
fn rank_is_local_after_ordered_filters_and_keeps_repeated_handles() {
    let snapshot = Snapshot::fixture();
    let options = PositionalResolveOptions::default();
    let source = r#"$.catalog.*&tag("category").*&tag("product")&last"#;
    let output = resolve(&snapshot, source, &options);
    assert_eq!(output.bindings, [7, 9, 7]);
    let address = parse_positional_address(source).expect("valid");
    let parsed = resolve_parsed_positional_address(&address, &snapshot, &options);
    assert_eq!(output, parsed);
    assert_eq!(snapshot.legacy_views.get(), 0);

    let snapshot = Snapshot::fixture();
    let output = resolve(
        &snapshot,
        r#"$.catalog.*&tag("category").*#Sale%node&tag("product")&first"#,
        &options,
    );
    assert_eq!(output.bindings, [7, 8, 7]);
    assert_eq!(snapshot.types.get(), 9);
    assert_eq!(snapshot.kinds.get(), 7);
    assert_eq!(snapshot.tags.get(), 7);

    assert!(
        resolve(&snapshot, r#"$&key("catalog")&first"#, &options)
            .bindings
            .is_empty()
    );
    assert_eq!(
        resolve(&snapshot, r#"$.*&key("catalog")&last"#, &options).bindings,
        [1]
    );
    assert_eq!(
        resolve(&snapshot, r#"$.catalog[0]&tag("category")&first"#, &options).bindings,
        [2]
    );
}

#[test]
fn scan_and_single_lookup_preserve_their_distinct_results() {
    let snapshot = Snapshot::fixture();
    let options = PositionalResolveOptions::default();
    assert_eq!(
        resolve(&snapshot, "$.dup&fromFirst(2)", &options).bindings,
        [11]
    );
    assert_eq!(snapshot.offers.get(), 3);
    assert_eq!(snapshot.lookups.get(), 0);
    assert_eq!(resolve(&snapshot, "$[0]&first", &options).bindings, [10]);
    assert_eq!(snapshot.index_reads.get(), 2);
    assert_eq!(snapshot.closes.get(), 1);
    assert_eq!(resolve(&snapshot, "$[0..1]&last", &options).bindings, [11]);
    assert!(
        resolve(&snapshot, "$.catalog[2..0]&first", &options)
            .bindings
            .is_empty()
    );
    // The child in the first ordinal slot has no explicit index.
    assert_eq!(
        resolve(&snapshot, "$.catalog[0][0]&first", &options).bindings,
        [5]
    );

    let snapshot = Snapshot {
        direct_lookups: true,
        no_children: true,
        ..Snapshot::fixture()
    };
    assert_eq!(resolve(&snapshot, "$.dup&first", &options).bindings, [10]);
    assert!(
        resolve(&snapshot, "$.dup&fromFirst(2)", &options)
            .bindings
            .is_empty()
    );
    assert_eq!(resolve(&snapshot, "$[0]&first", &options).bindings, [10]);
    assert_eq!(snapshot.lookups.get(), 3);
    assert_eq!(snapshot.views.get(), 0);
}

#[test]
fn recursive_navigation_regroups_and_releases_open_cursors() {
    let snapshot = Snapshot::fixture();
    let options = PositionalResolveOptions::default();
    assert_eq!(
        resolve(&snapshot, "$.catalog.**.*&first", &options).bindings,
        [5, 8, 5, 5]
    );
    assert_eq!(snapshot.closes.get(), 0);

    let snapshot = Snapshot {
        fail_at_offer: Some(5),
        ..Snapshot::fixture()
    };
    let output = resolve(&snapshot, "$.catalog.**.*&first", &options);
    failure(&output, "SANSA_RESOLVE_POSITION_ADAPTER_ERROR", Some(1));
    assert_eq!(snapshot.offers.get(), 5);
    assert_eq!(snapshot.closes.get(), 2);
}

#[test]
fn candidate_guard_precedes_metadata_and_allows_one_boundary_offer() {
    let snapshot = Snapshot::fixture();
    let mut options = PositionalResolveOptions {
        max_position_candidates: 1,
        ..PositionalResolveOptions::default()
    };
    let output = resolve(&snapshot, "$[0]&first", &options);
    failure(
        &output,
        "SANSA_RESOLVE_POSITION_CANDIDATE_LIMIT_EXCEEDED",
        Some(0),
    );
    assert_eq!(
        output.errors[0].budget.as_deref(),
        Some("maxPositionCandidates")
    );
    assert_eq!(output.errors[0].limit, Some(1));
    assert_eq!(output.errors[0].observed, Some(2));
    assert_eq!(snapshot.offers.get(), 2);
    assert_eq!(snapshot.index_reads.get(), 1);
    assert_eq!(snapshot.closes.get(), 1);
    options.max_position_candidates = 3;
    assert_eq!(resolve(&snapshot, "$.*&first", &options).bindings, [1]);

    let snapshot = Snapshot {
        direct_lookups: true,
        ..Snapshot::fixture()
    };
    options.max_position_candidates = 0;
    assert!(resolve(&snapshot, "$.absent&first", &options).is_ok());
    assert!(resolve(&snapshot, "$[50]&first", &options).is_ok());
    assert_eq!(snapshot.lookups.get(), 2);
    assert_eq!(snapshot.offers.get(), 0);
}

#[test]
fn phase_limits_charge_empty_groups_saved_fallback_and_late_filters() {
    let snapshot = Snapshot::fixture();
    let mut options = PositionalResolveOptions {
        max_position_groups: 6,
        ..PositionalResolveOptions::default()
    };
    failure(
        &resolve(&snapshot, "$.catalog.*.absent&last", &options),
        "SANSA_RESOLVE_POSITION_GROUP_LIMIT_EXCEEDED",
        Some(2),
    );
    assert_eq!(snapshot.views.get(), 5);
    assert_eq!(snapshot.offers.get(), 13);

    options.max_position_groups = 1_000;
    options.max_position_buffered_bindings = 1;
    failure(
        &resolve(&Snapshot::fixture(), "$[0]&first", &options),
        "SANSA_RESOLVE_POSITION_BUFFER_LIMIT_EXCEEDED",
        Some(0),
    );
    options.resolve.max_bindings = Some(0);
    failure(
        &resolve(&Snapshot::fixture(), "$.*&first", &options),
        "SANSA_RESOLVE_BINDING_LIMIT_EXCEEDED",
        Some(0),
    );

    let snapshot = Snapshot::fixture();
    options.max_position_buffered_bindings = 8_192;
    options.resolve.max_bindings = None;
    options.resolve.max_property_inspections = 2;
    let output = resolve(&snapshot, r#"$.catalog.*&tag("category")&first"#, &options);
    failure(&output, "SANSA_RESOLVE_PROPERTY_LIMIT_EXCEEDED", Some(2));
    assert_eq!(snapshot.tags.get(), 2);
    assert_eq!(snapshot.offers.get(), 7);

    let snapshot = Snapshot::fixture();
    options.max_position_candidates = 8;
    let output = resolve(&snapshot, r#"$.catalog.*&tag("category")&first"#, &options);
    failure(
        &output,
        "SANSA_RESOLVE_POSITION_CANDIDATE_LIMIT_EXCEEDED",
        Some(2),
    );
    assert_eq!(snapshot.tags.get(), 1);
}

#[test]
fn cancellation_between_callbacks_releases_cursor_and_denies_dependent_work() {
    for (when, index) in [
        ("root", None),
        ("facet", None),
        ("property_facet", None),
        ("supports", None),
        ("open", Some(0)),
        ("offer", Some(0)),
        ("scope", Some(1)),
        ("kind", Some(1)),
    ] {
        let snapshot = Snapshot {
            cancel_at: Some(when),
            ..Snapshot::fixture()
        };
        let cancel = || snapshot.cancelled.get();
        let options = PositionalResolveOptions {
            should_cancel: Some(&cancel),
            ..PositionalResolveOptions::default()
        };
        let output = resolve(&snapshot, r#"$.*&tag("product")&first"#, &options);
        failure(&output, "SANSA_RESOLVE_POSITION_CANCELLED", index);
        assert_eq!(snapshot.tags.get(), 0);
        if matches!(when, "open" | "offer") {
            assert_eq!(snapshot.closes.get(), 1);
            assert_eq!(snapshot.offers.get(), usize::from(when == "offer"));
        }
        if when == "root" {
            assert_eq!(snapshot.facets.get(), 0);
        }
        if when == "facet" {
            assert_eq!(snapshot.property_facet_reads.get(), 0);
        }
    }
}

#[test]
fn preparation_precedes_host_calls_and_rank_free_delegation_is_iterative() {
    let snapshot = Snapshot {
        missing_root: true,
        no_traversal: true,
        ..Snapshot::fixture()
    };
    let mut options = PositionalResolveOptions {
        max_position_groups: 1_000_001,
        ..PositionalResolveOptions::default()
    };
    failure(
        &resolve(&snapshot, "$&fromFirst(0)", &options),
        "SANSA_POSITION_INVALID_RANK",
        None,
    );
    failure(
        &resolve(&snapshot, "$.*", &options),
        "SANSA_RESOLVE_INVALID_POSITION_LIMIT",
        None,
    );
    assert_eq!(snapshot.roots.get(), 0);
    options.max_position_groups = 1_000;
    failure(
        &resolve(&snapshot, "$.*&first", &options),
        "SANSA_RESOLVE_MISSING_ROOT",
        None,
    );
    assert_eq!(snapshot.facets.get(), 0);

    let snapshot = Snapshot {
        no_traversal: true,
        ..Snapshot::fixture()
    };
    failure(
        &resolve(&snapshot, "$.absent.^&first", &options),
        "SANSA_RESOLVE_UNSUPPORTED_POSITION",
        Some(1),
    );
    assert_eq!(snapshot.facets.get(), 0);
    failure(
        &resolve(&snapshot, "$&first", &options),
        "SANSA_RESOLVE_UNSUPPORTED_POSITION",
        None,
    );
    assert_eq!(snapshot.facets.get(), 1);
    assert_eq!(snapshot.views.get(), 0);

    options.max_position_candidates = 0;
    assert_eq!(resolve(&snapshot, "$.*", &options).bindings, [1, 10, 11]);
    assert_eq!(snapshot.legacy_views.get(), 1);
    let deep = format!("$:{}T{}", "T<".repeat(20_000), ">".repeat(20_000));
    assert_eq!(resolve(&snapshot, &deep, &options).bindings, [0]);
    assert_eq!(snapshot.facets.get(), 1);

    let cancelled = || true;
    options.should_cancel = Some(&cancelled);
    let before = snapshot.roots.get();
    failure(
        &resolve(&snapshot, "$.*", &options),
        "SANSA_RESOLVE_POSITION_CANCELLED",
        None,
    );
    assert_eq!(snapshot.roots.get(), before);
}

#[test]
fn prepared_ast_uses_its_own_index_admission_and_contextual_root() {
    let snapshot = Snapshot::fixture();
    let mut options = PositionalResolveOptions::default();
    options.resolve.contextual_root = Some(3);
    let output = resolve(&snapshot, "?&first", &options);
    assert_eq!(output.bindings, [3]);
    assert_eq!(snapshot.roots.get(), 0);

    let source = "?[1000000]&first";
    let parsed = parse_positional_address_with_options(
        source,
        ParseOptions {
            max_position_index: 1_000_000,
        },
    )
    .expect("admitted with larger ordinary index ceiling");
    assert_eq!(parsed.warnings.len(), 1);
    failure(
        &resolve(&snapshot, source, &options),
        "SANSA_POSITION_INDEX_LIMIT_EXCEEDED",
        None,
    );
    let output = resolve_parsed_positional_address(&parsed.address, &snapshot, &options);
    assert!(output.is_ok());
    assert!(output.bindings.is_empty());
}

#[test]
fn ordinal_only_navigation_stops_when_the_selection_is_decided() {
    for children in [&[1usize; 32][..], &[1usize; 96][..]] {
        for address in ["$[0]&first", "$[0..0]&first", "$[..0]&first"] {
            let snapshot = Snapshot {
                nodes: vec![
                    Node {
                        children,
                        ..Node::default()
                    },
                    Node::default(),
                ],
                no_metadata: true,
                ..Snapshot::default()
            };
            let options = PositionalResolveOptions {
                max_position_candidates: 1,
                max_position_buffered_bindings: 2,
                ..PositionalResolveOptions::default()
            };
            let output = resolve(&snapshot, address, &options);
            assert_eq!(output.bindings, [1], "{address}: {output:?}");
            assert_eq!(snapshot.offers.get(), 1);
            assert_eq!(snapshot.closes.get(), 1);
        }
    }

    let snapshot = Snapshot {
        no_metadata: true,
        ..Snapshot::fixture()
    };
    let options = PositionalResolveOptions {
        max_position_candidates: 0,
        ..PositionalResolveOptions::default()
    };
    let output = resolve(&snapshot, "$.dup&first", &options);
    assert!(output.is_ok() && output.bindings.is_empty());
    assert_eq!(snapshot.views.get(), 0);
}

#[test]
fn ranked_comparisons_can_skip_owned_metadata_and_observe_cancellation() {
    let snapshot = Snapshot {
        checked_comparisons: true,
        ..Snapshot::fixture()
    };
    let options = PositionalResolveOptions::default();
    let output = resolve(
        &snapshot,
        r#"$.catalog&key("catalog").*&tag("category")&first"#,
        &options,
    );
    assert_eq!(output.bindings, [2]);
    assert_eq!(snapshot.scope_reads.get(), 5);
    assert_eq!(snapshot.tags.get(), 4);

    let snapshot = Snapshot {
        checked_comparisons: true,
        cancel_at: Some("tag_comparison"),
        ..Snapshot::fixture()
    };
    let cancel = || snapshot.cancelled.get();
    let options = PositionalResolveOptions {
        should_cancel: Some(&cancel),
        ..PositionalResolveOptions::default()
    };
    let output = resolve(&snapshot, r#"$.catalog.*&tag("category")&first"#, &options);
    failure(&output, "SANSA_RESOLVE_POSITION_CANCELLED", Some(2));
    assert_eq!(snapshot.tags.get(), 1);
}
