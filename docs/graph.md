# Standalone Graph G0

The experimental `@altopelago/sansa/graph` entry point handles directed
string assertions in a prepared ordinary local view with a fresh root and
the `resolve` and `graph-step` capabilities. It uses no orchestrator,
schema registry, external execution object or policy callback. Existing
`traverseGraph` and `traverseGraphSequence` callers keep their original APIs.

Given a view with two people and one evidence binding, the application
supplies a versioned declaration and a mapping in evidence order.

```js
import { createLocalGraph } from '@altopelago/sansa/graph';
import { resolveValues, countValues } from '@altopelago/sansa/semantic-values';

export function inspect(view) {
  const graph = createLocalGraph(view, {
    id: 'people', version: '1',
    assertions: [{
      source: '$.people[0]', target: '$.people[1]', evidence: '$.edges[0]',
      predicate: { type: 'string', value: 'knows' },
    }],
  });
  const starts = resolveValues(view, '$.people[0]');
  if (!starts.ok) throw new Error('Could not resolve starts');
  const relationships = graph.enumerate();
  const paths = graph.oneHop(starts.value);
  return { relationships, paths, count: countValues(paths).value };
}
```

The caller owns the view and keeps the prepared data immutable until close.
Every address must identify exactly one binding at that canonical address.
The mapping supplies the asserted predicate. The caller must change the
declaration version when its meaning or mapping changes. Each evidence
binding supplies one assertion under this declaration with an empty
occurrence key. Reusing the evidence fails. Parallel assertions with different
evidence survive even when the source, predicate and target agree.

Enumeration returns a Relationship Set in declaration order. One hop accepts
a complete Binding Set owned by this view. It scans all assertions for each
start in order. Each Path has one forward asserted Step pointing to the
enumerated Relationship. Its origin holds the start position and incoming
contributors, including repeated starts. Self-loops are admitted. The
envelope records the original starts or evidence population, declaration,
scope, evaluation and limits. Closing the view stops further operations.
These in-process values retain live bindings and provide no export guarantee.

## Limits

Construction resolves the mapping once, independently of requests. It
admits at most 10,000 assertions by default (`maxRelationships`). Both
operations default to 10,000 emitted occurrences (`maxResults`). One hop
also permits 10,000 start occurrences (`maxStarts`) and 100,000 inspected
start–relationship pairs (`maxExamined`), including misses. Supply finite
nonnegative safe integers in the options argument of the relevant call.
Local view checks apply throughout. Exhaustion throws without returning a
partial collection. A result limit fault reports `used` and `refused`.

See [standalone qualification](../conformance/standalone.md) for the exact
scope. Graph Query, Graph Transform, other predicate types, reverse traversal,
expansion and cross-view retention remain outside this slice.
