// Internal only. A copied envelope cannot establish ownership of a collection.
const owners = new WeakMap();
// An ordinary provider opened by a host may still impose capture policy.
// Only the dedicated local entry point registers views for detached copies.
export const localViews = new WeakSet();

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
