// Graph handoff cases. Consume only the runner's input and live SANSA values.
import assert from 'node:assert/strict';
import { createLocalGraph, distinctPaths, endpoints, extractPaths, projectPathDepths, queryPaths, queryRelationships, subgraph } from '@altopelago/sansa/graph';
import { getQueryObjectFieldMetadata } from '@altopelago/sansa/query-metadata';
import { openLocalView, NamespaceFault } from '@altopelago/sansa/namespaces';
import { countValues, distinctBindings, queryValues, resolveValues, sameBinding, selectedBindings }
  from '@altopelago/sansa/semantic-values';
import { child, openProvider, read, snapshot } from './standalone-prepared.mjs';

const graphLimits = { maxDeclarations: 10_000, maxSchemaVersions: 10_000,
  maxRelationships: 10_000, maxIdentityInspections: 10_000 };
const expansionLimits = { maxDepth: 32, maxFrontier: 10_000, maxVisitedNodes: 10_000,
  maxRetainedSteps: 100_000, maxStarts: 10_000, maxExamined: 100_000, maxIndexLookups: 100_000, maxResults: 10_000 };
const transformLimits = { maxInputs: 10_000, maxResults: 10_000 };

function refusal(action) {
  try {
    action();
  } catch (error) {
    assert(error instanceof NamespaceFault);
    assert.deepEqual(Object.keys(error).sort(), ['code', 'name']);
    return error.code;
  }
  assert.fail('Expected refusal');
}

function observeBudget(input, operation, evaluate, measure, unit = 'maxResults') {
  assert.equal(input.operation, operation);
  assert.deepEqual(Object.keys(input.limit), [unit]);
  let output;
  try {
    output = evaluate();
  } catch (error) {
    assert(error instanceof NamespaceFault && error.code === 'exhausted');
    assert.deepEqual(Object.keys(error).sort(), ['code', 'name', 'refused', 'used']);
    return { error: error.code, used: error.used, refused: error.refused };
  }
  const { complete, reasons } = output.envelope;
  return { refused: null, complete, ...(!complete && { reasons }), ...measure(output) };
}

function budget(input, operation, evaluate, project) {
  return observeBudget(input, operation, evaluate, output => ({
    used: output.occurrences.length, result: output.occurrences.map(project),
  }));
}

// Physical limits have no logical accepted/refused counters. Observe the
// real operation and reject partial output or a logical admission fault.
function lookupBudget(input, operation, evaluate, project) {
  if (Object.hasOwn(input.limit, 'maxResults')) return budget(input, operation, evaluate, project);
  assert.equal(input.operation, operation);
  assert(input.lookupPlan);
  const [unit] = Object.keys(input.limit);
  assert.deepEqual(Object.keys(input.limit), [unit]);
  const units = ['maxExamined', 'maxIndexLookups'];
  if (input.case === 'G1') units.push('maxStarts', 'maxDepth', 'maxFrontier', 'maxVisitedNodes', 'maxRetainedSteps');
  assert(units.includes(unit));
  let output;
  try {
    output = evaluate();
  } catch (error) {
    assert(error instanceof NamespaceFault && error.code === 'exhausted');
    assert.deepEqual(Object.keys(error).sort(), ['code', 'name']);
    return { error: error.code };
  }
  assert.equal(output.envelope.limits[unit], input.limit[unit]);
  assert.deepEqual(output.envelope.reasons, []);
  return { complete: output.envelope.complete, result: output.occurrences.map(project) };
}

function structural(view, input, explicit) {
  const assertions = input.edges.map(edge => ({
    source: child('$.people', edge.source), target: child('$.people', edge.target),
    evidence: child('$.edges', edge.id), predicate: edge.predicate ?? input.predicate,
  }));
  const declaration = { id: 'people', version: '1', mapping: 'local-identity-v1',
    predicateTypes: input.predicateTypes ?? ['symbol'], assertions };
  let plan = input.declarationIds ? input.declarationIds.map(id => ({ ...declaration, id })) : declaration;
  if (input.case === 'G1' && input.declarations) {
    const byId = new Map(input.edges.map((edge, i) => [edge.id, assertions[i]]));
    plan = input.declarations.map(ids => ({ ...declaration, assertions: ids.map(id => byId.get(id)) }));
  }
  // Explicit CTS plans take precedence over the optional local matrix.
  const fallback = ['G3', 'G9', 'G18'].includes(input.case) ? process.env.SANSA_LOCAL_LOOKUP : undefined;
  const lookupPlan = Object.hasOwn(input, 'lookupPlan') ? input.lookupPlan : fallback;
  return createLocalGraph(view, plan, { ...(explicit && graphLimits), lookupPlan });
}

const evidence = path => path.steps.map(step => step.relationship.evidence.binding.id);

async function entries(local, prepared, input, explicit) {
  const opened = await openProvider(prepared, explicit ? { maxChecks: 100_000 } : undefined);
  assert(opened.ok);
  const provider = opened.view;
  const limits = explicit ? transformLimits : undefined;
  const request = { ...(explicit && expansionLimits), depth: input.depth };
  function observe(view) {
    const graph = structural(view, input, explicit);
    const starts = read(resolveValues(view, child('$.people', 'alice')));
    const paths = graph.expand(starts, request);
    const hits = read(queryPaths(paths, input.query, limits));
    const selected = extractPaths(hits, limits);
    const ends = endpoints(selected, limits);
    const empty = graph.expand(read(resolveValues(view, '$.absent')), request);
    assert(!Object.hasOwn(paths.envelope, 'schemaVersion'));
    return { graph, starts, output: {
      paths: paths.occurrences.map(p => evidence(p.value)),
      ends: ends.occurrences.map(e => e.value.canonicalAddress),
      complete: [paths, hits, selected, ends].every(set => set.envelope.complete),
      empty: { type: empty.type, count: countValues(empty, limits).value, complete: empty.envelope.complete },
    } };
  }
  try {
    const a = observe(local);
    const b = observe(provider);
    assert(sameBinding(a.starts.occurrences[0].value, b.starts.occurrences[0].value));
    const foreign = refusal(() => a.graph.expand(b.starts, request));
    await provider.close();
    const closed = refusal(() => b.graph.expand(b.starts, request));
    return { local: a.output, provider: b.output, foreign, closed };
  } finally {
    await provider.close();
  }
}

function applicability(view, input, explicit) {
  let evidenceRead = false;
  const specs = input.declarations.map((spec, i) => {
    const assertions = input.emptyEvidence ? [] : [{
      source: '$.people[0]', target: '$.people[1]', predicate: { type: 'string', value: 'knows' },
      evidence: '$.edges[' + i + ']',
    }];
    return { ...spec, version: '1', get assertions() { evidenceRead = true; return assertions; } };
  });
  const starts = read(resolveValues(view, input.emptyStarts ? '$.absent' : '$.people[0]'));
  assert.equal(starts.occurrences.length, input.emptyStarts ? 0 : 1);
  let graph;
  try {
    graph = createLocalGraph(view, specs, { ...(explicit && graphLimits), schemaVersion: input.schemaVersion });
  } catch (error) {
    assert(!input.limit && error instanceof NamespaceFault);
    assert.deepEqual(Object.keys(error).sort(), ['code', 'name']);
    return { error: error.code, evidenceRead };
  }
  if (input.limit) return budget(input, 'enumerate-declarations',
    () => graph.enumerate(input.limit), o => o.value.declaration.id);
  const paths = graph.oneHop(starts, explicit ? expansionLimits : undefined);
  const { schemaVersion, declarations, complete } = paths.envelope;
  return { schemaVersion, declarations: declarations.map(d => d.id), complete, evidenceRead,
    paths: paths.occurrences.map(o => o.value.steps[0].relationship.declaration.id) };
}

function depthBinding(view, input) {
  const records = read(queryValues(view, input.bindingQuery));
  assert.equal(records.occurrences.length, 1);
  const { candidate, selected } = records.occurrences[0].value;
  assert.equal(selected.type, 'bindingSet');
  assert.equal(selected.occurrences.length, 1);
  assert.equal(candidate.binding, selected.occurrences[0].value.binding);
  const rejected = queryValues(view, input.invalidQuery);
  assert.equal(rejected.ok, false);
  assert.equal(rejected.errors[0].code, 'SANSA_QUERY_UNEXPECTED_EXPRESSION_TOKEN');
  assert(!Object.hasOwn(rejected, 'value'));
  return { selected: selected.occurrences.map(o => o.value.canonicalAddress), bareDepth: 'rejected' };
}

function projectDepth(view, input, explicit) {
  const graph = structural(view, input, explicit);
  const starts = read(resolveValues(view, input.selector, {}, input.coverage));
  const paths = graph.expand(starts, { ...(explicit && expansionLimits), depth: input.depth,
    allowIncompleteStarts: input.coverage?.complete === false });
  const limits = explicit ? transformLimits : undefined;
  const project = () => projectPathDepths(paths, input.query,
    { ...limits, inputOrder: input.queryOrder, ...input.limit });
  if (input.limit) return budget(input, 'project-depth', () => read(project()), o => o.origins[0].ordinal);

  const result = project();
  if (!result.ok) {
    assert(!Object.hasOwn(result, 'value'));
    assert.equal(result.errors.length, 1);
    const error = {
      SANSA_QUERY_EVALUATE_MISSING_SCALAR: 'missing-scalar',
      SANSA_QUERY_EVALUATE_INVALID_COMPARISON: 'invalid-comparison',
    }[result.errors[0].code];
    assert(error, result.errors[0].code);
    return { error };
  }
  const projected = read(result);
  assert.equal(projected.type, 'pathProjectionSet');
  assert.equal(projected.envelope.inputEnvelope, paths.envelope);
  const count = countValues(projected, limits);
  for (const stage of [starts, paths, projected, count]) {
    assert.equal(stage.envelope.complete, input.coverage?.complete ?? true);
    assert.deepEqual(stage.envelope.reasons, input.coverage?.reasons ?? []);
  }
  const records = projected.occurrences.map(({ value, origins }) => {
    const { ordinal, source } = origins[0];
    const original = paths.occurrences[input.queryOrder?.[ordinal] ?? ordinal];
    assert.equal(value.candidate, original.value);
    assert.equal(source, original.origins[0]);
    assert.equal(value.selected.type, 'object');
    assert(!Object.hasOwn(value, 'valueAddress'));
    const fields = value.selected.value;
    assert.deepEqual(Object.keys(fields).sort(), ['depth', 'location', 'oceanDepth']);
    const meta = getQueryObjectFieldMetadata(fields);
    assert.equal(meta.oceanDepth.numericLexeme, fields.oceanDepth);
    assert.equal(meta.depth.category, 'finiteNumber');
    return { ordinal, evidence: evidence(value.candidate), ...fields,
      locationType: meta.location.semanticType, oceanDepthType: meta.oceanDepth.semanticType,
      depthLexeme: meta.depth.numericLexeme };
  });
  return { records, count: count.value, complete: count.envelope.complete, reasons: count.envelope.reasons };
}

function typedSelection(graph, input, explicit) {
  const scan = explicit ? { maxExamined: 100_000, maxResults: 10_000 } : {};
  const limits = explicit ? transformLimits : {};
  if (input.operation === 'enumerate-symbols') {
    return budget(input, input.operation,
      () => graph.enumerate({ ...scan, predicateType: input.predicateType, ...input.limit }),
      o => o.origins[0].ordinal);
  }
  function compare(equals, cap) {
    const domain = graph.enumerate({ ...scan, predicateType: equals.type });
    const result = read(queryRelationships(domain, { ...limits, equals, ...cap }));
    assert.equal(domain.envelope.predicateType, equals.type);
    assert.equal(result.envelope.complete, true);
    assert.equal(result.envelope.predicateType, equals.type);
    assert.equal(result.envelope.inputEnvelope, domain.envelope);
    for (const { value, origins: [origin] } of result.occurrences) {
      const original = domain.occurrences[origin.ordinal];
      assert.equal(origin.source, original.origins[0]);
      assert.equal(value.candidate, original.value);
      assert.equal(value.selected, original.value);
      assert.deepEqual(value.selected.predicate, equals);
    }
    return result;
  }
  if (input.operation === 'match-symbols') {
    return budget(input, input.operation, () => compare(input.equals, input.limit), o => o.origins[0].source.ordinal);
  }
  if (input.operation === 'count-matches') {
    const matches = compare(input.equals);
    return observeBudget(input, input.operation, () => countValues(matches, input.limit),
      count => ({ used: matches.occurrences.length, result: count.value }), 'maxInputs');
  }
  const all = graph.enumerate(scan);
  const mixed = queryRelationships(all, { ...limits, equals: input.comparisons[0] });
  assert.deepEqual(mixed, { ok: false, error: 'incompatible-comparison' });
  const matches = input.comparisons.map(equals => {
    const hits = compare(equals).occurrences;
    for (const hit of hits) {
      assert.equal(hit.value.selected, all.occurrences[hit.origins[0].source.ordinal].value);
    }
    return { positions: hits.map(o => o.origins[0].ordinal), assertions: hits.map(o => o.origins[0].source.ordinal) };
  });
  return { unrestricted: mixed.error, matches };
}

function projections(view, input, explicit) {
  const graph = structural(view, input, explicit);
  if (!input.bindingQuery) return typedSelection(graph, input, explicit);
  const limits = explicit ? transformLimits : undefined;
  const bindings = read(queryValues(view, input.bindingQuery));
  assert.equal(bindings.occurrences.length, 1);
  const { candidate, selected } = bindings.occurrences[0].value;
  assert.equal(selected.type, 'bindingSet');
  assert.equal(selected.occurrences.length, 1);
  assert(sameBinding(candidate, selected.occurrences[0].value));
  const starts = selectedBindings(bindings, [0], limits);
  assert(sameBinding(candidate, starts.occurrences[0].value));
  const paths = graph.expand(starts, { ...(explicit && expansionLimits), depth: input.depth });
  for (const { origins: [origin] } of paths.occurrences) {
    assert.equal(origin.evaluation, paths.envelope.evaluation);
    assert.equal(origin.ordinal, 0);
    assert.equal(origin.contributors, starts.occurrences[0].origins);
  }
  const ordered = read(queryPaths(paths, input.orderQuery, limits));
  const order = ordered.occurrences.map(({ value, origins: [origin] }) => {
    const original = paths.occurrences[origin.ordinal];
    assert.equal(value.candidate, original.value);
    assert.equal(value.selected, original.value);
    assert.equal(origin.source, original.origins[0]);
    return origin.ordinal;
  });
  const intact = extractPaths(ordered, { ...limits, indices: input.indices });
  assert.equal(intact.occurrences.length, input.indices?.length ?? order.length);
  for (const [i, item] of intact.occurrences.entries()) {
    const row = ordered.occurrences[input.indices?.[i] ?? i];
    assert.equal(item.value, row.value.selected);
    const [origin] = item.origins;
    const traversal = row.origins[0].source;
    assert.equal(origin.queryOrigin, row.origins[0]);
    assert.equal(origin.evaluation, traversal.evaluation);
    assert.equal(origin.ordinal, traversal.ordinal);
    assert.equal(origin.contributors, traversal.contributors);
    assert(sameBinding(item.value.start, candidate));
  }
  const project = () => read(projectPathDepths(intact, input.query, { ...limits, ...input.limit }));
  function ordinal({ value, origins: [origin] }) {
    const original = intact.occurrences[origin.ordinal];
    assert.equal(value.candidate, original.value);
    assert.equal(origin.source, original.origins[0]);
    return origin.ordinal;
  }
  if (input.limit) return budget(input, 'project-repeat', project, ordinal);
  const stored = read(queryValues(view, input.storedQuery));
  assert.equal(stored.occurrences.length, 1);
  const projected = project();
  assert.equal(projected.envelope.inputEnvelope, intact.envelope);
  for (const stage of [bindings, starts, paths, ordered, intact, stored, projected]) {
    assert.equal(stage.envelope.complete, true);
  }
  const records = projected.occurrences.map(row => {
    const fields = row.value.selected.value;
    assert.deepEqual(Object.keys(fields).sort(), ['depth', 'location', 'oceanDepth']);
    const metadata = getQueryObjectFieldMetadata(fields);
    assert.equal(metadata.oceanDepth.numericLexeme, fields.oceanDepth);
    assert.equal(metadata.depth.numericLexeme, String(fields.depth));
    return { ordinal: ordinal(row), ...fields };
  });
  return { start: candidate.canonicalAddress, storedDepth: stored.occurrences[0].value.selected.value.depth,
    order, selected: intact.occurrences.map(o => evidence(o.value)), records };
}

function orderedSubgraph(view, input, explicit) {
  const graph = structural(view, input, explicit);
  const limits = explicit ? transformLimits : undefined;
  const starts = read(resolveValues(view, input.selector, {}, input.coverage));
  const paths = graph.expand(starts, { ...(explicit && expansionLimits), depth: input.depth,
    allowIncompleteStarts: input.coverage?.complete === false });
  const selected = input.query
    ? extractPaths(read(queryPaths(paths, input.query, limits)), { ...limits, indices: input.indices })
    : paths;
  const nodeId = node => node.binding.id;
  const relationshipId = rel => rel.evidence.binding.id;
  if (input.limit) {
    return observeBudget(input, 'subgraph', () => subgraph(selected, input.limit), output => {
      const nodes = output.nodes.occurrences.map(o => nodeId(o.value));
      const relationships = output.relationships.occurrences.map(o => relationshipId(o.value));
      return { used: nodes.length + relationships.length, result: { nodes, relationships } };
    });
  }
  const output = subgraph(selected, explicit ? { ...limits, maxContributors: 210_000 } : undefined);
  const pathOrder = selected.occurrences.map((item, i) => {
    const ordinal = input.query ? item.origins[0].queryOrigin.ordinal : i;
    assert.equal(item.value, paths.occurrences[ordinal].value);
    return ordinal;
  });
  function members(set, id) {
    assert.equal(set.envelope, output.envelope);
    const count = countValues(set, limits);
    assert.equal(count.value, set.occurrences.length);
    assert.deepEqual(count.envelope.indices, input.indices);
    assert.equal(count.envelope.complete, input.coverage.complete);
    assert.deepEqual(count.envelope.reasons, input.coverage.reasons);
    return set.occurrences.map(({ value, origins }) => [id(value), origins.map(origin => {
      const item = selected.occurrences[origin.pathOrdinal];
      assert.equal(origin.path, item.value);
      assert.equal(origin.source, item.origins[0]);
      return [origin.pathOrdinal, origin.position];
    })]);
  }
  const { complete, reasons } = output.envelope;
  return { complete, reasons, pathOrder, nodes: members(output.nodes, nodeId),
    relationships: members(output.relationships, relationshipId) };
}

function selectedStarts(view, input, limits) {
  const rows = read(queryValues(view, 'from $.people.* select .', {}, input.coverage));
  const starts = selectedBindings(rows, input.repeat, limits);
  assert.equal(starts.occurrences.length, input.repeat.length);
  for (const [ordinal, item] of starts.occurrences.entries()) {
    const row = rows.occurrences[input.repeat[ordinal]].value;
    assert.equal(row.selected.type, 'bindingSet');
    assert.equal(row.selected.occurrences.length, 1);
    const [selected] = row.selected.occurrences;
    assert(sameBinding(item.value, row.candidate));
    assert.equal(item.value, selected.value);
    assert.equal(item.origins.length, 1);
    const [origin] = item.origins;
    assert.equal(origin.evaluation, starts.envelope.evaluation);
    assert.equal(origin.ordinal, ordinal);
    assert.equal(origin.source, selected.origins[0]);
  }
  return { rows, starts };
}

function boundedContacts(view, input, explicit) {
  const graph = structural(view, input, explicit);
  const limits = explicit ? transformLimits : undefined;
  const { starts } = selectedStarts(view, input, limits);
  assert.equal(starts.envelope.complete, true);
  const hop = input.depth === undefined;
  if (input.limit) assert.equal(input.operation, hop ? 'one-hop' : 'expand');
  const options = { ...(explicit && expansionLimits), completion: input.completion, ...input.limit };
  let paths;
  // Only the measured producer can supply a strict exhaustion observation.
  try {
    paths = hop ? graph.oneHop(starts, options) : graph.expand(starts, { ...options, depth: input.depth });
  } catch (error) {
    if (!input.limit || input.completion !== 'strict' ||
        !(error instanceof NamespaceFault) || error.code !== 'exhausted') throw error;
    if (Object.hasOwn(input.limit, 'maxResults')) {
      assert.deepEqual(Object.keys(error).sort(), ['code', 'name', 'refused', 'used']);
      return { error: error.code, used: error.used, refused: error.refused };
    }
    assert.deepEqual(Object.keys(error).sort(), ['code', 'name']);
    return { error: error.code };
  }

  const { envelope, occurrences } = paths;
  assert.equal(envelope.starts, starts);
  assert.deepEqual(envelope.operations, [hop ? 'oneHop' : 'expand']);
  for (const [unit, cap] of Object.entries(input.limit ?? {})) assert.equal(envelope.limits[unit], cap);
  const query = 'from paths where end.name == ' + JSON.stringify(input.name) + ' order by depth select .';
  const rows = read(queryPaths(paths, query, limits));
  const extracted = extractPaths(rows, limits);
  const ends = endpoints(extracted, limits);
  const count = countValues(ends, limits);
  const { complete, reasons } = envelope;
  const edges = new Map(input.edges.map(edge => [edge.id, edge]));
  for (const stage of [paths, rows, extracted, ends, count]) {
    assert.equal(stage.envelope.status, 'completed');
    assert.equal(stage.envelope.completion, input.completion);
    assert.equal(stage.envelope.complete, complete);
    assert.deepEqual(stage.envelope.reasons, reasons);
  }
  return { complete, reasons,
    paths: occurrences.map(({ value, origins: [origin] }) => {
      assert.equal(origin.evaluation, envelope.evaluation);
      assert.equal(origin.ordinal, 0);
      assert.equal(origin.contributors, starts.occurrences[0].origins);
      assert.equal(value.start, starts.occurrences[0].value);
      assert.equal(value.depth, value.steps.length);
      let previous = value.start;
      for (const step of value.steps) {
        const edge = edges.get(step.relationship.evidence.binding.id);
        assert.equal(step.start, previous);
        assert.equal(step.start.binding.id, edge.source);
        assert.equal(step.end.binding.id, edge.target);
        assert.equal(step.orientation, 'forward');
        assert.deepEqual(step.predicate, input.predicate);
        previous = step.end;
      }
      assert.equal(value.end, previous);
      return evidence(value);
    }),
    matched: rows.occurrences.map(({ value, origins: [origin] }) => {
      const candidate = occurrences[origin.ordinal];
      assert.equal(origin.source, candidate.origins[0]);
      assert.equal(value.candidate, candidate.value);
      assert.equal(value.selected, value.candidate);
      return origin.ordinal;
    }),
    extracted: extracted.occurrences.map(({ value, origins: [origin] }, i) => {
      assert.equal(origin.queryOrigin, rows.occurrences[i].origins[0]);
      assert.equal(value, rows.occurrences[i].value.selected);
      return evidence(value);
    }),
    ends: ends.occurrences.map(({ value, origins: [origin] }, i) => {
      const path = extracted.occurrences[i];
      assert.equal(origin.path, path.value);
      assert.equal(origin.source, path.origins[0]);
      assert.equal(value, path.value.end);
      return value.binding.id;
    }),
    count: count.value };
}

function contactRoutes(view, input, explicit) {
  const graph = structural(view, input, explicit);
  const limits = explicit ? transformLimits : undefined;
  const { starts } = selectedStarts(view, input, limits);
  const { declarationIndices, depth } = input;
  const operation = declarationIndices ? 'sequence' : 'expand';
  const options = { ...(explicit && expansionLimits), ...input.limit };
  const execute = () => declarationIndices
    ? graph.sequence(starts, { ...options, declarationIndices })
    : graph.expand(starts, { ...options, depth });

  // Enumerate separately with ample limits so declaration and Relationship
  // identities can be checked without applying the traversal allowance twice.
  const all = graph.enumerate(explicit ? expansionLimits : undefined);
  const declarations = all.envelope.declarations;
  const evidenceById = new Map(input.edges.map(edge => [edge.id, edge]));
  const relationships = new Set(all.occurrences.map(item => item.value));
  const route = ({ value, origins }) => {
    assert.equal(origins.length, 1);
    const [origin] = origins;
    const start = starts.occurrences[origin.ordinal];
    assert.equal(origin.contributors, start.origins);
    assert.equal(value.start, start.value);
    assert.equal(value.depth, value.steps.length);
    let previous = value.start;
    const steps = value.steps.map(step => {
      const r = step.relationship;
      assert(relationships.has(r));
      assert.equal(step.start, previous);
      assert(sameBinding(r.source, step.start));
      assert.equal(step.end, r.target);
      assert.equal(step.orientation, 'forward');
      assert.equal(step.interpretation, 'asserted');
      assert.deepEqual(step.predicate, input.predicate);
      assert.deepEqual(r.predicate, input.predicate);
      const id = r.evidence.binding.id;
      const edge = evidenceById.get(id);
      assert.equal(r.source.binding.id, edge.source);
      assert.equal(r.target.binding.id, edge.target);
      previous = step.end;
      return [declarations.indexOf(r.declaration), id];
    });
    assert.equal(value.end, previous);
    return [origin.ordinal, steps];
  };
  if (input.limit) return lookupBudget(input, operation, execute, route);

  const paths = execute();
  const { envelope } = paths;
  assert.equal(envelope.starts, starts);
  assert.deepEqual(envelope.operations, [operation]);
  assert.equal(envelope.depth, declarationIndices?.length ?? depth);
  assert.equal(envelope.declarations, declarations);
  assert.deepEqual(envelope.sequence?.map(d => declarations.indexOf(d)), declarationIndices);
  const indices = new Map(paths.occurrences.map((o, i) => [o.value, i]));
  assert.equal(indices.size, paths.occurrences.length);
  for (const item of paths.occurrences) assert.equal(item.origins[0].evaluation, envelope.evaluation);
  const ends = endpoints(paths, limits);
  const reached = distinctBindings(ends, limits);
  const { nodes, relationships: members } = subgraph(paths, explicit
    ? { ...limits, maxContributors: 210_000 } : undefined);
  const carol = read(queryPaths(paths, 'from paths where end.name == "Carol" order by depth select .', limits));
  const counts = {};
  for (const [key, set] of Object.entries({ paths, ends, reached, nodes, relationships: members, carol })) {
    const count = countValues(set, limits);
    for (const stage of [set, count]) {
      assert.equal(stage.envelope.complete, true);
      assert.deepEqual(stage.envelope.reasons, []);
    }
    assert.equal(count.value, set.occurrences.length);
    counts[key] = count.value;
  }
  counts.steps = paths.occurrences.reduce((sum, item) => sum + item.value.steps.length, 0);
  function contributor(origin) {
    const i = indices.get(origin.path);
    assert.equal(origin.source, paths.occurrences[i].origins[0]);
    return i;
  }
  return {
    complete: envelope.complete, paths: paths.occurrences.map(route), counts,
    ends: ends.occurrences.map(o => o.value.binding.id),
    reached: reached.occurrences.map(o => [o.value.binding.id, o.origins.map(contributor)]),
    nodes: nodes.occurrences.map(o => o.value.binding.id),
    relationships: members.occurrences.map(o => [o.value.evidence.binding.id, o.origins.map(origin => {
      const i = contributor(origin);
      assert.equal(origin.pathOrdinal, i);
      assert.equal(origin.path.steps[origin.position - 1].relationship, o.value);
      return i;
    })]),
    carol: carol.occurrences.map(({ value, origins }) => {
      assert.equal(value.selected, value.candidate);
      assert.equal(value.candidate, paths.occurrences[origins[0].ordinal].value);
      return origins[0].ordinal;
    }),
  };
}

function distinctRoutes(view, input, explicit) {
  const graph = structural(view, input, explicit);
  const limits = explicit ? transformLimits : undefined;
  const groupLimits = explicit ? { ...limits, maxSteps: 100_000, maxContributors: 10_000 } : undefined;
  const { rows, starts } = selectedStarts(view, input, limits);
  const options = { ...(explicit && expansionLimits), allowIncompleteStarts: input.coverage?.complete === false };
  const oneStep = item => {
    assert.equal(item.value.steps.length, 1);
    return evidence(item.value)[0];
  };
  if (input.operation === 'one-hop') {
    return lookupBudget(input, 'one-hop', () => graph.oneHop(starts, { ...options, ...input.limit }), oneStep);
  }
  const traversal = input.query ? graph.expand(starts, { ...options, depth: input.depth })
    : graph.oneHop(starts, options);
  if (input.limit) {
    return budget(input, 'distinct-paths',
      () => distinctPaths(traversal, { ...groupLimits, ...input.limit }), oneStep);
  }

  const query = input.query && read(queryPaths(traversal, input.query, limits));
  // An unfiltered depth sort must preserve the whole traversal, even
  // when a later extraction deliberately requests a subset.
  if (query) assert.equal(query.occurrences.length, traversal.occurrences.length);
  const supplied = query ? extractPaths(query, { ...limits, indices: input.indices }) : traversal;
  const groups = distinctPaths(supplied, groupLimits);
  const replay = distinctPaths(groups, groupLimits);
  const bindings = endpoints(groups, limits);
  const ends = distinctBindings(bindings, limits);
  const counts = [supplied, groups, ends].map(set => countValues(set, limits));
  const stages = [rows, starts, traversal, supplied, groups, replay, bindings, ends, ...counts];
  if (query) stages.push(query);
  for (const stage of stages) {
    assert.equal(stage.envelope.complete, input.coverage.complete);
    assert.deepEqual(stage.envelope.reasons, input.coverage.reasons);
  }
  assert.equal(replay.occurrences.length, groups.occurrences.length);
  assert.equal(bindings.occurrences.length, groups.occurrences.length);
  const retained = new Map();
  const paths = groups.occurrences.map((group, i) => {
    const { value, origins } = group;
    assert.equal(value, origins[0].path);
    assert.equal(replay.occurrences[i], group);
    assert.equal(bindings.occurrences[i].origins, origins);
    assert(sameBinding(bindings.occurrences[i].value, value.end));
    const contributors = origins.map(origin => {
      const position = origin.pathOrdinal;
      assert(!retained.has(position));
      retained.set(position, origin);
      const original = supplied.occurrences[position];
      assert.equal(origin.path, original.value);
      assert.equal(origin.source, original.origins[0]);
      assert.equal(origin.evaluation, traversal.envelope.evaluation);
      assert.equal(origin.ordinal, origin.source.ordinal);
      assert.equal(origin.contributors, starts.occurrences[origin.ordinal].origins);
      assert(sameBinding(origin.path.start, starts.occurrences[origin.ordinal].value));
      assert.equal(origin.path.steps.length, value.steps.length);
      for (const [j, step] of origin.path.steps.entries()) {
        assert.equal(step.relationship, value.steps[j].relationship);
        assert.equal(step.orientation, 'forward');
        assert.equal(step.interpretation, 'asserted');
        assert.deepEqual(step.predicate, input.predicate);
      }
      if (query) {
        const row = query.occurrences[input.indices?.[position] ?? position];
        assert.equal(origin.queryOrigin, row.origins[0]);
        assert.equal(origin.queryOrigin, origin.source.queryOrigin);
        assert.equal(origin.path, traversal.occurrences[origin.queryOrigin.ordinal].value);
      }
      return { position, start: origin.ordinal, ...(query && { queryOrdinal: origin.queryOrigin.ordinal }) };
    });
    return { evidence: evidence(value), contributors,
      ...(input.declarationIds && { declaration: value.steps[0].relationship.declaration.id }) };
  });
  assert.equal(retained.size, supplied.occurrences.length);
  const [occurrences, distinct, reached] = counts.map(count => count.value);
  const { complete, reasons } = ends.envelope;
  return { complete, reasons, occurrences, distinct, reached, paths,
    ends: ends.occurrences.map(({ value, origins }) => ({
      end: value.canonicalAddress,
      positions: origins.map(origin => {
        assert.equal(origin, retained.get(origin.pathOrdinal));
        assert(sameBinding(origin.path.end, value));
        return origin.pathOrdinal;
      }),
    })) };
}

function provenance(view, input, explicit) {
  const graph = structural(view, input, explicit);
  const limits = explicit ? transformLimits : undefined;
  const rows = read(queryValues(view, 'from $.people.* select .', {}, input.coverage));
  const starts = selectedBindings(rows, input.repeat, limits);
  const options = { ...(explicit && expansionLimits), allowIncompleteStarts: input.allowIncompleteStarts };
  if (input.limit) {
    assert.equal(input.depth, 1);
    return budget(input, 'one-hop-incomplete',
      () => graph.oneHop(starts, { ...options, ...input.limit }), o => o.origins[0].ordinal);
  }
  const expand = () => graph.expand(starts, { ...options, depth: input.depth });
  if (!input.allowIncompleteStarts && !input.coverage.complete) return { error: refusal(expand) };
  const paths = expand();
  const records = read(queryPaths(paths, input.query, { ...limits, inputOrder: input.queryOrder }));
  const selected = extractPaths(records, limits);
  const ends = endpoints(selected, limits);
  const distinct = distinctBindings(ends, limits);
  const count = countValues(distinct, limits);
  for (const stage of [rows, starts, paths, records, selected, ends, distinct, count]) {
    assert.equal(stage.envelope.complete, input.coverage.complete);
    assert.deepEqual(stage.envelope.reasons, input.coverage.reasons);
  }
  return { count: count.value, complete: count.envelope.complete, reasons: count.envelope.reasons,
    ends: distinct.occurrences.map(({ value, origins }) => ({
      end: value.canonicalAddress,
      contributors: origins.map(origin => {
        const ordinal = origin.queryOrigin.ordinal;
        assert.equal(origin.evaluation, paths.envelope.evaluation);
        assert.equal(origin.path, paths.occurrences[input.queryOrder[ordinal]].value);
        assert.equal(origin.contributors, starts.occurrences[origin.ordinal].origins);
        assert(sameBinding(value, origin.path.end));
        return { start: origin.ordinal, ordinal, evidence: evidence(origin.path) };
      }),
    })) };
}

function assertions(view, input, explicit) {
  const graph = structural(view, input, explicit);
  const scan = explicit ? { maxExamined: 100_000, maxIndexLookups: 100_000, maxResults: 10_000 } : {};
  const hop = explicit ? { ...scan, maxStarts: 10_000 } : {};
  const id = item => item.value.evidence.binding.id;
  if (input.operation === 'enumerate') {
    return lookupBudget(input, 'enumerate', () => graph.enumerate({ ...scan, ...input.limit }), id);
  }

  const starts = read(resolveValues(view, input.selector));
  assert.equal(starts.occurrences.length, 1);
  if (input.limit) {
    return lookupBudget(input, 'one-hop', () => graph.oneHop(starts, { ...hop, ...input.limit }), item => {
      assert.equal(item.value.steps.length, 1);
      return evidence(item.value)[0];
    });
  }

  const limits = explicit ? transformLimits : undefined;
  const relationships = graph.enumerate(scan);
  const paths = graph.oneHop(starts, hop);
  const ends = endpoints(paths, limits);
  const distinct = distinctBindings(ends, limits);
  for (const stage of [starts, relationships, paths, ends, distinct]) {
    assert.equal(stage.envelope.complete, true);
    assert.deepEqual(stage.envelope.reasons, []);
  }
  assert.equal(ends.occurrences.length, paths.occurrences.length);
  for (const [i, item] of paths.occurrences.entries()) {
    const relationship = relationships.occurrences[i].value;
    const [origin] = item.origins;
    assert.equal(origin.evaluation, paths.envelope.evaluation);
    assert.equal(origin.ordinal, 0);
    assert.equal(origin.contributors, starts.occurrences[0].origins);
    assert.equal(item.value.depth, 1);
    assert.equal(item.value.steps.length, 1);
    const [step] = item.value.steps;
    assert.equal(step.relationship, relationship);
    assert.equal(step.orientation, 'forward');
    assert.deepEqual(step.predicate, input.predicate);
    assert.deepEqual(relationship.predicate, input.predicate);
    assert(sameBinding(item.value.start, starts.occurrences[0].value));
    assert(sameBinding(item.value.start, relationship.source));
    assert(sameBinding(item.value.end, relationship.target));
    assert(sameBinding(item.value.end, ends.occurrences[i].value));
  }
  return { complete: distinct.envelope.complete, relationships: relationships.occurrences.map(id),
    ...(input.lookupPlan && { ordinals: relationships.occurrences.map(({ origins }) => {
      assert.equal(origins.length, 1);
      assert.equal(origins[0].evaluation, relationships.envelope.evaluation);
      return origins[0].ordinal;
    }) }),
    paths: paths.occurrences.map(item => evidence(item.value)),
    ends: distinct.occurrences.map(({ value, origins }) => ({
      end: value.canonicalAddress,
      contributors: origins.map((origin, i) => {
        // G3 has one endpoint group, with every input contributing in order.
        assert.equal(origin, ends.occurrences[i].origins[0]);
        assert.equal(origin.path, paths.occurrences[i].value);
        assert.equal(origin.source, paths.occurrences[i].origins[0]);
        assert.equal(origin.evaluation, paths.envelope.evaluation);
        assert.equal(origin.contributors, starts.occurrences[0].origins);
        assert(sameBinding(origin.path.end, value));
        return { start: origin.ordinal, evidence: evidence(origin.path)[0] };
      }),
    })) };
}

export async function observeGraphCase(input, explicit) {
  const schema = input.case === 'G26';
  const bindingOnly = input.case === 'G7' && input.bindingQuery !== undefined;
  const edges = bindingOnly ? undefined : schema ? (input.emptyEvidence ? [] : input.declarations)
    : input.edges.map(({ id, predicate }) => ({ id, ...(predicate ?? input.predicate) }));
  const capabilities = bindingOnly ? ['resolve', 'query'] : ['resolve', 'graph-step'];
  const independent = input.case === 'G3' || input.case === 'G18';
  if (independent) capabilities.push('structural-identity');
  else if (!schema && !bindingOnly) capabilities.push('query', 'structural-identity');
  const prepared = snapshot(input.people, capabilities, edges);
  if (input.viewVersion !== undefined) prepared.scope.selection.profiles.schemaVersion = input.viewVersion;
  const opened = await openLocalView(prepared, explicit ? { maxChecks: 100_000 } : undefined);
  assert(opened.ok);
  try {
    if (input.case === 'G11' || input.case === 'G12') return boundedContacts(opened.view, input, explicit);
    if (input.case === 'G1') return contactRoutes(opened.view, input, explicit);
    if (independent) return assertions(opened.view, input, explicit);
    if (bindingOnly) return depthBinding(opened.view, input);
    if (input.case === 'G9') return distinctRoutes(opened.view, input, explicit);
    if (input.case === 'G16') return projections(opened.view, input, explicit);
    if (input.case === 'G7') return projectDepth(opened.view, input, explicit);
    if (schema) return applicability(opened.view, input, explicit);
    if (input.case === 'G20') return orderedSubgraph(opened.view, input, explicit);
    if (input.case === 'G25') return await entries(opened.view, prepared, input, explicit);
    return provenance(opened.view, input, explicit);
  } finally {
    await opened.view.close();
  }
}
