import test from 'node:test';
import assert from 'node:assert/strict';
import { projectPathDepths, queryPaths, queryRelationships, extractPaths, subgraph }
  from '@altopelago/sansa/graph';
import { countValues, queryValues, sameBinding, selectedBindings } from '@altopelago/sansa/semantic-values';
import { projectionFixture, projection } from './helpers/standalone-projections.js';

test('G16 select . retains singleton Binding Sets and intact Paths in the same view', async t => {
  const { view, bindings, starts, paths } = await projectionFixture(t);
  const { candidate, selected } = bindings.occurrences[0].value;
  assert.equal(selected.type, 'bindingSet');
  assert.equal(selected.occurrences.length, 1);
  assert(sameBinding(candidate, selected.occurrences[0].value));
  assert(sameBinding(candidate, starts.occurrences[0].value));

  const ordered = queryPaths(paths, 'from paths order by depth desc select .');
  assert(ordered.ok);
  const intact = extractPaths(ordered.value);
  const order = [2, 3, 0, 1];
  for (const [i, ordinal] of order.entries()) {
    const input = paths.occurrences[ordinal];
    const row = ordered.value.occurrences[i];
    assert.equal(row.value.candidate, input.value);
    assert.equal(row.value.selected, input.value);
    assert.equal(row.origins[0].source, input.origins[0]);
    assert.equal(intact.occurrences[i].value, input.value);
    assert(sameBinding(input.value.start, candidate));
  }
  assert.throws(() => selectedBindings(ordered.value, [0]), { code: 'incompatible' });
  assert.throws(() => extractPaths(bindings), { code: 'incompatible' });

  // Re-evaluate over reordered intact paths. The two routes to Carol
  // have one stored value but different computed depths.
  const projected = projectPathDepths(intact, projection);
  assert(projected.ok);
  assert.equal(projected.value.envelope.inputEnvelope, intact.envelope);
  const rows = projected.value.occurrences;
  assert.deepEqual(rows.map(o => o.origins[0].ordinal), [3, 0, 1]);
  assert.deepEqual(rows.map(o => o.value.selected.value), [
    { location: 'Carol', oceanDepth: 4900, depth: 1 },
    { location: 'Carol', oceanDepth: 4900, depth: 2 },
    { location: 'Dave', oceanDepth: 4400, depth: 2 },
  ]);
  const stored = queryValues(view, 'from $.Carol select { depth = .depth }');
  assert(stored.ok);
  assert.deepEqual(stored.value.occurrences[0].value.selected.value, { depth: 4900 });
  assert.throws(() => extractPaths(projected.value), { code: 'incompatible' });
  assert.throws(() => selectedBindings(projected.value, [0]), { code: 'incompatible' });
  await view.close();
  for (const records of [bindings, ordered.value, projected.value]) {
    assert.throws(() => countValues(records), { code: 'unavailable' });
  }
});

test('G16 type restriction precedes equality and preserves the original assertion', async t => {
  const { graph, paths } = await projectionFixture(t);
  const all = graph.enumerate();
  const fromPaths = subgraph(paths).relationships;
  const string = { type: 'string', value: 'knows' };
  for (const input of [all, fromPaths]) {
    assert.deepEqual(input.occurrences[0].value.predicate, string);
    assert.deepEqual(queryRelationships(input, { equals: string }),
      { ok: false, error: 'incompatible-comparison' });
  }
  for (const [type, value, positions, assertions] of [
    ['string', 'knows', [0], [0]],
    ['symbol', 'knows', [0, 2], [1, 3]],
    ['symbol', 'follows', [1], [2]],
    ['toggle', 'yes', [0], [4]],
    ['toggle', 'on', [], []],
  ]) {
    const narrowed = graph.enumerate({ predicateType: type });
    const result = queryRelationships(narrowed, { equals: { type, value } });
    assert(result.ok);
    assert.equal(result.value.envelope.predicateType, type);
    assert.equal(result.value.envelope.inputEnvelope, narrowed.envelope);
    const hits = result.value.occurrences;
    assert.deepEqual(hits.map(o => o.origins[0].ordinal), positions);
    assert.deepEqual(hits.map(o => o.origins[0].source.ordinal), assertions);
    for (const [i, hit] of hits.entries()) {
      assert.equal(hit.value.candidate, narrowed.occurrences[positions[i]].value);
      assert.equal(hit.value.selected, all.occurrences[assertions[i]].value);
      assert.deepEqual(hit.value.selected.predicate, { type, value });
    }
  }
});
