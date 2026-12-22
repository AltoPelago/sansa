import test from 'node:test';
import assert from 'node:assert/strict';
import { projectPathDepths, PATH_DEPTH_PROJECTION, queryPaths, extractPaths, subgraph }
  from '@altopelago/sansa/graph';
import { countValues, queryValues } from '@altopelago/sansa/semantic-values';
import { getQueryObjectFieldMetadata } from '@altopelago/sansa/query-metadata';
import { example } from './helpers/standalone-subgraph.js';

const source = `from paths
where end.depth > 4000
order by depth
select {
  location = end.name
  oceanDepth = end.depth
  depth = depth
}`;
const depths = { Bob: 4000, Carol: 4900, Dave: 4400 };

test('G7 keeps stored endpoint depth separate from hop count and output keys', async t => {
  const { view, paths } = await example(t, { depths });
  const inputOrder = [3, 2, 1, 0];
  const result = projectPathDepths(paths, source, { inputOrder });
  assert(result.ok);
  const records = result.value;
  assert.equal(records.envelope.query, PATH_DEPTH_PROJECTION);
  assert.equal(records.envelope.inputEnvelope, paths.envelope);
  assert.deepEqual(records.occurrences.map(o => o.value.selected.value), [
    { location: 'Carol', oceanDepth: 4900, depth: 1 },
    { location: 'Dave', oceanDepth: 4400, depth: 2 },
    { location: 'Carol', oceanDepth: 4900, depth: 2 },
  ]);
  assert.deepEqual(records.occurrences.map(o => o.origins[0].ordinal), [2, 0, 1]);
  for (const { value, origins } of records.occurrences) {
    const original = paths.occurrences[inputOrder[origins[0].ordinal]];
    assert.equal(value.candidate, original.value);
    assert.equal(origins[0].source, original.origins[0]);
    assert.equal(value.selected.type, 'object');
    assert(Object.isFrozen(value.selected.value));
    assert(!Object.hasOwn(value, 'valueAddress'));
  }
  assert.equal(countValues(records).value, 3);
  assert.throws(() => extractPaths(records), { code: 'incompatible' });
  assert.throws(() => subgraph(records), { code: 'incompatible' });
  assert.throws(() => queryPaths(paths, source), { code: 'unsupported' });
  assert.equal(queryValues(view, 'from $.Carol order by depth select .').ok, false);
  const binding = queryValues(view, 'from $.Carol where .depth > 4000 select .');
  assert.equal(binding.value.occurrences[0].value.selected.occurrences.length, 1);
  await view.close();
  assert.throws(() => countValues(records), { code: 'unavailable' });
});

test('G7 filters before terminal reads and fails atomically on a late missing scalar', async t => {
  const filtered = await example(t, { depths, omitName: 'Bob' });
  assert.equal(projectPathDepths(filtered.paths, source).value.occurrences.length, 3);
  const late = await example(t, { depths, omitName: 'Dave' });
  const result = projectPathDepths(late.paths, source);
  assert.equal(result.ok, false);
  assert.equal(result.errors[0].code, 'SANSA_QUERY_EVALUATE_MISSING_SCALAR');
  assert(!Object.hasOwn(result, 'value'));
  const missing = await example(t);
  assert.equal(projectPathDepths(missing.paths, source).ok, false);
});

test('G7 requires Query authority and retains incomplete scope through empty projection', async t => {
  const restricted = await example(t, { depths, query: false });
  assert.throws(() => projectPathDepths(restricted.paths, source), { code: 'unsupported' });
  const coverage = { complete: false, reasons: ['limited'] };
  const { paths } = await example(t, { depths, coverage });
  const selected = extractPaths(queryPaths(paths, 'from paths order by depth select .').value,
    { indices: [2, 2] });
  const records = projectPathDepths(selected, source).value;
  assert.equal(countValues(records).value, 2);
  assert.equal(records.envelope.inputEnvelope, selected.envelope);
  assert.equal(records.envelope.indices, undefined);
  const none = projectPathDepths(selected, source.replace('4000', '4900')).value;
  const count = countValues(none);
  assert.equal(count.value, 0);
  assert.equal(count.envelope.complete, false);
  assert.deepEqual(count.envelope.reasons, coverage.reasons);
  const empty = extractPaths(queryPaths(paths, 'from paths order by depth select .').value, { indices: [] });
  for (const invalid of ['order by .depth', 'order by end.depth']) {
    assert.throws(() => projectPathDepths(empty, source.replace('order by depth', invalid)), { code: 'unsupported' });
  }
});

test('G7 preserves distinct scalar descriptors for identical text and exact numeric spelling', async t => {
  const exact = '9007199254740993';
  const { paths } = await example(t, { names: { Carol: exact }, depths: { ...depths, Carol: exact } });
  const result = projectPathDepths(paths, source.replace('4000', '9007199254740991'));
  assert(result.ok);
  assert.equal(result.value.occurrences.length, 2);
  for (const { value } of result.value.occurrences) {
    const fields = value.selected.value;
    assert.equal(fields.location, exact);
    assert.equal(fields.oceanDepth, exact);
    const descriptors = getQueryObjectFieldMetadata(fields);
    assert.equal(descriptors.location.semanticType, 'string');
    assert.equal(descriptors.oceanDepth.semanticType, 'number');
    assert.equal(descriptors.oceanDepth.numericLexeme, exact);
    assert.equal(descriptors.depth.numericLexeme, String(value.candidate.depth));
    assert.equal(fields.depth, value.candidate.depth);
  }
});
