import assert from 'node:assert/strict';
import { createLocalGraph } from '@altopelago/sansa/graph';
import { queryValues, selectedBindings } from '@altopelago/sansa/semantic-values';
import { contactView } from './standalone-subgraph.js';

export async function repeatedStarts(t, coverage) {
  const { view, assertions } = await contactView(t, { parallel: true });
  const rows = queryValues(view, 'from $.Alice select .', {}, coverage);
  assert(rows.ok);
  const starts = selectedBindings(rows.value, [0, 0]);
  const plan = (...indices) => createLocalGraph(view, {
    id: 'contacts', version: '1', predicateTypes: ['symbol'],
    assertions: indices.map(i => assertions[i - 1]),
  });
  return { view, assertions, rows: rows.value, starts, plan };
}
