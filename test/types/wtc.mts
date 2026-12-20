import { createWtcContext, evaluateWtcTextAsync } from '@altopelago/sansa/temporal-wtc';
const context = createWtcContext({ capabilities: ['resolution', 'export'] });
const r = await evaluateWtcTextAsync('{}', context);
if (r.result.outcome === 'assessment')
  context.evaluate({ input: { assessment: r.result.assessment } }, { assessmentHandle: r.assessmentHandle });
// @ts-expect-error Serialized records cannot mint handles
context.evaluate({}, { receipt: {} });
// @ts-expect-error Receipts and assessment handles are distinct
context.evaluate({}, { receipt: r.assessmentHandle });
// @ts-expect-error Empty capability lists are invalid
createWtcContext({ capabilities: [] });
