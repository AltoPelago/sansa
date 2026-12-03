const inventory = String.raw`inventory:object = {
  items:list<object> = [
    \item1\ = { sku = "A-100", name\name1\ = "Widget", qty = 12 }
    \item2\ = { sku = "B-200", name\name2\ = "Bracket", qty = 5 }
  ]
}`;
const propertySource = String.raw`group = { "" = "empty", "a*" = "literal", "😀" = "Unicode" }
<widget("hello", <part>)>
plain = { tag = "widget" }
reading@{"" = "unit"} = 42`;
const rankSource = 'items = ["A", "B", "C", "D"]';
const groupedRankSource = `catalog = [
  [<item("A")>, <note("skip")>, <item("B")>, <item("C")>],
  [<note("skip")>, <item("D")>, <item("E")>]
]`;

export const exampleGroups = [
  {id: 'paths', label: 'Exact paths', examples: {
    exact: {label: 'List item by index', source: inventory, address: '$.inventory.items[0].sku'},
    quotedKey: {label: 'Quoted empty key', source: propertySource, address: '$.group.[""]'},
    attributePath: {label: 'Attribute path', source: 'reading@{unit = "cm"}:number = 42', address: '$.reading.@.unit'},
  }},
  {id: 'traversal', label: 'Traversal selectors', examples: {
    expansion: {label: 'List expansion', source: inventory, address: '$.inventory.items.*.sku'},
    range: {label: 'Index range', source: rankSource, address: '$.items[1..2]'},
    descendants: {label: 'Descendant expansion', source: inventory, address: '$.inventory.**'},
  }},
  {id: 'identities', label: 'Child identities', examples: {
    identity: {label: 'Child identities', source: inventory, address: "$.inventory.items.\\item1\\.\\name1\\"},
    reordered: {label: 'Reordered list', source: String.raw`items = [
  \item2\ = { name = "Bracket" }
  \item1\ = { name = "Widget" }
]`, address: "$.items.\\item1\\.name"},
    children: {label: 'Scope children', source: String.raw`group\a\ = { nested\b\ = "world" }`, scope: '$.group', address: "$.\\b\\"},
    root: {label: 'Scope root is excluded', source: String.raw`group\a\ = { nested\b\ = "world" }`, scope: '$.group', address: "$.\\a\\"},
    missing: {label: 'Missing identity', source: inventory, address: "$.inventory.items.\\missing\\"},
    budget: {label: 'Inspection limit', source: inventory, inspections: 1, address: "$.inventory.items.\\item1\\"},
    attributes: {label: 'Attribute identity', source: String.raw`reading@{unit\unit1\ = "cm"}:number = 42`, address: "$.reading.@.\\unit1\\"},
  }},
  {id: 'properties', label: 'Property selectors', examples: {
    propertyKey: {label: 'Empty key', source: propertySource, address: '$.group.*&key("")', expectedPaths: ['$.group.[""]']},
    propertyLiteral: {label: 'Literal key', source: propertySource, address: '$.group.*&key("a*")', expectedPaths: ['$.group.["a*"]']},
    propertyUnicode: {label: 'Unicode key', source: propertySource, address: '$.group.*&key("😀")', expectedPaths: ['$.group.["😀"]']},
    propertyTag: {label: 'Node tag', source: propertySource, address: '$.*&key("widget")&tag("widget")', expectedPaths: ['$.widget']},
    propertyIndexedTag: {label: 'Indexed node tag', source: propertySource, address: '$.widget[1]&tag("part")', expectedPaths: ['$.widget[1]']},
    propertyRecursive: {label: 'Recursive containers', source: propertySource, address: '$.**&tag("widget")', expectedPaths: ['$.widget']},
    propertyIndexedKey: {label: 'Indexed nodes have no key', source: propertySource, address: '$.widget[1]&key("part")', expectedPaths: []},
    propertyWrongKind: {label: 'Scalar child', source: propertySource, address: '$.widget[0]&tag("widget")', expectedPaths: []},
    propertyNoField: {label: 'Fields are not tags', source: propertySource, address: '$.plain&tag("widget")', expectedPaths: []},
    propertyRoot: {label: 'Root key hidden', source: propertySource, scope: '$.widget', address: '$&key("widget")', expectedPaths: []},
    propertyRootTag: {label: 'Root tag', source: propertySource, scope: '$.widget', address: '$&tag("widget")', expectedPaths: ['$.widget']},
    propertyAttribute: {label: 'Attribute space', source: propertySource, address: '$.reading.@.*&key("")', expectedPaths: ['$.reading.@.[""]']},
    propertyBudget: {label: 'Inspection limit', source: propertySource, propertyInspections: 0, address: '$.widget&tag("widget")', expectedCode: 'SANSA_RESOLVE_PROPERTY_LIMIT_EXCEEDED'},
  }},
  {id: 'positional', label: 'Positional selectors (experimental)', examples: {
    first: {label: 'First match', source: rankSource, view: 'positional',
      address: '$.items.*&first',
      description: 'Pick the first child in structural order.',
      expectedPaths: ['$.items[0]']},
    last: {label: 'Last match', source: rankSource, view: 'positional',
      address: '$.items.*&last',
      description: 'Pick the last child in structural order.',
      expectedPaths: ['$.items[3]']},
    fromFirst: {label: 'Second from the start', source: rankSource, view: 'positional',
      address: '$.items.*&fromFirst(2)',
      description: 'Ranks start at 1, so rank 2 selects index 1.',
      expectedPaths: ['$.items[1]']},
    fromLast: {label: 'Second from the end', source: rankSource, view: 'positional',
      address: '$.items.*&fromLast(2)',
      description: 'Rank 2 from the end selects the penultimate child.',
      expectedPaths: ['$.items[2]']},
    perParent: {label: 'First in each parent', source: groupedRankSource, view: 'positional',
      address: '$.catalog.*.*&first',
      description: 'Each inner list has its own rank, so this returns two matches.',
      expectedPaths: ['$.catalog[0][0]', '$.catalog[1][0]']},
    afterFilter: {label: 'Last after a tag filter', source: groupedRankSource, view: 'positional',
      address: '$.catalog.*.*&tag("item")&last',
      description: 'Filter for item nodes, then take the last match in each list.',
      expectedPaths: ['$.catalog[0][3]', '$.catalog[1][2]']},
  }},
  {id: 'query', label: 'Queries', examples: {
    query: {label: 'Filter and select', source: inventory, address: '$.inventory.items', view: 'query', query: 'from $.inventory.items.*\nwhere .qty >= 6\nselect .name'},
    queryIdentity: {label: 'Child identities in a query', source: inventory, address: '$.inventory.items', view: 'query', query: "from $.inventory.items.\\item1\\\nselect .\\name1\\"},
    propertyQuery: {label: 'Current row bound by property', source: propertySource, address: '$', view: 'query', query: 'from $.*&key("widget")\nselect .&tag("widget")', expectedCandidatePaths: ['$.widget'], expectedQueryPaths: ['$.widget']},
    propertyQueryContext: {label: 'Contextual root key is hidden', source: propertySource, address: '$', view: 'query', query: 'from $.widget\nselect ?&key("widget")', expectedCandidatePaths: ['$.widget'], expectedQueryPaths: []},
  }},
];

export const examples = Object.fromEntries(exampleGroups.flatMap(group =>
  Object.entries(group.examples).map(([id, example]) => [id, {
    mode: 'transport', view: 'resolve', scope: '$', inspections: 10000,
    propertyInspections: 10000, query: '', ...example,
  }])
));
