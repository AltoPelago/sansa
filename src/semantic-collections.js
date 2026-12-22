// Internal only. A copied envelope cannot establish ownership of a collection.
const owners = new WeakMap();

export function owner(input) {
  return owners.get(input);
}

export function collection(view, type, envelope, occurrences) {
  const result = Object.freeze({ type, envelope: Object.freeze(envelope),
    occurrences: Object.freeze(occurrences) });
  owners.set(result, view);
  return result;
}

export function bindingValue(view, binding) {
  const { bindingId, canonicalAddress } = view.location(binding);
  const { namespaceId, snapshotId } = view.scope;
  const identity = Object.freeze({ namespaceId, snapshotId, bindingId });
  return Object.freeze({ binding, identity, canonicalAddress });
}
