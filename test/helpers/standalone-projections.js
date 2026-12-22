import assert from 'node:assert/strict';
import { createLocalGraph } from '@altopelago/sansa/graph';
import { queryValues, selectedBindings } from '@altopelago/sansa/semantic-values';
import { contactView } from './standalone-subgraph.js';

// The same spelling occurs on two different typed assertions. Carol is
// reachable via both a direct symbol edge and a mixed two-step route.
export async function projectionFixture(t) {
  const { view, assertions } = await contactView(t, { depths: { Bob: 4000, Carol: 4900, Dave: 4400 } });
  const predicates = [
    { type: 'string', value: 'knows' },
    { type: 'symbol', value: 'knows' },
    { type: 'symbol', value: 'follows' },
    { type: 'symbol', value: 'knows' },
    { type: 'toggle', value: 'yes' },
  ];
  const graph = createLocalGraph(view, { id: 'mixed', version: '1',
    predicateTypes: ['string', 'symbol', 'toggle'],
    assertions: assertions.map((edge, i) => ({ ...edge, predicate: predicates[i] })),
  });
  const bindings = queryValues(view, 'from $.Alice select .');
  assert(bindings.ok);
  const starts = selectedBindings(bindings.value, [0]);
  const paths = graph.expand(starts, { depth: 2 });
  return { view, graph, bindings: bindings.value, starts, paths };
}

export const projection = 'from paths where end.depth > 4000 order by depth ' +
  'select { location = end.name oceanDepth = end.depth depth = depth }';
