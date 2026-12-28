// Protocol v2 observations for self-contained namespace fixtures.
// No expected data, corpus lookups or case-ID dispatch enter the adapter.
import { applyMutationPlan, evaluateQuery, evaluateValueSemanticsOperation, lowerInstruction, parseInstruction, parseQuery,
  parseQueryExpression, planInstruction, planMutation, validateMutationPlanTarget } from '../src/index.js';

function observe(r, result, state) {
  const errors = r.ok ? [] : r.errors.map(({code, phase, candidateAddress, budget, limit, observed,
    extension, targetFormat, datatype, valuePath, address, operationIndex, path}) =>
    ({code, phase, candidateAddress, budget, limit, observed, extension, targetFormat, datatype,
      valuePath, address, operationIndex, path}));
  return {ok: r.ok, errors, warnings: (r.warnings ?? []).map(({code, path, kind, datatype}) =>
    ({code, path, kind, datatype})), result: state ? {state, output: r.ok ? result : null} : r.ok ? result : null};
}

function restoreFloat(binding) {
  if (binding.semanticType === 'float64' && binding.value?.$float64 !== undefined) {
    binding.value = Number(binding.value.$float64);
  }
  for (const child of binding.children ?? []) restoreFloat(child);
}

function query(f, op) {
  if (op === 'expression') {
    const r = parseQueryExpression(f.expression);
    return observe(r, r.expression);
  }
  if (op === 'clauses') {
    const r = parseQuery(f.source);
    if (!r.ok) return observe(r);
    const q = r.query;
    return observe(r, {canonical:q.canonical, clauses:q.clauses, from:queryFromSource(q),
      where:q.where?.expression, order:q.orderBy?.keys.map(({expression,direction}) => ({expression,direction})),
      offset:q.offset?.value, limit:q.limit?.value, select:q.select.expression,
      trees: {
        from: q.from.source === 'expression' ? q.from.ast : q.from.address,
        where: q.where?.ast,
        order: q.orderBy?.keys.map(key => key.ast),
        select: q.select.ast,
      }});
  }
  if (op !== 'evaluate') throw new Error('Unknown query operation');
  // Protocol v2 carries only integer JSON numbers. Restore the exact
  // binary64 scalar from the typed namespace fixture before evaluation.
  for (const binding of f.environment.root.children ?? []) {
    restoreFloat(binding);
  }
  const entry = queryNamespaces([f.environment]).get(f.namespace);
  const before = JSON.stringify(entry.namespace.root);
  const r = evaluateQuery(f.source, entry.namespace, f.options ?? {});
  if (before !== JSON.stringify(entry.namespace.root)) throw new Error('Query mutated namespace');
  return observe(r, r.results?.map(({address, value}) => ({address, value: value.type === 'bindingSet'
    ? {type:'bindingSet', addresses:value.bindings.map(binding => binding.address)} : value})));
}

function queryFromSource(query) {
  return query.from.source === 'expression'
    ? query.from.expression
    : query.from.address.canonical;
}

function queryNamespaces(entries) {
  const output = new Map();
  for (const entry of entries) {
    const parents = new Map();
    indexQuery(entry.root, parents);
    output.set(entry.id, {
      namespace: {
        root: entry.root,
        children: (binding) => binding.children ?? [],
        localSpace: (binding, name) => binding.localSpaces?.[name],
        ...(entry.supportsParentTraversal === true
          ? { parent: (binding) => parents.get(binding) }
          : {}),
        value: valueFromBinding,
      },
    });
  }
  return output;
}

function indexQuery(binding, parents, parent = null) {
  parents.set(binding, parent);
  for (const child of binding.children ?? []) indexQuery(child, parents, binding);
  if (binding.attributeSpace) indexQuery(binding.attributeSpace, parents, binding);
  for (const localSpace of Object.values(binding.localSpaces ?? {})) indexQuery(localSpace, parents, binding);
}

function valueFromBinding(binding) {
  if (binding.scalarKind === 'nan') return Number.NaN;
  if (binding.scalarKind === 'infinity') {
    return binding.value === '-Infinity' || binding.scalar === '-Infinity' ? -Infinity : Infinity;
  }
  if (Object.hasOwn(binding, 'value')) return binding.value;
  if (Object.hasOwn(binding, 'scalar')) return binding.scalar;
  return undefined;
}


function operations(plan) {
  return { operations: plan.operations.map(({parent, target, container, source, placement, ...rest}) => ({
    ...rest, source:source?.canonicalAddress,
    placement: placement && {...placement, anchor:placement.anchor?.canonicalAddress},
    container: container?.canonicalAddress, parent: parent?.canonicalAddress, target: target?.canonicalAddress,
  })), preconditions: plan.preconditions?.map(p => p.canonical), provenance: plan.sourceProvenance };
}

function instruction(f) {
  const env = f.environment && instructionNamespaces([f.environment]).get(f.namespace).namespace;
  const options = f.options ?? {};
  if (f.mode === 'parse') {
    const r = parseInstruction(f.source, options.parse ?? options);
    const i = r.instruction;
    return observe(r, i && {canonical:i.canonical, clauses:i.clauses, provenance:i.provenance});
  }
  if (f.mode === 'lower') {
    const r = lowerInstruction(f.source, env, options);
    return observe(r, r.request);
  }
  const r = planInstruction(f.source, env, options);
  if (f.mode === 'target' && r.ok) {
    const checked = validateMutationPlanTarget(r.plan, f.target ?? 'aeon');
    return observe({...checked, warnings:r.warnings}, {diagnostics:checked.diagnostics?.map(d => d.code)});
  }
  return observe(r, r.ok && operations(r.plan));
}

function instructionNamespaces(entries) {
  const output = new Map();
  for (const entry of entries) {
    const rootBinding = structuredClone(entry.root);
    indexInstruction(rootBinding);
    output.set(entry.id, {
      namespace: {
        root: rootBinding,
        children: (binding) => binding.children ?? [],
        parent: (binding) => binding.parent,
        bindingHandle: (binding) => binding.id ?? binding.address,
        observedState: (binding) => binding.revision,
      },
    });
  }
  return output;
}

function indexInstruction(binding, parent = null) {
  binding.parent = parent;
  for (const child of binding.children ?? []) indexInstruction(child, binding);
  if (binding.attributeSpace) indexInstruction(binding.attributeSpace, binding);
  for (const localSpace of Object.values(binding.localSpaces ?? {})) indexInstruction(localSpace, binding);
}


function mutation(f) {
  const fixture = buildNamespaces([f.environment]).get(f.namespace);
  const ops = f.operations ?? [f.operation];
  const request = f.request ?? (f.preconditions ? {operations:ops, preconditions:f.preconditions,
    ...(f.provenance === undefined ? {} : {provenance:f.provenance})} : ops.length === 1 ? ops[0] : ops);
  const r = planMutation(request, fixture.namespace, f.planOptions ?? f.options ?? {});
  if (r.ok && f.target) {
    const checked = validateMutationPlanTarget(r.plan, f.target);
    return observe(checked, {diagnostics:checked.diagnostics?.map(d => d.code)});
  }
  if (f.mode === 'apply') {
    const applied = r.ok ? applyPlannedMutation({input:f}, r.plan, fixture, f.applyOptions ?? f.options ?? {}) : r;
    const state = [...fixture.byAddress].map(([address,b]) => ({address, value:b.value,
      children:b.children?.map(({address,name,value}) => ({address,name,value}))}));
    return observe(applied, {operations: applied.operationResults?.map(({status, containerAddress,
      resultingAddress, affectedAddress, anchorAddress, targetAddress, parentAddress, previousAddress,
      sourceAddress}) => ({status, containerAddress, resultingAddress, affectedAddress, anchorAddress,
        targetAddress, parentAddress, previousAddress, sourceAddress})), status:applied.status}, state);
  }
  return observe(r, r.ok && operations(r.plan));
}

export function snapshotObservation(lane, f, op) {
  if (lane === 'value-semantics' && op === 'semantic') {
    const {ok, error, ...outcome} = evaluateValueSemanticsOperation(f.operation, f.arguments);
    if (ok !== (outcome.outcome === 'value')) throw new Error('Inconsistent operation status');
    return {ok:true, errors:[], warnings:[], result:outcome};
  }
  if (lane === 'query') return query(f, op);
  if (lane === 'instruction') return instruction(f);
  if (lane === 'mutate') return mutation(f);
  throw new Error('Unknown observation lane');
}

function applyPlannedMutation(test, plan, fixture, options) {
  applyDrift(test.input?.driftBeforeApply, fixture);
  fixture.control.hookFailureBeforeApply = test.input?.hookFailureBeforeApply ?? null;
  try {
    return applyMutationPlan(plan, fixture.namespace, options);
  } finally {
    fixture.control.hookFailureBeforeApply = null;
  }
}

function buildNamespaces(entries) {
  const output = new Map();
  for (const entry of entries) {
    const rootBinding = structuredClone(entry.root);
    const byAddress = new Map();
    indexBindingTree(rootBinding, byAddress);
    const control = { hookFailureBeforeApply: null };
    output.set(entry.id, {
      byAddress,
      control,
      namespace: {
        root: rootBinding,
        children: (binding) => binding.children ?? [],
        parent: (binding) => binding.parent,
        bindingHandle: (binding) => binding.id ?? binding.address,
        observedState: (binding) => binding.revision,
        ...(entry.supportsMutation === true
          ? { mutate: mutationAdapter(entry, byAddress, control) }
          : {}),
      },
    });
  }
  return output;
}

function mutationAdapter(entry, byAddress, control) {
  return {
    ...(entry.supportsCreate === undefined ? {} : { supportsCreate: entry.supportsCreate }),
    ...(entry.supportsReplace === undefined ? {} : { supportsReplace: entry.supportsReplace }),
    ...(entry.supportsRemove === undefined ? {} : { supportsRemove: entry.supportsRemove }),
    ...(entry.supportsOrderedInsert === undefined ? {} : { supportsOrderedInsert: entry.supportsOrderedInsert }),
    ...(entry.supportsMove === undefined ? {} : { supportsMove: entry.supportsMove }),
    ...(entry.supportsStableBindingIdentity === undefined ? {} : { supportsStableBindingIdentity: entry.supportsStableBindingIdentity }),
    supportsAtomicApply: entry.supportsAtomicApply === true,
    sameBinding: (left, right) => left === right,
    create(parent, name, value) {
      const childAddress = `${parent.address}.${name}`;
      const child = {
        id: childAddress,
        name,
        address: childAddress,
        representationKind: typeof value,
        value,
        parent,
        children: [],
      };
      parent.children = [...(parent.children ?? []), child];
      byAddress.set(child.address, child);
      return { binding: child, resultingAddress: child.address };
    },
    replace(target, value) {
      const failure = hookFailure(control, 'replace', target.address);
      if (failure) return failure;
      target.value = value;
      target.revision = (target.revision ?? 0) + 1;
      return { binding: target, resultingAddress: target.address };
    },
    remove(target) {
      target.parent.children = target.parent.children.filter((child) => child !== target);
      byAddress.delete(target.address);
      return { binding: target };
    },
    insert(container, placement, value) {
      const child = {
        id: `${container.address}:inserted:${String(value)}`,
        address: `${container.address}[inserted]`,
        representationKind: typeof value,
        value,
        parent: container,
        children: [],
      };
      const index = placementIndex(container, placement);
      container.children = [...(container.children ?? [])];
      container.children.splice(index, 0, child);
      byAddress.set(child.address, child);
      return { binding: child, resultingAddress: child.address };
    },
    move(source, container, placement) {
      container.children = (container.children ?? []).filter((child) => child !== source);
      const index = placementIndex(container, placement);
      container.children.splice(index, 0, source);
      return { binding: source, resultingAddress: source.address };
    },
  };
}

function hookFailure(control, op, address) {
  const failure = control.hookFailureBeforeApply;
  if (!failure || failure.op !== op || failure.address !== address) return null;
  if (failure.throw === true) {
    throw new Error(failure.message ?? `CTS hook failure for ${op} at ${address}`);
  }
  return { ok: false, message: failure.message ?? `CTS hook failure for ${op} at ${address}` };
}

function placementIndex(container, placement) {
  if (placement.kind === 'first') return 0;
  if (placement.kind === 'last') return (container.children ?? []).length;
  const anchorIndex = (container.children ?? []).indexOf(placement.anchor.binding);
  return anchorIndex + (placement.kind === 'after' ? 1 : 0);
}

function applyDrift(drift, fixture) {
  if (!drift?.replaceBindingAtAddress) return;
  const target = fixture.byAddress.get(drift.replaceBindingAtAddress);
  if (!target || !target.parent) return;
  if (Object.hasOwn(drift, 'value')) {
    target.value = drift.value;
    return;
  }
  const replacement = structuredClone(drift.with);
  replacement.parent = target.parent;
  const siblings = target.parent.children ?? [];
  const index = siblings.indexOf(target);
  if (index >= 0) siblings[index] = replacement;
  fixture.byAddress.set(replacement.address, replacement);
}

function indexBindingTree(binding, output, parent = null) {
  binding.parent = parent;
  output.set(binding.address, binding);
  for (const child of binding.children ?? []) indexBindingTree(child, output, binding);
  if (binding.attributeSpace) indexBindingTree(binding.attributeSpace, output, binding);
  for (const localSpace of Object.values(binding.localSpaces ?? {})) indexBindingTree(localSpace, output, binding);
}
