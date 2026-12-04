import { PropertyAddressError } from './property-address.js';
import { createPropertyMatcher, DEFAULT_PROPERTY_INSPECTIONS, prepareProperties, propertyContext, validPropertyLimit } from './property-resolve.js';

const candidateLimits = {
  maxPositionCandidates: 10_000,
  maxPositionGroups: 1_000,
  maxPositionBufferedBindings: 8_192,
};
const maximumRank = 1_000_000;
const filters = new Set(['propertyFilter', 'semanticTypeFilter', 'representationKindFilter']);
const navigation = new Set(['member', 'position', 'positionRange', 'directExpansion', 'descendantExpansion']);

export function localRankText(direction, rank, maxIndex) {
  if (!['first', 'last'].includes(direction) || !Number.isSafeInteger(rank) || rank < 1) {
    throw new PropertyAddressError('Expected a positive local rank and valid direction', 'SANSA_POSITION_INVALID_RANK');
  }
  if (rank > maximumRank || rank - 1 > maxIndex) {
    throw new PropertyAddressError('Local rank exceeds the configured ceiling', 'SANSA_POSITION_RANK_LIMIT_EXCEEDED');
  }
  if (rank === 1) return '&' + direction;
  return (direction === 'first' ? '&fromFirst(' : '&fromLast(') + rank + ')';
}

export function validateLocalRanks(steps, offsets) {
  let ranked = false;
  let recursive = false;
  for (const [index, step] of steps.entries()) {
    if (step.type === 'localRank') {
      if (ranked || recursive) throw new PropertyAddressError(
        'A local group admits one rank and cannot rank a direct recursive expansion', 'SANSA_POSITION_INVALID_COMBINATION', { index: offsets[index] });
      ranked = true;
    } else if (filters.has(step.type)) {
      if (ranked) throw new PropertyAddressError(
        'Filters must precede the local rank', 'SANSA_POSITION_INVALID_COMBINATION', { index: offsets[index] });
    } else {
      ranked = false;
      recursive = step.type === 'descendantExpansion';
    }
  }
}

class PositionFailure {
  constructor(code, message, index, details = {}) {
    this.diagnostic = { code, message, ...(index === undefined ? {} : { selectorIndex: index }), ...details };
  }
}

class Accounting {
  constructor(limits, options) {
    this.limits = limits;
    this.cancel = options.shouldCancel;
    this.bindingLimit = options.maxBindings;
    this.candidates = 0;
    this.groups = 0;
    this.retained = 0;
    this.index = undefined;
  }

  checkpoint() {
    if (this.cancel?.()) this.fail('SANSA_RESOLVE_POSITION_CANCELLED', 'Positional Resolve was cancelled');
  }

  fail(code, message, details) {
    throw new PositionFailure(code, message, this.index, details);
  }

  group() {
    this.checkpoint();
    this.enforce('maxPositionGroups', 'GROUP', ++this.groups);
  }

  inspect() {
    this.checkpoint();
    this.enforce('maxPositionCandidates', 'CANDIDATE', ++this.candidates);
  }

  retain() {
    this.enforce('maxPositionBufferedBindings', 'BUFFER', ++this.retained);
  }

  enforce(budget, kind, observed) {
    const limit = this.limits[budget];
    if (observed > limit) this.fail('SANSA_RESOLVE_POSITION_' + kind + '_LIMIT_EXCEEDED',
      'Positional Resolve limit exceeded', { budget, limit, observed });
  }

  checkBindings(observed) {
    if (observed > this.bindingLimit) this.fail('SANSA_RESOLVE_BINDING_LIMIT_EXCEEDED',
      'Resolve produced more than ' + this.bindingLimit + ' bindings', { budget: 'maxBindings', limit: this.bindingLimit, observed });
  }
}

function resolutionFailure(error) {
  return { ok: false, bindings: [], errors: [error] };
}

function prepareTraversal(namespace, steps, state) {
  const unsupported = steps.findIndex(step => !navigation.has(step.type) && !filters.has(step.type) && step.type !== 'localRank');
  if (unsupported !== -1) {
    state.index = unsupported;
    state.fail('SANSA_RESOLVE_UNSUPPORTED_POSITION', 'The pilot does not admit this navigation selector');
  }

  const facet = namespace.positionTraversal;
  state.checkpoint();
  const ordered = facet?.ordered;
  state.checkpoint();
  if (ordered !== true) state.fail(
    'SANSA_RESOLVE_UNSUPPORTED_POSITION', 'Positional Resolve requires an ordered bounded traversal facet');
  const hooks = {};
  const snapshot = key => {
    state.checkpoint();
    const method = facet[key];
    state.checkpoint();
    if (typeof method === 'function') hooks[key] = (...args) => Reflect.apply(method, facet, args);
  };
  const uses = type => steps.some(step => step.type === type);
  if (uses('member')) {
    snapshot('member');
    if (!hooks.member) snapshot('name');
  }
  if (uses('position')) snapshot('position');
  if ((uses('position') && !hooks.position) || uses('positionRange')) snapshot('index');
  const requiresChildren = steps.findIndex(step => navigation.has(step.type)
    && !(step.type === 'member' && hooks.member) && !(step.type === 'position' && hooks.position));
  if (requiresChildren !== -1) {
    snapshot('children');
    if (!hooks.children) {
      state.index = requiresChildren;
      state.fail('SANSA_RESOLVE_UNSUPPORTED_POSITION', 'The namespace does not supply bounded child traversal');
    }
  }
  return hooks;
}

function* boundedChildren(binding, hooks, state, visit) {
  state.checkpoint();
  const iterable = hooks.children(binding);
  let cursor;
  let done = false;
  let failed = false;
  try {
    state.checkpoint();
    const acquire = iterable[Symbol.iterator];
    state.checkpoint();
    cursor = Reflect.apply(acquire, iterable, []);
    state.checkpoint();
    const advance = cursor.next;
    for (;;) {
      state.checkpoint();
      const next = Reflect.apply(advance, cursor, []);
      state.checkpoint();
      if (next.done) done = true;
      state.checkpoint();
      if (done) return;
      state.inspect();
      const candidate = next.value;
      state.checkpoint();
      if (!candidate || typeof candidate !== 'object') {
        state.fail('SANSA_RESOLVE_POSITION_ADAPTER_ERROR', 'Expected an opaque binding object');
      }
      if (visit) visit(candidate);
      else yield candidate;
    }
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    if (!done) {
      try {
        const pending = cursor ?? iterable;
        pending.return?.();
      } catch (error) {
        if (!failed) throw error;
      }
    }
  }
}

function* boundedDescendants(binding, hooks, state) {
  const stack = [];
  function open(parent) {
    state.retain();
    stack.push(boundedChildren(parent, hooks, state));
  }
  let failed = false;
  open(binding);
  try {
    while (stack.length) {
      const next = stack.at(-1).next();
      if (next.done) {
        stack.pop();
        state.retained--;
      } else {
        yield next.value;
        open(next.value);
      }
    }
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    let cleanupFailed = false;
    while (stack.length) {
      try {
        stack.pop().return();
      } catch {
        cleanupFailed = true;
      } finally {
        state.retained--;
      }
    }
    if (cleanupFailed && !failed) state.fail('SANSA_RESOLVE_POSITION_ADAPTER_ERROR', 'Positional traversal cleanup failed');
  }
}

function* navigate(binding, step, hooks, state) {
  const type = step.type;
  if (type === 'descendantExpansion') {
    yield* boundedDescendants(binding, hooks, state);
    return;
  }
  const lookup = type === 'member' ? hooks.member : type === 'position' ? hooks.position : undefined;
  if (lookup) {
    state.checkpoint();
    const selected = lookup(binding, type === 'member' ? step.name : step.index);
    state.checkpoint();
    if (selected !== undefined && selected !== null) {
      state.inspect();
      if (typeof selected !== 'object') state.fail('SANSA_RESOLVE_POSITION_ADAPTER_ERROR', 'Expected an opaque binding object');
      yield selected;
    }
    return;
  }

  const lower = step.start ?? 0;
  const upper = step.end ?? Number.POSITIVE_INFINITY;
  if (type === 'positionRange' && lower > upper) return;
  let ordinal = 0;
  let fallback;
  try {
    for (const child of boundedChildren(binding, hooks, state)) {
      state.checkpoint();
      if (type === 'member') {
        let name = hooks.name ? hooks.name(child) : child.name;
        if (!hooks.name && name == null) {
          state.checkpoint();
          name = child.key;
        }
        if (name === step.name) yield child;
      } else {
        const explicit = hooks.index ? hooks.index(child) : child.index;
        if (type === 'positionRange') {
          const index = Number.isInteger(explicit) ? explicit : ordinal;
          if (index >= lower && index <= upper) yield child;
        } else if (explicit === step.index) {
          yield child;
          return;
        } else if (ordinal === step.index) {
          state.retain();
          fallback = child;
        }
      }
      ordinal++;
    }
    if (fallback !== undefined) yield fallback;
  } finally {
    if (fallback !== undefined) state.retained--;
  }
}

function groupStage(bindings, step, hooks, state) {
  const next = [];
  const ends = [];
  const retainCandidate = candidate => {
    state.checkpoint();
    state.checkBindings(next.length + 1);
    state.retain();
    next.push(candidate);
  };
  for (const binding of bindings) {
    state.group();
    if (step.type === 'directExpansion') {
      // The visitor drains the cursor in one resume and uses the same cleanup path.
      boundedChildren(binding, hooks, state, retainCandidate).next();
    } else {
      for (const candidate of navigate(binding, step, hooks, state)) retainCandidate(candidate);
    }
    ends.push(next.length);
  }
  state.retained -= bindings.length;
  return { bindings: next, ends };
}

function compactStage(bindings, ends, step, matches, state) {
  let start = 0;
  let written = 0;
  for (let group = 0; group < ends.length; group++) {
    const end = ends[group];
    if (step.type === 'localRank') {
      state.checkpoint();
      const index = step.direction === 'first' ? start + step.rank - 1 : end - step.rank;
      if (index >= start && index < end) {
        state.checkBindings(written + 1);
        bindings[written++] = bindings[index];
      }
    } else {
      for (let index = start; index < end; index++) {
        state.inspect();
        if (matches(bindings[index])) {
          state.checkpoint();
          state.checkBindings(written + 1);
          bindings[written++] = bindings[index];
        }
      }
    }
    start = end;
    ends[group] = written;
  }
  state.retained -= bindings.length - written;
  bindings.length = written;
}

// The final filter still visits and charges every candidate before the rank
// can succeed. Reuse each consumed group prefix as a ring for a back rank.
function compactFilterAndRank(bindings, ends, rank, matches, state) {
  const fromLast = rank.direction === 'last';
  let start = 0;
  let written = 0;
  let matched = 0;
  for (let group = 0; group < ends.length; group++) {
    const end = ends[group];
    let groupMatches = 0;
    let slot = 0;
    let winner;
    for (let index = start; index < end; index++) {
      state.inspect();
      const binding = bindings[index];
      if (!matches(binding)) continue;
      state.checkBindings(++matched);
      groupMatches++;
      if (fromLast) {
        bindings[start + slot] = binding;
        if (++slot === rank.rank) slot = 0;
      } else if (groupMatches === rank.rank) {
        winner = binding;
      }
    }
    if (fromLast && groupMatches >= rank.rank) winner = bindings[start + slot];
    if (winner !== undefined) bindings[written++] = winner;
    ends[group] = written;
    start = end;
  }
  state.retained -= bindings.length - written;
  bindings.length = written;
}

export function resolveLocalPositions(address, namespace, options, helpers) {
  const ranked = address.steps.some(step => step.type === 'localRank');
  const limits = {};
  for (const [key, fallback] of Object.entries(candidateLimits)) {
    const value = options[key] === undefined ? fallback : options[key];
    if (!validPropertyLimit(value)) return resolutionFailure({
      code: 'SANSA_RESOLVE_INVALID_POSITION_LIMIT', message: 'Invalid positional Resolve allowance', budget: key,
    });
    limits[key] = value;
  }
  let propertyLimit;
  if (ranked) {
    if (options.maxBindings !== undefined && (!Number.isSafeInteger(options.maxBindings) || options.maxBindings < 0)) {
      return resolutionFailure({ code: 'SANSA_RESOLVE_INVALID_BINDING_LIMIT', message: 'Invalid binding limit' });
    }
    propertyLimit = options.maxPropertyInspections === undefined ? DEFAULT_PROPERTY_INSPECTIONS : options.maxPropertyInspections;
    if (!validPropertyLimit(propertyLimit)) {
      return resolutionFailure({ code: 'SANSA_RESOLVE_INVALID_PROPERTY_LIMIT', message: 'Invalid property inspection limit' });
    }
  }
  if (options.shouldCancel !== undefined && typeof options.shouldCancel !== 'function') {
    return resolutionFailure({ code: 'SANSA_RESOLVE_INVALID_POSITION_CANCELLATION', message: 'Expected a cancellation callback' });
  }
  const state = new Accounting(limits, options);
  try {
    state.checkpoint();
    if (ranked) return resolveRankedAddress(address, namespace, options, helpers, state, propertyLimit);
  } catch (error) {
    if (error instanceof PositionFailure) return resolutionFailure(error.diagnostic);
    return resolutionFailure({
      code: 'SANSA_RESOLVE_POSITION_ADAPTER_ERROR', message: 'Positional Resolve host callback failed',
      ...(state.index === undefined ? {} : { selectorIndex: state.index }),
    });
  }
  return helpers.resolveOrdinary();
}

function resolveRankedAddress(address, namespace, options, helpers, state, propertyLimit) {
  const checkpoint = state.cancel === undefined ? undefined : () => state.checkpoint();
  const root = helpers.resolveRoot(address.root, namespace, options, checkpoint);
  if (!root.ok) return resolutionFailure(root.error);
  state.checkpoint();
  const hooks = prepareTraversal(namespace, address.steps, state);
  state.checkpoint();
  const properties = address.steps.some(step => step.type === 'propertyFilter')
    ? prepareProperties(namespace, address.steps, checkpoint) : null;
  if (properties?.error) return resolutionFailure(properties.error);
  state.group();
  state.retain();
  const context = propertyContext(root.binding, root.binding);
  const propertyBudget = { inspected: 0, limit: propertyLimit };
  let bindings = [root.binding];
  let ends = [1];
  for (let index = 0; index < address.steps.length; index++) {
    const step = address.steps[index];
    state.index = index;
    state.checkpoint();
    if (navigation.has(step.type)) {
      ({ bindings, ends } = groupStage(bindings, step, hooks, state));
    } else {
      let matches;
      if (step.type === 'propertyFilter') {
        const matchProperty = createPropertyMatcher(context, properties, step, index, propertyBudget, checkpoint);
        matches = binding => {
          const result = matchProperty(binding);
          if (typeof result !== 'boolean') throw new PositionFailure(result.code, result.message, index, result);
          return result;
        };
      } else if (step.type === 'semanticTypeFilter') {
        matches = binding => helpers.matchesSemanticType(namespace, binding, step.name, checkpoint);
      } else if (step.type === 'representationKindFilter') {
        matches = binding => helpers.matchesRepresentationKind(namespace, binding, step.name, checkpoint);
      }
      const rank = address.steps[index + 1];
      // Keep the original cancellation checkpoints for a host callback.
      if (state.cancel === undefined && filters.has(step.type) && rank?.type === 'localRank') {
        compactFilterAndRank(bindings, ends, rank, matches, state);
        index++;
      } else {
        compactStage(bindings, ends, step, matches, state);
      }
    }
    if (bindings.length === 0) break;
  }
  state.checkpoint();
  return { ok: true, bindings, diagnostics: [] };
}
