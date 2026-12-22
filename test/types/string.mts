import type { AeonicRationalArithmeticValueResult } from '@altopelago/sansa';
import { BINDING, CAPABILITY, createStringContext, evaluateString, evaluateStringText, stringOperation } from '@altopelago/sansa/string';
const text = { category: 'string', value: 'A😀' } as const;
const index = { number: { category: 'exactNumber', coefficient: '1', exponent: '0' }, history: 'none-declared' } as const;
const ctx = createStringContext({ capabilities: [CAPABILITY] });
ctx.evaluate({ binding: BINDING, operation: 'charAt', input: { operands: [text, index] } });
ctx.evaluateText('{}', { resourceLimits: { depth: 10 } });
evaluateStringText(new Uint8Array());
evaluateString({ binding: BINDING, operation: 'slice', input: { operands: [text, index] } });
stringOperation('trim', [text], { mode: 'end' });
stringOperation('concat', [text, text, text]);
const result = stringOperation('contains', [text, text]);
if (result.outcome === 'value') {
  const found: boolean = result.value.value;
}
// @ts-expect-error No implicit string conversion.
stringOperation('length', ['abc']);
// @ts-expect-error Index operands require a number.
stringOperation('charAt', [text, text]);
// @ts-expect-error Trim settings are operation-specific.
stringOperation('length', [text], { mode: 'start' });
// @ts-expect-error Two operands are required.
stringOperation('concat', [text]);
// @ts-expect-error Capabilities are unique.
createStringContext({ capabilities: [CAPABILITY, CAPABILITY] });

// A computed position may be non-integral. The API returns invalid_index at runtime.
declare const computed: AeonicRationalArithmeticValueResult['value'];
stringOperation('charAt', [text, computed]);
const third = { category: 'exactRational', coefficient: '1', exponent: '0', denominator: '3' } as const;
stringOperation('slice', [text, { number: third, history: 'none-declared' }]);
// @ts-expect-error Derived rational indices need history.
stringOperation('slice', [text, { number: third }]);
