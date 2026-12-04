import assert from 'node:assert/strict';
import test from 'node:test';
import {
  evaluateQuery, parseAddress, parsePositionalAddress, parseQuery, planMutation, renderPositionalAddress,
  resolveAddress, resolvePositionalAddress,
} from '../src/index.js';

function catalog() {
  const node = (address, tag, children = []) => ({ address, tag, children });
  const category = i => node('$.catalog[' + i + ']', 'category',
    ['product', 'note', 'product'].map((tag, j) => node('$.catalog[' + i + '][' + j + ']', tag)));
  const first = category(0);
  const second = category(1);
  const catalogNode = { ...node('$.catalog', 'catalog', [first, second, first]), name: 'catalog' };
  const root = { address: '$', children: [catalogNode] };
  return {
    root,
    positionTraversal: {
      ordered: true,
      *children(binding) { yield* binding.children ?? []; },
    },
    properties: {
      scope: binding => binding === root ? 'root' : 'inside',
      nodeKind: binding => binding.tag === undefined ? 'Other' : 'NodeLiteral',
      nodeTag: binding => binding.tag,
    },
  };
}

function addresses(result) {
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  return result.bindings.map(binding => binding.address);
}

test('local ranks follow filters and preserve occurrence groups for text and AST', () => {
  const namespace = catalog();
  const prefix = '$.catalog.*&tag("category").*&tag("product")';
  for (const [suffix, ordinal] of [['&first',0], ['&last',2], ['&fromFirst(2)',2], ['&fromLast(2)',0]]) {
    const source = prefix + suffix;
    const parsed = parsePositionalAddress(source);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.address.isExact, false);
    assert.equal(renderPositionalAddress(parsed.address), source);
    const expected = ['$.catalog[0]['+ordinal+']', '$.catalog[1]['+ordinal+']', '$.catalog[0]['+ordinal+']'];
    assert.deepEqual(addresses(resolvePositionalAddress(source, namespace)), expected);
    assert.deepEqual(addresses(resolvePositionalAddress(parsed.address, namespace)), expected);
    const direct = resolveAddress(source, namespace);
    assert.deepEqual(addresses(direct), expected);
    assert.strictEqual(direct.bindings[0], namespace.root.children[0].children[0].children[ordinal]);
    assert.strictEqual(direct.bindings[2], direct.bindings[0]);
    assert.deepEqual(resolveAddress(parsed.address, namespace), direct);
  }
  assert.deepEqual(addresses(resolvePositionalAddress(prefix+'&fromLast(1000000)', namespace)), []);
  assert.deepEqual(addresses(resolvePositionalAddress('$&fromFirst(2)', namespace)), []);
  assert.deepEqual(addresses(resolvePositionalAddress(prefix+'&last.*&first', namespace)), []);
  assert.equal(parsePositionalAddress('$&fromLast(1)').address.canonical,'$&last');
});

test('direct Resolve admits ranks while general parsing and other consumers reject them', () => {
  const address = parsePositionalAddress('$.absent.*&last').address;
  let visits = 0;
  const namespace = {
    root() { visits++; return {}; },
    get positionTraversal() { visits++; return { ordered: true, children: () => [] }; },
  };
  assert.equal(parseAddress(address.canonical).ok, false);
  const forgedLegacy = { ...parseAddress('$.absent').address, selectors: [{type:'member',name:'absent'}, {type:'localRank',direction:'last',rank:1}] };
  assert.equal(resolveAddress(forgedLegacy, namespace).errors[0].code, 'SANSA_RESOLVE_UNSUPPORTED_SELECTOR');
  assert.equal(evaluateQuery('from $.absent.*&last\nselect .', namespace).ok, false);
  const query = parseQuery('from $.absent\nselect .').query;
  assert.equal(evaluateQuery({ ...query, from: { ...query.from, address } }, namespace).ok, false);
  assert.equal(planMutation({ op: 'remove', target: address.canonical }, namespace).ok, false);
  assert.equal(visits, 0);

  const direct = resolveAddress(address, namespace);
  assert.equal(direct.ok, true, JSON.stringify(direct.errors));
  assert.deepEqual(direct.bindings, []);
  assert.equal(visits, 2);
});

test('quoted rank spellings keep ordinary Resolve and ranked text validates before host access', () => {
  const child = { name: 'a"&last' };
  const root = { children: [child] };
  let rankReads = 0;
  const namespace = {
    root,
    get positionTraversal() { rankReads++; return { ordered: true, children: () => [] }; },
  };
  const literal = '$.[' + JSON.stringify(child.name) + ']';
  assert.strictEqual(resolveAddress(literal, namespace).bindings[0], child);
  assert.equal(resolveAddress('$.*&fromFirst(0)', namespace).errors[0].code, 'SANSA_POSITION_INVALID_RANK');
  assert.equal(resolveAddress('$.*&firstly', namespace).errors[0].code, 'SANSA_UNKNOWN_PROPERTY_SELECTOR');
  assert.equal(rankReads, 0);
  assert.equal(resolveAddress('$.*&first', { root }).errors[0].code, 'SANSA_RESOLVE_UNSUPPORTED_POSITION');
});

test('a fused filter and rank still reports a failure after finding a winner', () => {
  const namespace = catalog();
  const candidate = namespace.root.children[0].children[0].children[2];
  const scope = namespace.properties.scope;
  namespace.properties.scope = (binding, context) => binding === candidate ? 'outside' : scope(binding, context);
  for (const rank of ['&first', '&last', '&fromLast(2)']) {
    const result = resolvePositionalAddress(`$.catalog.*.*&tag("product")${rank}`, namespace);
    assert.deepEqual(result.bindings, []);
    assert.equal(result.errors[0].code, 'SANSA_RESOLVE_PROPERTY_SCOPE_VIOLATION');
    assert.equal(result.errors[0].selectorIndex, 3);
  }
});

test('direct rank admission stops at the first invalid selector', () => {
  const invalid = '$&bad' + '&no'.repeat(512) + '&first';
  const startsWith = String.prototype.startsWith;
  let suffixProbes = 0;
  let rootReads = 0;
  const namespace = { root() { rootReads++; return {}; } };
  try {
    String.prototype.startsWith = function (...args) {
      if (this === invalid && args[1] > 2) suffixProbes++;
      return Reflect.apply(startsWith, this, args);
    };
    assert.equal(resolveAddress(invalid, namespace).errors[0].code, 'SANSA_UNKNOWN_PROPERTY_SELECTOR');
  } finally {
    String.prototype.startsWith = startsWith;
  }
  assert.equal(suffixProbes, 0);

  const overlong = '$&first' + ' '.repeat(131072);
  const result = resolveAddress(overlong, namespace);
  assert.equal(result.errors[0].code, 'SANSA_PROPERTY_LIMIT_EXCEEDED');
  assert.equal(result.errors[0].limitKind, 'addressCodeUnits');
  assert.equal(rootReads, 0);
});

test('ranked properties admit Unicode pairs and charge before checking later invalid metadata', () => {
  const first = { text: '🧩' };
  const later = { text: '\ud800' };
  const children = [first];
  const root = {};
  const reads = [];
  const read = binding => {
    reads.push(binding);
    return binding.text;
  };
  const namespace = {
    root,
    positionTraversal: { ordered: true, children: () => children },
    properties: {
      scope: binding => binding === root ? 'root' : 'inside',
      key: read,
      nodeKind: () => 'NodeLiteral',
      nodeTag: read,
    },
  };
  for (const property of ['key', 'tag']) {
    const source = `$.*&${property}("🧩")&first`;
    children.length = 1;
    reads.length = 0;
    assert.equal(resolvePositionalAddress(source, namespace).bindings[0], first);
    assert.deepEqual(reads, [first]);

    children.push(later);
    reads.length = 0;
    const malformed = resolvePositionalAddress(source, namespace);
    assert.deepEqual(malformed.bindings, []);
    assert.equal(malformed.errors[0].code, 'SANSA_RESOLVE_INVALID_PROPERTY_METADATA');
    assert.deepEqual(reads, [first, later]);

    reads.length = 0;
    const limited = resolvePositionalAddress(source, namespace, { maxPropertyInspections: 1 });
    assert.deepEqual(limited.bindings, []);
    assert.deepEqual(limited.errors[0], {
      code: 'SANSA_RESOLVE_PROPERTY_LIMIT_EXCEEDED', message: 'Property resolution failed',
      property, selectorIndex: 1, budget: 'maxPropertyInspections', limit: 1, observed: 2,
    });
    assert.deepEqual(reads, [first]);
  }
});

test('a root filter charges its match and rank preserves cancellation checkpoints', () => {
  const namespace = {root: {}, positionTraversal: {ordered: true}, representationKindMatches: () => true};
  const source = '$%Widget&first';
  const exceeded = resolvePositionalAddress(source, namespace, {maxBindings: 0});
  assert.equal(exceeded.errors[0].code, 'SANSA_RESOLVE_BINDING_LIMIT_EXCEEDED');
  assert.equal(exceeded.errors[0].selectorIndex, 0);

  let checks = 0;
  const cancelled = resolvePositionalAddress(source, namespace, {shouldCancel: () => ++checks >= 13});
  assert.deepEqual(cancelled.bindings, []);
  assert.equal(cancelled.errors[0].code, 'SANSA_RESOLVE_POSITION_CANCELLED');
  assert.equal(cancelled.errors[0].selectorIndex, 1);
  assert.equal(checks, 13);
});

test('rank bounds and grouping grammar are checked before root lookup', () => {
  const namespace = { root() { assert.fail('invalid selector must not look up the root'); } };
  for (const source of ['$&fromFirst(0)', '$&fromLast(01)', '$&fromFirst(-2)', '$&fromLast(2.1)',
    '$&first()', '$&first&last', '$&first%node', '$.**&tag("absent")&last']) {
    assert.equal(resolvePositionalAddress(source, namespace).ok, false, source);
  }
  const options = {parse:{maxPositionIndex:8}};
  assert.equal(parsePositionalAddress('$&fromFirst(9)', options.parse).ok, true);
  const oversized = parsePositionalAddress('$&fromFirst(10)').address;
  for (const input of [oversized, oversized.canonical, '$&fromFirst('+'9'.repeat(500)+')']) {
    assert.equal(resolvePositionalAddress(input, namespace, options).errors[0].code, 'SANSA_POSITION_RANK_LIMIT_EXCEEDED');
  }
  const hostile = parsePositionalAddress('$&last').address;
  Object.defineProperty(hostile.steps[0], 'rank', { get() { assert.fail('AST accessor executed'); } });
  assert.equal(resolvePositionalAddress(hostile, namespace).ok, false);
  assert.equal(resolveAddress(hostile, namespace).ok, false);
});

test('explicit bounded member lookup is singleton and child scan preserves duplicate matches', () => {
  const children = [{name:'dup',address:'$[0]'}, {name:'dup',address:'$[1]'}];
  const root = {children};
  const bounded = {ordered:true, *children(binding){yield* binding.children;} };
  assert.deepEqual(addresses(resolvePositionalAddress('$.dup&fromFirst(2)', {root,positionTraversal:bounded})), ['$[1]']);
  assert.deepEqual(addresses(resolvePositionalAddress('$.dup&fromFirst(2)', {
    root, positionTraversal:{ordered:true, member:() => children[0]},
  })), []);
  assert.equal(resolveAddress('$.dup', {root}).errors[0].code,'SANSA_RESOLVE_EXACT_MULTIPLICITY_VIOLATION');
});

test('ordered traversal supports zero-based indexes, ranges and fresh groups after recursion', () => {
  const namespace = catalog();
  const n = namespace.root.children[0].children[0].children;
  n[0].index = 7;
  n[2].index = 0;
  assert.deepEqual(addresses(resolvePositionalAddress('$.catalog[0][0]&first', namespace)), ['$.catalog[0][2]']);
  assert.deepEqual(addresses(resolvePositionalAddress('$.catalog[0][0..1]&first', namespace)), ['$.catalog[0][1]']);
  assert.deepEqual(addresses(resolvePositionalAddress('$.catalog.**&tag("category").*&tag("product")&last', namespace)),
    ['$.catalog[0][2]','$.catalog[1][2]','$.catalog[0][2]']);
});

test('width does not weaken limits, cancellation or primary-error cleanup', () => {
  for (const width of [32, 96]) {
    for (const [options, code, offers] of [
      [{maxBindings:8}, 'SANSA_RESOLVE_BINDING_LIMIT_EXCEEDED',9],
      [{maxPositionCandidates:8}, 'SANSA_RESOLVE_POSITION_CANDIDATE_LIMIT_EXCEEDED',9],
      [{maxPositionBufferedBindings:9}, 'SANSA_RESOLVE_POSITION_BUFFER_LIMIT_EXCEEDED',9],
      [{maxPositionBufferedBindings:0}, 'SANSA_RESOLVE_POSITION_BUFFER_LIMIT_EXCEEDED',0],
      [{maxPositionGroups:1}, 'SANSA_RESOLVE_POSITION_GROUP_LIMIT_EXCEEDED',0],
      [{maxPositionCandidates:width+2}, 'SANSA_RESOLVE_POSITION_CANDIDATE_LIMIT_EXCEEDED',width],
      [{cancelAfter:8}, 'SANSA_RESOLVE_POSITION_CANCELLED',8],
    ]) {
      let yielded = 0, closed = 0, matched = 0;
      const {cancelAfter, ...limits} = options;
      const namespace = {
        root:{},
        representationKindMatches: () => { matched++; return true; },
        positionTraversal: {
          ordered:true,
          *children() {
            let exhausted = false;
            try {
              for (let i=0; i<width;i++) { yielded++; yield {i}; }
              exhausted = true;
            } finally {
              closed++;
              if (!exhausted) throw new Error('cleanup must not replace the primary error');
            }
          },
        },
      };
      const result = resolvePositionalAddress('$.*%StringLiteral&first', namespace,
        {...limits, shouldCancel: () => yielded === cancelAfter});
      assert.equal(result.errors[0].code, code, JSON.stringify(result));
      assert.deepEqual(result.bindings, []);
      assert.deepEqual([yielded, closed, matched], [offers, offers ? 1 : 0, offers === width ? 2 : 0]);
    }
  }
});

test('missing root, unsupported traversal and property cancellation preserve preflight order', () => {
  const missing = {get positionTraversal(){assert.fail('capability read before finding missing root');}};
  assert.equal(resolvePositionalAddress('$.*&last', missing).errors[0].code, 'SANSA_RESOLVE_MISSING_ROOT');
  const namespace = catalog();
  let opened = 0;
  const scan = namespace.positionTraversal.children;
  namespace.positionTraversal.children = binding => { opened++; return scan(binding); };
  assert.equal(resolvePositionalAddress('$.missing.^&last', namespace).errors[0].code, 'SANSA_RESOLVE_UNSUPPORTED_POSITION');
  assert.equal(opened, 0);
  let cancelled = false, kindCalls = 0;
  namespace.properties.scope = () => { cancelled = true; return 'inside'; };
  namespace.properties.nodeKind = () => { kindCalls++; return 'NodeLiteral'; };
  const result = resolvePositionalAddress('$.catalog&tag("catalog")&first', namespace, {shouldCancel:()=>cancelled});
  assert.equal(result.errors[0].code, 'SANSA_RESOLVE_POSITION_CANCELLED');
  assert.equal(kindCalls,0);
});

test('a checkpoint exception stays distinct from the same checked property fault', () => {
  const fault = { type: 'SansaPropertyAccessFault', kind: 'scopeViolation' };
  const first = {};
  const later = {};
  const input = '$.*&tag("item")&first';
  for (const fromCheckpoint of [false, true]) {
    const trace = [];
    let stop = false;
    const namespace = {
      root: {},
      positionTraversal: { ordered: true, children: () => [first, later] },
      properties: {
        scope(binding) {
          trace.push(['scope', binding]);
          if (binding === later) {
            if (!fromCheckpoint) throw fault;
            stop = true;
          }
          return 'inside';
        },
        nodeKind(binding) {
          trace.push(['kind', binding]);
          return 'NodeLiteral';
        },
        nodeTag(binding) {
          trace.push(['tag', binding]);
          return 'item';
        },
      },
    };
    const result = resolvePositionalAddress(input, namespace, { shouldCancel() {
      if (stop) throw fault;
      return false;
    } });
    assert.deepEqual(result.bindings, []);
    assert.equal(result.errors[0].selectorIndex, 1);
    assert.equal(result.errors[0].code, fromCheckpoint
      ? 'SANSA_RESOLVE_POSITION_ADAPTER_ERROR'
      : 'SANSA_RESOLVE_PROPERTY_SCOPE_VIOLATION');
    assert.deepEqual(trace, [['scope', first], ['kind', first], ['tag', first], ['scope', later]]);
  }
});

test('empty groups and repeated parents consume the cumulative group allowance', () => {
  const namespace = catalog();
  const catalogNode = namespace.root.children[0];
  const first = catalogNode.children[0];
  const empty = catalogNode.children[1];
  empty.children = [];
  const visited = [];
  const enumerate = namespace.positionTraversal.children;
  namespace.positionTraversal.children = function* (binding) {
    visited.push(binding.address);
    yield* enumerate(binding);
  };
  const source = '$.catalog.*.*&first';
  assert.deepEqual(addresses(resolvePositionalAddress(source, namespace)), [first.children[0].address, first.children[0].address]);
  visited.length = 0;
  const denied = resolvePositionalAddress(source, namespace, {maxPositionGroups:5});
  assert.deepEqual(denied.bindings, []);
  assert.deepEqual(denied.errors.map(({code, limit, observed}) => [code,limit,observed]),
    [['SANSA_RESOLVE_POSITION_GROUP_LIMIT_EXCEEDED',5,6]]);
  assert.deepEqual(visited, ['$', '$.catalog', '$.catalog[0]', '$.catalog[1]']);
});

test('recursive early failure closes every active iterator in reverse order', () => {
  const root = {address:'$'};
  const branch = {address:'$.branch'};
  const closed = [];
  const namespace = {
    root,
    positionTraversal:{
      ordered:true,
      *children(binding) {
        try {
          yield binding === root ? branch : {address:'$.branch.child'};
        } finally {
          closed.push(binding.address);
          if (binding === branch) throw new Error('inner cleanup failed');
        }
      },
    },
  };
  const result = resolvePositionalAddress('$.**.*&first', namespace, {maxBindings:1});
  assert.equal(result.errors[0].code, 'SANSA_RESOLVE_BINDING_LIMIT_EXCEEDED');
  assert.deepEqual(result.bindings, []);
  assert.deepEqual(closed, ['$.branch','$']);
});

test('reads each admitted iterator value once and leaves a denied offer unread', () => {
  const root = {};
  const binding = { address: '$[0]' };
  for (const limit of [0, 1]) {
    let advances = 0;
    let reads = 0;
    let closed = 0;
    const namespace = {
      root,
      positionTraversal: {
        ordered: true,
        children: () => ({
          [Symbol.iterator]: () => ({
            next() {
              if (++advances > 1) return { done: true };
              return {
                done: false,
                get value() {
                  assert.equal(++reads, 1);
                  return binding;
                },
              };
            },
            return() {
              closed++;
              return { done: true };
            },
          }),
        }),
      },
    };
    const result = resolvePositionalAddress('$.*&first', namespace, { maxPositionCandidates: limit });
    if (limit === 0) {
      assert.equal(result.errors[0].code, 'SANSA_RESOLVE_POSITION_CANDIDATE_LIMIT_EXCEEDED');
      assert.deepEqual([advances, reads, closed], [1, 0, 1]);
    } else {
      assert.equal(result.ok, true, JSON.stringify(result.errors));
      assert.equal(result.bindings[0], binding);
      assert.deepEqual([advances, reads, closed], [2, 1, 0]);
    }
  }
});

test('a direct-expansion consumer error closes the cursor once and wins over cleanup', () => {
  for (const [limits, code] of [
    [{ maxBindings: 0 }, 'SANSA_RESOLVE_BINDING_LIMIT_EXCEEDED'],
    [{ maxPositionBufferedBindings: 1 }, 'SANSA_RESOLVE_POSITION_BUFFER_LIMIT_EXCEEDED'],
  ]) {
    const trace = [];
    const cursor = {
      get next() {
        trace.push('next getter');
        return function () {
          assert.equal(this, cursor);
          trace.push('next call');
          return { get done() { trace.push('done'); return false; }, get value() { trace.push('value'); return {}; } };
        };
      },
      get return() {
        trace.push('return getter');
        return function () {
          assert.equal(this, cursor);
          trace.push('return call');
          throw new Error('cleanup failed');
        };
      },
    };
    const namespace = {
      root: {},
      positionTraversal: { ordered: true, children: () => ({ [Symbol.iterator]: () => cursor }) },
    };
    const result = resolvePositionalAddress('$.*&first', namespace, limits);
    assert.deepEqual(result.bindings, []);
    assert.equal(result.errors[0].code, code);
    assert.equal(result.errors[0].selectorIndex, 0);
    assert.deepEqual(trace, ['next getter', 'next call', 'done', 'value', 'return getter', 'return call']);
  }
});

test('validates positional options and checks cancellation before rank-free dispatch', () => {
  const binding = { address: '$[0]' };
  for (const input of ['$.*', parsePositionalAddress('$.*').address]) {
    let rootCalls = 0;
    let traversalCalls = 0;
    let cancelCalls = 0;
    const namespace = {
      root() { rootCalls++; return {}; },
      *children() { traversalCalls++; yield binding; },
      get positionTraversal() { assert.fail('ordinary traversal does not acquire the positional facet'); },
    };
    for (const [options, code] of [
      [{ maxPositionCandidates: -1 }, 'SANSA_RESOLVE_INVALID_POSITION_LIMIT'],
      [{ shouldCancel: false }, 'SANSA_RESOLVE_INVALID_POSITION_CANCELLATION'],
      [{ shouldCancel: () => { cancelCalls++; return true; } }, 'SANSA_RESOLVE_POSITION_CANCELLED'],
    ]) {
      const result = resolvePositionalAddress(input, namespace, options);
      assert.equal(result.errors?.[0]?.code, code);
      assert.deepEqual(result.bindings, []);
      assert.deepEqual([rootCalls, traversalCalls], [0, 0]);
    }
    assert.equal(cancelCalls, 1);
    const allowed = resolvePositionalAddress(input, namespace, { maxPositionCandidates: 0 });
    assert.equal(allowed.bindings[0], binding);
    assert.deepEqual([rootCalls, traversalCalls], [1, 1]);
  }
});

test('stops between filter metadata lookup and invocation', () => {
  for (const [filter, predicate, metadata] of [
    ['#Widget', 'semanticTypeMatches', 'semanticType'],
    ['%Widget', 'representationKindMatches', 'representationKind'],
  ]) {
    for (const hook of [predicate, metadata]) {
      let cancelled = false;
      let reads = 0;
      let calls = 0;
      const binding = {};
      const namespace = {
        root: {},
        positionTraversal: { ordered: true, children: () => [binding] },
        get [hook]() {
          reads++;
          cancelled = true;
          return () => { calls++; return hook === predicate ? true : 'Widget'; };
        },
      };
      const result = resolvePositionalAddress('$.*' + filter + '&first', namespace, { shouldCancel: () => cancelled });
      assert.equal(result.errors[0].code, 'SANSA_RESOLVE_POSITION_CANCELLED');
      assert.deepEqual(result.bindings, []);
      assert.deepEqual([reads, calls], [1, 0]);
    }

    let cancelled = false;
    const binding = {
      get [metadata]() { cancelled = true; return undefined; },
      get datatype() { assert.fail('type fallback read after cancellation'); },
      get kind() { assert.fail('kind fallback read after cancellation'); },
    };
    const namespace = { root: {}, positionTraversal: { ordered: true, children: () => [binding] } };
    const result = resolvePositionalAddress('$.*' + filter + '&first', namespace, { shouldCancel: () => cancelled });
    assert.equal(result.errors[0].code, 'SANSA_RESOLVE_POSITION_CANCELLED');
  }
});

test('rejects malformed positional AST qualifiers before resolving the root', () => {
  const root = {};
  const address = parsePositionalAddress('$&first').address;
  let rootReads = 0;
  const namespace = {
    root() { rootReads++; return root; },
    positionTraversal: { ordered: true },
  };
  for (const qualifierExpression of [false, 0, '']) {
    const input = { ...address, qualifierExpression };
    assert.throws(() => renderPositionalAddress(input), { code: 'SANSA_RESOLVE_INVALID_ADDRESS' });
    const result = resolvePositionalAddress(input, namespace);
    assert.equal(result.errors[0].code, 'SANSA_RESOLVE_INVALID_ADDRESS');
    assert.deepEqual(result.bindings, []);
  }
  assert.equal(rootReads, 0);
  for (const source of ['$&first', '$&first:Label']) {
    const parsed = parsePositionalAddress(source);
    assert.equal(renderPositionalAddress(parsed.address), source);
    assert.equal(resolvePositionalAddress(parsed.address, namespace).bindings[0], root);
  }
});

test('cancellation stops a member scan before its key fallback', () => {
  let cancelled = false;
  let closed = 0;
  let keyReads = 0;
  const namespace = {
    root: {},
    positionTraversal: {
      ordered: true,
      *children() {
        try {
          yield {
            get name() { cancelled = true; return undefined; },
            get key() { keyReads++; return 'item'; },
          };
        } finally {
          closed++;
        }
      },
    },
  };
  const result = resolvePositionalAddress('$.item&first', namespace, { shouldCancel: () => cancelled });
  assert.equal(result.errors[0].code, 'SANSA_RESOLVE_POSITION_CANCELLED');
  assert.deepEqual(result.bindings, []);
  assert.deepEqual([keyReads, closed], [0, 1]);
});

test('cancellation stops before using an iterator method or result', () => {
  const cases = [
    ['acquire', ['get iterator', 'close']],
    ['advance', ['get iterator', 'acquire', 'get next', 'close']],
    ['result', ['get iterator', 'acquire', 'get next', 'advance', 'close']],
  ];
  for (const [phase, expected] of cases) {
    let cancelled = false;
    const callbacks = [];
    const cursor = {
      get [Symbol.iterator]() {
        callbacks.push('get iterator');
        if (phase === 'acquire') cancelled = true;
        return () => { callbacks.push('acquire'); return cursor; };
      },
      get next() {
        callbacks.push('get next');
        if (phase === 'advance') cancelled = true;
        return () => {
          callbacks.push('advance');
          cancelled = true;
          return {
            get done() {
              callbacks.push('get done');
              throw new Error('Iterator result was read after cancellation');
            },
          };
        };
      },
      return() { callbacks.push('close'); return { done: true }; },
    };
    const namespace = { root: {}, positionTraversal: { ordered: true, children: () => cursor } };
    const result = resolvePositionalAddress('$.*&first', namespace, { shouldCancel: () => cancelled });
    assert.equal(result.errors[0].code, 'SANSA_RESOLVE_POSITION_CANCELLED');
    assert.deepEqual(result.bindings, []);
    assert.deepEqual(callbacks, expected);
  }
});

test('cancellation stops property capability preparation before dependent lookups', () => {
  for (const phase of ['properties', 'scope']) {
    let cancelled = false;
    const accesses = [];
    const properties = {
      get scope() {
        accesses.push('scope');
        cancelled = true;
        return () => 'inside';
      },
      get nodeKind() {
        accesses.push('node kind');
        return () => 'NodeLiteral';
      },
      get nodeTag() {
        accesses.push('node tag');
        return () => 'item';
      },
    };
    const namespace = {
      root: {},
      positionTraversal: { ordered: true, children: () => [] },
      get properties() {
        accesses.push('properties');
        if (phase === 'properties') cancelled = true;
        return properties;
      },
    };
    const result = resolvePositionalAddress('$.*&tag("item")&first', namespace,
      { shouldCancel: () => cancelled });
    assert.equal(result.errors[0].code, 'SANSA_RESOLVE_POSITION_CANCELLED');
    assert.deepEqual(result.bindings, []);
    assert.deepEqual(accesses, phase === 'properties' ? ['properties'] : ['properties', 'scope']);
  }
});

test('cancellation stops between namespace capability lookup and use', () => {
  for (const phase of ['root', 'traversal']) {
    let cancelled = false;
    const accesses = [];
    const namespace = {
      get root() {
        accesses.push('root getter');
        if (phase === 'root') cancelled = true;
        return () => { accesses.push('root callback'); return {}; };
      },
      get positionTraversal() {
        accesses.push('traversal getter');
        cancelled = true;
        return {
          get ordered() { accesses.push('ordered getter'); return true; },
        };
      },
    };
    const result = resolvePositionalAddress('$.*&first', namespace, { shouldCancel: () => cancelled });
    assert.equal(result.errors[0].code, 'SANSA_RESOLVE_POSITION_CANCELLED');
    assert.deepEqual(result.bindings, []);
    assert.deepEqual(accesses, phase === 'root' ?
      ['root getter'] : ['root getter', 'root callback', 'traversal getter']);
  }
});

test('contextual root cancellation stops before a namespace fallback', () => {
  let cancelled = false;
  let fallbackReads = 0;
  const options = {
    get contextualRoot() { cancelled = true; return undefined; },
    shouldCancel: () => cancelled,
  };
  const namespace = {
    get contextualRoot() {
      fallbackReads++;
      throw new Error('Contextual root fallback was read after cancellation');
    },
    positionTraversal: { ordered: true },
  };
  const result = resolvePositionalAddress('?&first', namespace, options);
  assert.equal(result.errors[0].code, 'SANSA_RESOLVE_POSITION_CANCELLED');
  assert.deepEqual(result.bindings, []);
  assert.equal(fallbackReads, 0);
});

test('invokes host functions without reading callable metadata or helpers', () => {
  const root = {};
  const child = {};
  const properties = {};
  const positionTraversal = { ordered: true };
  let observerReads = 0;
  const member = function (parent, name) {
    assert.equal(this, positionTraversal);
    assert.equal(parent, root);
    assert.equal(name, 'item');
    return child;
  };
  const scope = function (binding) {
    assert.equal(this, properties);
    assert.equal(binding, child);
    return 'inside';
  };
  for (const [callback, key] of [[member, 'bind'], [member, 'length'], [member, 'name'], [scope, 'call']]) {
    Object.defineProperty(callback, key, {
      get() {
        observerReads++;
        throw new Error('Host call should use the callable itself');
      },
    });
  }
  positionTraversal.member = member;
  Object.assign(properties, { scope, key: () => 'item' });
  const result = resolvePositionalAddress('$.item&key("item")&first', { root, positionTraversal, properties });
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.equal(result.bindings[0], child);
  assert.equal(observerReads, 0);
});
