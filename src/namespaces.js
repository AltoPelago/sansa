// Experimental read-only provider boundary. Policy and source pins belong to the host.
import { localViews } from './semantic-collections.js';
import { parseAddress } from './index.js';

const failures = new Set(['unsupported', 'incompatible', 'unavailable', 'denied',
  'invalid-mapping', 'exhausted', 'cancelled']);
const supported = new Set(['resolve', 'query', 'structural-identity', 'parent',
  'attributes', 'local-space', 'follow', 'graph-step']);
const hooks = new Map([['structural-identity', 'identity'], ['parent', 'parent'],
  ['attributes', 'attributeSpace'], ['local-space', 'localSpace']]);

export class NamespaceFault extends Error {
  constructor(code) {
    super(code);
    this.name = 'NamespaceFault';
    this.code = code;
  }
}

function requireView(condition, code = 'incompatible') {
  if (!condition) throw new NamespaceFault(code);
}

function text(value) {
  requireView(typeof value === 'string' && value.length > 0);
  return value;
}

function references(record) {
  requireView(record && typeof record === 'object' && !Array.isArray(record));
  return Object.freeze(Object.fromEntries(Object.keys(record).sort().map(key => [key, text(record[key])])));
}

// Copy the selection before awaiting a provider. Map insertion order has no meaning here.
function selection({ definition, exposureRef, root, mounts, profiles }) {
  requireView(root.kind === 'fresh' || root.kind === 'scoped');
  return Object.freeze({
    definition: Object.freeze({ id: text(definition.id), version: text(definition.version) }),
    exposureRef: text(exposureRef),
    root: Object.freeze(root.kind === 'fresh' ? { kind: 'fresh' }
      : { kind: 'scoped', bindingRef: text(root.bindingRef) }),
    mounts: references(mounts),
    profiles: references(profiles),
  });
}

function capabilities(list) {
  requireView(Array.isArray(list) && list.every(key => supported.has(key)), 'unsupported');
  return Object.freeze([...new Set(list)]);
}

function scopeOf(scope) {
  return Object.freeze({ namespaceId: text(scope.namespaceId), snapshotId: text(scope.snapshotId),
    selection: selection(scope.selection) });
}

function validate(request, raw) {
  requireView(raw.sourcePin === request.sourcePin);
  requireView(raw.assurance === request.assurance, 'unsupported');
  const scope = scopeOf(raw.scope);
  requireView(JSON.stringify(scope.selection) === JSON.stringify(request.selection));
  const offered = capabilities(raw.capabilities);
  requireView(request.required.every(key => offered.includes(key)), 'unsupported');
  for (const key of offered) {
    if (hooks.has(key)) requireView(typeof raw.namespace[hooks.get(key)] === 'function', 'unsupported');
  }
  return { scope, capabilities: offered, assurance: request.assurance, sourcePin: request.sourcePin };
}

// Preserve optional hooks: Resolve distinguishes an absent hook from a lookup miss.
function readAdapter(source, check, active, selection) {
  const root = check(typeof source.root === 'function' ? source.root() : source.root);
  if (selection.root.kind === 'fresh') requireView(root.address === '$', 'invalid-mapping');
  const context = source.contextualRoot === undefined ? undefined : check(source.contextualRoot);
  const namespace = {
    get root() { active(); return root; },
    get contextualRoot() { active(); return context; },
    *children(binding) {
      check(binding);
      const children = source.children ? source.children(binding) : binding.children;
      for (const child of children ?? []) {
        yield check(child);
        active();
      }
    },
  };
  for (const key of ['member', 'position', 'parent', 'localSpace', 'attributeSpace']) {
    if (typeof source[key] !== 'function') continue;
    namespace[key] = (binding, ...args) => {
      check(binding);
      if (key === 'parent' && binding === root) return undefined;
      if (key === 'localSpace' && !Object.hasOwn(selection.mounts, args[0])) return undefined;
      const result = source[key](binding, ...args);
      return result == null ? result : check(result);
    };
  }
  for (const key of ['identity', 'name', 'index', 'semanticType', 'representationKind', 'value',
    'nullReason', 'numericLexeme', 'radixBase', 'radixScale', 'semanticTypeMatches',
    'representationKindMatches', 'structurallyEqual']) {
    if (typeof source[key] !== 'function') continue;
    namespace[key] = (binding, ...args) => {
      check(binding);
      if (key === 'structurallyEqual') check(args[0]);
      return source[key](binding, ...args);
    };
  }
  if (source.properties) {
    const properties = {};
    for (const key of ['scope', 'key', 'nodeKind', 'nodeTag']) {
      if (typeof source.properties[key] !== 'function') continue;
      properties[key] = (binding, context) => {
        check(binding);
        check(context.scopeRoot);
        check(context.evaluationRoot);
        return source.properties[key](binding, context);
      };
    }
    namespace.properties = Object.freeze(properties);
  }
  return Object.freeze(namespace);
}

function wrap(raw, request, execution) {
  const metadata = validate(request, raw);
  let closing;
  const locations = new WeakMap();
  const byId = new Map();
  const byAddress = new Map();
  function active() {
    requireView(!closing, 'unavailable');
    execution.checkActive();
  }
  function location(binding) {
    active();
    const known = locations.get(binding);
    if (known) {
      requireView(binding.address === known.canonicalAddress, 'invalid-mapping');
      return known;
    }
    // Only the provider knows which actual handles belong to its snapshot.
    const entry = raw.location(binding);
    requireView(entry && typeof entry.bindingId === 'string' && entry.bindingId.length > 0,
      'invalid-mapping');
    const { bindingId, canonicalAddress } = entry;
    requireView(typeof canonicalAddress === 'string' && canonicalAddress === binding.address &&
      canonicalAddress.startsWith('$'), 'invalid-mapping');
    const parsed = parseAddress(canonicalAddress);
    requireView(parsed.ok && parsed.address.isExact && !parsed.address.qualifierExpression &&
      parsed.address.canonical === canonicalAddress, 'invalid-mapping');
    requireView(!byId.has(bindingId) || byId.get(bindingId) === canonicalAddress, 'invalid-mapping');
    requireView(!byAddress.has(canonicalAddress) || byAddress.get(canonicalAddress) === bindingId, 'invalid-mapping');
    byId.set(bindingId, canonicalAddress);
    byAddress.set(canonicalAddress, bindingId);
    const result = Object.freeze({ bindingId, canonicalAddress });
    locations.set(binding, result);
    return result;
  }
  const namespace = readAdapter(raw.namespace, binding => {
    location(binding);
    return binding;
  }, active, metadata.scope.selection);
  return Object.freeze({
    ...metadata, namespace, location,
    close() {
      closing ??= Promise.resolve().then(() => {
        byId.clear();
        byAddress.clear();
        return raw.close();
      });
      return closing;
    },
  });
}

async function acquire(provider, input, execution) {
  let raw;
  try {
    execution.checkActive();
    requireView(input.assurance === 'ordinary' || input.assurance === 'authorised', 'unsupported');
    const request = Object.freeze({
      selection: selection(input.selection), sourcePin: text(input.sourcePin),
      required: capabilities(input.required), assurance: input.assurance,
    });
    const result = await provider.open(request, execution);
    if (result.ok) raw = result.view;
    execution.checkActive();
    if (!result.ok) return { ok: false, code: failures.has(result.code) ? result.code : 'unavailable' };
    const view = wrap(raw, request, execution);
    execution.checkActive();
    return { ok: true, view };
  } catch (error) {
    if (raw) {
      try { await raw.close(); }
      catch { return { ok: false, code: 'unavailable' }; }
    }
    return { ok: false, code: error instanceof NamespaceFault && failures.has(error.code)
      ? error.code : 'unavailable' };
  }
}

const preparedProviders = new WeakSet();

export function createNamespace({ scope, capabilities: offered, namespace, location }) {
  const fixed = scopeOf(scope);
  const available = capabilities(offered);
  const adapter = {
    open() {
      return { ok: true, view: {
        sourcePin: fixed.snapshotId, scope: fixed, assurance: 'ordinary',
        capabilities: available, namespace, location, async close() {},
      } };
    },
  };
  const provider = Object.freeze({
    open: (request, execution) => acquire(adapter, request, execution),
  });
  preparedProviders.add(provider);
  return provider;
}

export function openView(provider, request, execution) {
  if (preparedProviders.has(provider)) return provider.open(request, execution);
  return acquire(provider, request, execution);
}

// Prepared, ordinary snapshots only. Never supply fallback execution to a
// provider supplied by the caller. A single view owns the entire allowance.
export function openLocalView(prepared, { maxChecks = 100_000 } = {}) {
  if (!Number.isSafeInteger(maxChecks) || maxChecks < 0) throw new RangeError('Invalid maxChecks');
  const { scope, capabilities, namespace, location } = prepared;
  const provider = createNamespace({ scope, capabilities, namespace, location });
  return openView(provider, {
    selection: scope.selection, sourcePin: scope.snapshotId, required: capabilities, assurance: 'ordinary',
  }, {
    schedule: 'prepared',
    checkActive() {
      requireView(maxChecks > 0, 'exhausted');
      maxChecks--;
    },
    charge() { throw new NamespaceFault('unsupported'); },
  }).then(result => {
    if (result.ok) localViews.add(result.view);
    return result;
  });
}
