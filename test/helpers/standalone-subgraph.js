import assert from 'node:assert/strict';
import { openLocalView } from '@altopelago/sansa/namespaces';
import { createLocalGraph } from '@altopelago/sansa/graph';
import { resolveValues } from '@altopelago/sansa/semantic-values';

export const predicate = { type: 'symbol', value: 'knows' };

export async function contactView(t, { parallel = false, depths, names, omitName, query = true, maxChecks } = {}) {
  const links = [['Alice', 'Bob'], ['Alice', 'Carol'], ['Bob', 'Carol'],
    ['Bob', 'Dave'], ['Dave', 'Carol']];
  if (parallel) links.push(['Alice', 'Bob'], ['Alice', 'Alice']);
  const assertions = links.map(([from, to], i) => ({
    source: '$.' + from, target: '$.' + to, evidence: '$.R' + (i + 1), predicate,
  }));
  const people = ['Alice', 'Bob', 'Carol', 'Dave'].map(name => ({
    name, address: '$.' + name, children: [
      ...(name === omitName ? [] : [
        { name: 'name', address: '$.' + name + '.name', semanticType: 'string', value: names?.[name] ?? name },
      ]),
      ...(depths?.[name] === undefined ? [] : [
        { name: 'depth', address: '$.' + name + '.depth', semanticType: 'number', value: depths[name],
          ...(typeof depths[name] === 'string' && { numericLexeme: depths[name] }) },
      ]),
    ],
  }));
  const evidence = assertions.map(({ evidence }) => ({ address: evidence, name: evidence.slice(2) }));
  const { view } = await openLocalView({
    scope: { namespaceId: 'contacts', snapshotId: '1', selection: {
      definition: { id: 'contacts', version: '1' }, exposureRef: 'ordinary',
      profiles: {}, mounts: {}, root: { kind: 'fresh' },
    } },
    capabilities: ['resolve', 'graph-step', ...(query ? ['query'] : [])],
    namespace: { root: { address: '$', children: [...people, ...evidence] } },
    location: b => ({ bindingId: b.address, canonicalAddress: b.address }),
  }, { maxChecks });
  t.after(() => view.close());
  return { view, assertions };
}

export async function example(t, { coverage, ...options } = {}) {
  const { view, assertions } = await contactView(t, options);
  const graph = createLocalGraph(view, { id: 'contacts', version: '1', predicateTypes: ['symbol'], assertions });
  const starts = resolveValues(view, '$.Alice', {}, coverage);
  assert(starts.ok);
  const paths = graph.expand(starts.value, { depth: 2, allowIncompleteStarts: true });
  return { view, graph, paths, starts: starts.value };
}
