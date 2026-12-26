import { parseAddress, radixScaleOf } from './index.js';

export function buildNamespaceFromPortableRecords(records, { revised = false } = {}) {
  const root = {
    address: '$',
    representationKind: 'object',
    children: [],
  };
  const bodyRecords = records.filter((record) => typeof record.path === 'string');
  const byAddress = new Map([['$', root]]);
  const parsedByAddress = new Map();
  const parents = new Map([[root, null]]);

  for (const record of bodyRecords) {
    const parsed = parseAddress(record.path);
    if (!parsed.ok || !parsed.address.isExact) {
      const message = parsed.ok
        ? `Portable AES path is not exact: ${record.path}`
        : parsed.errors[0]?.message ?? `Invalid portable AES path: ${record.path}`;
      throw new Error(message);
    }
    const selectors = parsed.address.selectors;
    const final = selectors[selectors.length - 1];
    if (!final || !['member', 'position'].includes(final.type)) {
      throw new Error(`Portable AES event path must end in a member or index: ${record.path}`);
    }

    byAddress.set(record.path, portableBinding(record, final, revised));
    parsedByAddress.set(record.path, parsed.address);
  }

  for (const record of bodyRecords) {
    const binding = byAddress.get(record.path);
    const address = parsedByAddress.get(record.path);
    let currentAddress = '$';
    let parent = root;

    for (const selector of address.selectors.slice(0, -1)) {
      if (revised && selector.type === 'localSpace' && parent === root && selector.name === 'aeon') {
        if (!root.localSpaces) {
          const aeon = { address: '$.<"aeon">', representationKind: 'ObjectNode', children: [] };
          root.localSpaces = { __proto__: null, aeon };
        }
        parent = root.localSpaces.aeon;
        currentAddress = parent.address;
        continue;
      }
      if (selector.type === 'attributeSpace') {
        const spaceAddress = `${currentAddress}.@`;
        let space = byAddress.get(spaceAddress);
        if (!space) {
          space = {
            address: spaceAddress,
            representationKind: 'attributeSpace',
            children: [],
          };
          byAddress.set(spaceAddress, space);
          parents.set(space, parent);
          parent.attributeSpace = space;
        }
        currentAddress = spaceAddress;
        parent = space;
        continue;
      }

      currentAddress = selector.type === 'member'
        ? appendMember(currentAddress, selector.name)
        : `${currentAddress}[${selector.index}]`;
      const nextParent = byAddress.get(currentAddress);
      if (!nextParent) {
        throw new Error(`Portable AES path '${record.path}' has no parent binding '${currentAddress}'.`);
      }
      parent = nextParent;
    }

    parent.children.push(binding);
    parents.set(binding, parent);
  }

  return {
    root,
    // Portable record.identity is declared structural metadata. JSON fixture
    // identity fields remain opaque and do not acquire this capability.
    identity: (binding) => binding.identity,
    children: (binding) => binding.children ?? [],
    attributeSpace: (binding) => binding.attributeSpace,
    isNamespaceRoot: binding => binding !== undefined && binding === root.localSpaces?.aeon,
    localSpace: (binding, name) => binding.localSpaces && Object.hasOwn(binding.localSpaces, name)
      ? binding.localSpaces[name] : undefined,
    parent: (binding) => parents.get(binding) ?? binding.parent,
    representationKindMatches: (binding, expected) => {
      const actual = binding.representationKind;
      return actual === expected
        || lowerFirst(actual) === expected
        || portableRepresentationAlias(actual) === expected;
    },
  };
}

function portableBinding(record, finalSelector, revised) {
  const semanticType = typeof record.datatype === 'string'
    ? record.datatype
    : revised ? undefined : portableSemanticType(record.kind);
  const binding = {
    address: record.path,
    children: [],
    representationKind: record.kind,
    ...(finalSelector.type === 'member' ? { name: finalSelector.name } : { index: finalSelector.index }),
    ...(typeof record.identity === 'string' ? { identity: record.identity } : {}),
    ...(semanticType === undefined ? {} : { semanticType }),
    ...(typeof record.datatype === 'string' ? { datatype: record.datatype } : {}),
    ...(Array.isArray(record.generics) ? { generics: record.generics } : {}),
    ...(Array.isArray(record.clarifiers) ? { clarifiers: record.clarifiers } : {}),
    ...(typeof record.origin === 'string' ? { origin: record.origin } : {}),
    ...(typeof record.span === 'string' ? { span: record.span } : {}),
  };
  const scalarKind = portableScalarKind(record.kind);
  if (scalarKind !== undefined) binding.scalarKind = scalarKind;
  if (record.kind === 'NumberLiteral' && typeof record.value === 'string') {
    binding.numericLexeme = record.value;
  }
  const radixBase = radixBaseFromPortableRecord(record);
  if (radixBase !== undefined) binding.radixBase = radixBase;
  if (record.kind === 'RadixLiteral' && typeof record.value === 'string') {
    const radixScale = radixScaleOf(record.value, radixBase);
    if (radixScale !== null) binding.radixScale = radixScale;
  }
  const scalar = scalarFromPortableRecord(record);
  if (scalar.ok) binding.value = scalar.value;
  if (record.kind === 'NullLiteral') binding.nullReason = record.value;
  if (record.kind === 'NodeLiteral' && typeof record.tag === 'string') {
    binding.nodeTag = record.tag;
  }
  return binding;
}

function portableSemanticType(kind) {
  switch (kind) {
    case 'StringLiteral': return 'string';
    case 'NumberLiteral': return 'number';
    case 'InfinityLiteral': return 'infinity';
    case 'NaNLiteral': return 'nan';
    case 'NullLiteral': return 'null';
    case 'BooleanLiteral': return 'boolean';
    case 'ToggleLiteral': return 'toggle';
    case 'HexLiteral': return 'hex';
    case 'RadixLiteral': return 'radix';
    case 'EncodingLiteral': return 'encoding';
    case 'SeparatorLiteral': return 'sep';
    case 'SymbolicLiteral': return 'symbol';
    case 'SansaAddressLiteral': return 'sansa';
    case 'DateLiteral': return 'date';
    case 'TimeLiteral': return 'time';
    case 'DateTimeLiteral': return 'datetime';
    case 'WTCDateTimeLiteral': return 'wtc';
    default: return undefined;
  }
}

function portableScalarKind(kind) {
  switch (kind) {
    case 'ProseLiteral': return 'prose';
    case 'NumberLiteral': return 'number';
    case 'NullLiteral': return 'null';
    case 'InfinityLiteral': return 'infinity';
    case 'NaNLiteral': return 'nan';
    case 'ToggleLiteral': return 'toggle';
    case 'HexLiteral': return 'hex';
    case 'RadixLiteral': return 'radix';
    case 'EncodingLiteral': return 'encoding';
    case 'SeparatorLiteral': return 'separator';
    case 'SymbolicLiteral': return 'symbol';
    case 'SansaAddressLiteral': return 'sansaAddress';
    case 'DateLiteral': return 'date';
    case 'TimeLiteral': return 'time';
    case 'DateTimeLiteral': return 'datetime';
    case 'WTCDateTimeLiteral': return 'wtc';
    case 'CloneReference':
    case 'PointerReference':
      return 'referenceForm';
    default:
      return undefined;
  }
}

export function portableRepresentationAlias(kind) {
  switch (kind) {
    case 'ProseLiteral': return 'prose';
    case 'StringLiteral': return 'string';
    case 'NumberLiteral': return 'number';
    case 'InfinityLiteral': return 'infinity';
    case 'NaNLiteral': return 'nan';
    case 'NullLiteral': return 'null';
    case 'BooleanLiteral': return 'boolean';
    case 'ToggleLiteral': return 'toggle';
    case 'HexLiteral': return 'hex';
    case 'RadixLiteral': return 'radix';
    case 'EncodingLiteral': return 'encoding';
    case 'SeparatorLiteral': return 'separator';
    case 'SymbolicLiteral': return 'symbol';
    case 'SansaAddressLiteral': return 'sansa';
    case 'DateLiteral': return 'date';
    case 'TimeLiteral': return 'time';
    case 'DateTimeLiteral': return 'datetime';
    case 'WTCDateTimeLiteral': return 'wtc';
    case 'ObjectNode': return 'object';
    case 'ListNode': return 'list';
    case 'TupleLiteral': return 'tuple';
    case 'NodeLiteral': return 'node';
    case 'CloneReference': return 'cloneReference';
    case 'PointerReference': return 'pointerReference';
    default: return undefined;
  }
}

function scalarFromPortableRecord(record) {
  switch (record.kind) {
    case 'ProseLiteral':
    case 'StringLiteral':
    case 'HexLiteral':
    case 'RadixLiteral':
    case 'EncodingLiteral':
    case 'SeparatorLiteral':
    case 'SymbolicLiteral':
    case 'DateLiteral':
    case 'TimeLiteral':
    case 'DateTimeLiteral':
    case 'WTCDateTimeLiteral':
      return { ok: true, value: record.value ?? '' };
    case 'SansaAddressLiteral':
      return {
        ok: true,
        value: {
          type: 'SansaAddressLiteral',
          address: record.value ?? '',
          canonical: record.value ?? '',
        },
      };
    case 'NumberLiteral':
      return { ok: true, value: record.value ?? '' };
    case 'InfinityLiteral':
      return { ok: true, value: record.value === '-Infinity' ? -Infinity : Infinity };
    case 'NaNLiteral':
      return { ok: true, value: Number.NaN };
    case 'BooleanLiteral':
      return { ok: true, value: record.value === 'true' };
    case 'ToggleLiteral':
      return { ok: true, value: record.value ?? '' };
    case 'NullLiteral':
      return { ok: true, value: null };
    case 'CloneReference':
      return { ok: true, value: referenceFormValue('CloneReference', record.value ?? '') };
    case 'PointerReference':
      return { ok: true, value: referenceFormValue('PointerReference', record.value ?? '') };
    default:
      return { ok: false };
  }
}

export function appendMember(base, name) {
  return /^[A-Za-z_][A-Za-z0-9_]*$/.test(name)
    ? `${base}.${name}`
    : `${base}.[${JSON.stringify(name)}]`;
}

function radixBaseFromPortableRecord(record) {
  if (record.kind !== 'RadixLiteral') return undefined;
  const fromType = radixBaseFromSemanticType(record.datatype);
  if (fromType !== undefined) return fromType;
  if (record.datatype !== 'radix' || !Array.isArray(record.clarifiers) || record.clarifiers.length !== 1) return undefined;
  const clarifier = record.clarifiers[0];
  if (clarifier?.kind !== 'NumberLiteral') return undefined;
  const base = Number(clarifier.value);
  return Number.isInteger(base) && base >= 2 && base <= 64 ? base : undefined;
}

export function radixBaseFromSemanticType(semanticType) {
  if (typeof semanticType !== 'string') return undefined;
  const normalized = semanticType.trim();
  if (normalized === 'decimal') return 10;
  const alias = /^radix(2|6|8|12|16)$/u.exec(normalized);
  if (alias !== null) return Number(alias[1]);
  const clarified = /^radix\[(\d+)\]$/u.exec(normalized);
  if (clarified === null) return undefined;
  const base = Number(clarified[1]);
  return Number.isInteger(base) && base >= 2 && base <= 64 ? base : undefined;
}

export function referenceFormValue(type, path) {
  const canonicalPath = renderReferencePath(path);
  return {
    type,
    path,
    canonical: `${type === 'PointerReference' ? '~>' : '~'}${canonicalPath}`,
  };
}

function renderReferencePath(path) {
  if (typeof path === 'string') return path;
  if (!Array.isArray(path)) return String(path ?? '');
  return path.map((segment, index) => {
    if (typeof segment === 'number') return `[${segment}]`;
    if (typeof segment === 'string' && /^[A-Za-z_][A-Za-z0-9_]*$/.test(segment)) {
      return index === 0 ? segment : `.${segment}`;
    }
    return `${index === 0 ? '' : '.'}[${JSON.stringify(String(segment))}]`;
  }).join('');
}

export function lowerFirst(value) {
  return value ? value[0].toLowerCase() + value.slice(1) : value;
}
