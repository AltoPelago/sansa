import { buildNamespaceFromPortableRecords } from './portable-namespace.js';

/** Validate the complete stream before exposing any binding to the resolver. */
export function createHeaderProseNamespace(stream, aes) {
  const { events } = aes.importAesEvents(stream, { nodes: 'tagged' });
  if (stream.context.profile !== undefined && stream.context.profile !== 'aes.complete.v1') {
    throw Object.assign(new TypeError('Query navigation requires a complete AES stream'),
      { code: 'SANSA_QUERY_WORKBENCH_PARTIAL_AES_UNSUPPORTED' });
  }
  const namespace = buildNamespaceFromPortableRecords(events, { revised: true });
  // Keep the source records for lossless selection. Never infer datatype from kind.
  const snapshot = structuredClone(stream.events);
  const records = new Map(events.map(({ path }, i) => [path, snapshot[i]]));
  return {
    ...namespace,
    record: binding => records.get(binding.address),
  };
}

/** Inject matching candidate packages. No dependency on an implicit installed version. */
export function createHeaderProseConsumer(core, aes) {
  function read(source, options) {
    const doc = core.inspectAeon(source, options);
    const error = core.checkDocumentConformance(doc);
    if (error) throw Object.assign(new Error(error.message ?? error.code), { code: error.code });
    const { events } = aes.adaptTypeScriptAssignmentEventsToPortableAes(doc.events, {
      includeHeaders: true, headerMapping: 'revised',
    });
    return { context: { projection: 'aeon.document.v1' }, events };
  }
  function readBacktick(source) {
    // The Instruction scanner has delimited one token. Core owns escape decoding
    // and the single application of intrinsic prose construction.
    const { events } = read('text = ' + source);
    if (events.length !== 1 || events[0].path !== '$.text'
        || !['StringLiteral', 'ProseLiteral'].includes(events[0].kind)) {
      throw new TypeError('Expected one backtick text literal');
    }
    return events[0].value;
  }
  return {
    fromSource: (source, options) => createHeaderProseNamespace(read(source, options), aes),
    fromStream: stream => createHeaderProseNamespace(stream, aes),
    instruction: Object.freeze({ target: 'header-prose', readBacktick }),
  };
}
