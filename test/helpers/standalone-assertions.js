import assert from 'node:assert/strict';
import { createLocalGraph } from '@altopelago/sansa/graph';
import { resolveValues } from '@altopelago/sansa/semantic-values';
import { contactView } from './standalone-subgraph.js';

export async function assertionFixture(t) {
  const { view, assertions } = await contactView(t, { parallel: true, query: false });
  const starts = resolveValues(view, '$.Alice');
  assert(starts.ok);
  const byEvidence = new Map(assertions.map(row => [row.evidence, row]));
  function graph(...names) {
    return createLocalGraph(view, { id: 'contacts', version: '1', predicateTypes: ['symbol'],
      assertions: names.map(name => byEvidence.get('$.' + name)) });
  }
  return { starts: starts.value, graph };
}
