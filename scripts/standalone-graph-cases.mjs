// Graph handoff cases. Consume only the runner's input and live SANSA values.
import assert from 'node:assert/strict';
import { createLocalGraph, endpoints, extractPaths, queryPaths, subgraph } from '@altopelago/sansa/graph';
import { openLocalView, NamespaceFault } from '@altopelago/sansa/namespaces';
import { countValues, distinctBindings, queryValues, resolveValues, sameBinding, selectedBindings }
  from '@altopelago/sansa/semantic-values';
import { child, openProvider, read, snapshot } from './standalone-prepared.mjs';

const graphLimits = { maxDeclarations: 10_000, maxSchemaVersions: 10_000,
  maxRelationships: 10_000, maxIdentityInspections: 10_000 };
const expansionLimits = { maxDepth: 32, maxFrontier: 10_000, maxVisitedNodes: 10_000,
  maxRetainedSteps: 100_000, maxStarts: 10_000, maxExamined: 100_000, maxResults: 10_000 };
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

function observeBudget(input, operation, evaluate, measure) {
  assert.equal(input.operation, operation);
  assert.deepEqual(Object.keys(input.limit), ['maxResults']);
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

function structural(view, input, explicit) {
  const assertions = input.edges.map(edge => ({
    source: child('$.people', edge.source), target: child('$.people', edge.target),
    evidence: child('$.edges', edge.id), predicate: input.predicate,
  }));
  return createLocalGraph(view, { id: 'people', version: '1', mapping: 'local-identity-v1',
    predicateTypes: ['symbol'], assertions }, explicit ? graphLimits : undefined);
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

export async function observeGraphCase(input, explicit) {
  const schema = input.case === 'G26';
  const edges = schema ? (input.emptyEvidence ? [] : input.declarations)
    : input.edges.map(({ id }) => ({ id, ...input.predicate }));
  const capabilities = ['resolve', 'graph-step'];
  if (!schema) capabilities.push('query', 'structural-identity');
  const prepared = snapshot(input.people, capabilities, edges);
  if (input.viewVersion !== undefined) prepared.scope.selection.profiles.schemaVersion = input.viewVersion;
  const opened = await openLocalView(prepared, explicit ? { maxChecks: 100_000 } : undefined);
  assert(opened.ok);
  try {
    if (schema) return applicability(opened.view, input, explicit);
    if (input.case === 'G20') return orderedSubgraph(opened.view, input, explicit);
    if (input.case === 'G25') return await entries(opened.view, prepared, input, explicit);
    return provenance(opened.view, input, explicit);
  } finally {
    await opened.view.close();
  }
}
