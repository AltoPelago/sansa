import { createLocalGraph } from '@altopelago/sansa/graph';
import { selectedBindings } from '@altopelago/sansa/semantic-values';
import { repeatedStarts } from './standalone-repeated.js';

export const plans = ['scan', 'index', 'scan-and-index'];

export async function lookupFixture(t) {
  const { view, assertions, rows, starts } = await repeatedStarts(t);
  const single = selectedBindings(rows, [0]);
  function graph(lookupPlan, ...numbers) {
    return createLocalGraph(view, {
      id: 'contacts', version: '1', predicateTypes: ['symbol', 'string'],
      assertions: numbers.map(i => assertions[i - 1]),
    }, { lookupPlan });
  }
  return { view, assertions, starts, single, graph };
}
