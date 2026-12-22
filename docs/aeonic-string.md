# String operations

SANSA implements all six `StringOperations` operations under
the default profile `aeon.string.scalar.v1` in [snapshot 0.1](https://github.com/aeonite-org/aeonite-specs/blob/29dfe6444c4db43d671560db6189fd5a9a37b7a9/docs/aeonic-string-snapshot-0.1.md).
The [schema](../src/string/string-contract.schema.json) and
[limits](../src/string/string-resource-defaults.json) are exact frozen copies.
Run `npm run playground` and choose **Strings** to run these operations locally.

## Try it

Run JavaScript from the repository root with Node 20 or later.

```js
import { stringOperation } from '@altopelago/sansa/string';
const text = { category: 'string', value: 'A😀B' };
const index = { category: 'finiteNumber', value: '1.0' };
console.log(stringOperation('charAt', [text, index]));
```

The operation returns this result.

```json
{"outcome":"value","operation":"charAt","value":{"category":"string","value":"😀"},"work":"4"}
```

Use the returned `value` as a new operand. Diagnostics carry `reason`, `stage`
and `work` with no value. For example, index 3 produces `index_out_of_range`.

## Operations

All positions count Unicode scalars from zero. A negative position counts
back from the end. An emoji can occupy one position, while a letter followed
by a combining accent occupies two.

- `length(text)` returns a finiteNumber with the count as decimal text.
- `charAt(text, index)` returns one scalar as a string.
- `slice(text, start, end?)` includes start and excludes end. Positions clamp
  to the string bounds. Omitting end selects the remainder.
- `concat(first, second, ...)` joins at least two strings without coercion.
- `contains(text, needle)` returns a Boolean. Matching is literal and
  case-sensitive across newlines. An empty needle always matches.
- `trim(text)` removes Unicode 16.0.0 White_Space from both edges. Pass
  `{"mode":"start"}`, `{"mode":"end"}` or `{"mode":"both"}` as the third
  argument to the operation helper to select edges. U+FEFF stays intact.

Indices must be exact integers. A finiteNumber descriptor or a numerical
bundle such as `{"number":{"category":"exactNumber","coefficient":"-1","exponent":"0"},"history":"none-declared"}`
can supply an index. Nonintegral positions give `invalid_index`.

## API and limits

The experimental Node 20+ subpath includes TypeScript declarations.
Use `evaluateString({binding: BINDING, operation, input: {operands}, policy})`
for plain data and `evaluateStringText(text)` for JSON strings or UTF-8 Uint8Array
input. Text input preserves duplicate keys for rejection. Both functions accept
a second options argument. The helper accepts options as its fourth argument.
Use `createStringContext({profile, capabilities, resourceLimits})` for reusable
defaults. Its `evaluate` and `evaluateText` methods accept per-call resourceLimits.
All settings are optional. Omit unused fields. Explicit undefined properties,
unknown settings or invalid capacities throw TypeError. The default capability
list contains `StringOperations` and an empty list disables it.

The [limits](../src/string/string-resource-defaults.json) apply per request.
Each override must be an integer from 0 to 2147483647, except `resultBytes`, which has a 256 MiB capacity to keep the envelope within host string limits. A limit failure
returns `resource_limit`. The API expects plain data, without proxies, cycles,
accessors or host objects. Engine key enumeration and hidden-key checks can
allocate before rejection. Native admission checks the observable data shape
and recognizable host brands. JavaScript cannot generally detect private fields
after prototype replacement. In particular, Node 20 can accept a Headers instance
whose prototype was replaced and whose visible fields now form a valid request.
Use bounded JSON text for untrusted requests.

The local playground uses a browser worker with the text entry point only.
The editor caps its request at 256 KiB before dispatch. The default 64 KiB
raw input limit still applies inside the worker. Composer and raw JSON are
separate drafts. No aeon document parsing, Query integration or Rust API is
included.

## Verification

Adapted from [Aeonic](https://github.com/AltoPelago/aeonic/tree/d88f7529e1ef43745e09d6b4c33dd6d2366f2422)
under the [MIT license](../LICENSE). Use the [workflow](../.github/workflows/aeonic-string.yml)
revisions with AEONITE_CTS_ROOT pointing to the CTS checkout's `cts` directory
and AEONITE_SPECS_ROOT pointing to the Specs checkout root. Install the CTS
runner dependencies in `runners/requirements-aeonic-operations.txt`.
Run `npm run cts:aeonic-string` for frozen 0.1 and
`npm run cts:aeonic-string:next` for working 0.2. The frozen command checks
the runner digest. Each retained report covers 181 executions. The protocol
alone cannot establish native conformance, so the [experimental claim](../conformance/aeonic-string-claims.json)
also identifies the implementation and native controls.
