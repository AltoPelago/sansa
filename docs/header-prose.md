# Header and prose candidate

This experimental JavaScript path uses matched builds of SANSA, AEON Core and AES. The published package versions alone do not establish support. The Rust Address and Resolve runtime has no Query, Instruction or Mutate API in this stage.

~~~js
import * as core from '@altopelago/aeon-core';
import * as aes from '@altopelago/aeon-aes';
import { createHeaderProseConsumer, evaluateQuery, planInstruction,
  applyMutationPlan } from '@altopelago/sansa';

const reader = createHeaderProseConsumer(core, aes);
const namespace = reader.fromSource(':title=>`Header`\ntitle="Body"');
const query = evaluateQuery('from $.<"aeon">.title%ProseLiteral select .', namespace);
const selected = namespace.record(query.results[0].binding);
const planned = planInstruction('replace $.title with >`  Hello`', namespace, reader.instruction);
~~~

`fromSource` checks document conformance including authored claims under an effective mode override. `fromStream` takes complete AES with its context. It validates the stream before exposing bindings. It cannot establish source conformance. The header local space is separate from payload children. `%ProseLiteral` tests representation. `#prose` tests a declared datatype. Comparison, membership and ordering use the string domain. Selection retains events, and string functions return ordinary strings.

`reader.instruction` delegates backtick escape decoding and prose construction to Core. Direct operations preserve kind and any optional datatype. The plain planner rejects nested losses, reporting the child path before reading a flattened value. To explicitly authorise a particular loss, pass for example `{ ...reader.instruction, authorizeLoss: [{ path: 'value.body', kind: 'prose' }] }`. Include the exact datatype when declared. Keep returned warnings. Authorisation cannot override incompatible declarations.

For structured requests pass established text to `planMutation`. To explicitly construct prose from arbitrary text first use `aes.constructProse(text).value`. The revised target checks every operation before any write. For a host with an authorised mutation adapter that retains both kind and optional datatype use `applyMutationPlan(planned.plan, namespace, { target: 'header-prose' })` after checking `planned.ok` and host policy. The reader itself supplies no write hooks. `validateMutationPlanTarget(plan, 'header-prose')` checks representability separately. No producer or stored-format migration is implied.

The [revised query inventory](../fixtures/header-prose/) includes a source document and replayable Telex 2 and Film 2 samples.

## Local tools

- The Query workbench checkbox selects revised AEON and Telex 2. Its programmatic interface also reads Film 2 bytes. Set `SANSA_AEON_CORE_MODULE` and `SANSA_AEON_AES_MODULE` to matching built module paths.
- The Mutate workbench's **Revised AEON** target previews lossless plans and preserves the exact source. It declines Apply because its legacy serializer cannot guarantee lossless edits.
- Start `npm run playground -- --aeon-root /path/to/aeon` and open `/?target=header-prose` with a matching built SDK. Mode changes pass an effective mode with the original source. The source editor and SANSA composer remain available. The legacy AEON source builder and positional experiment are disabled for this target.

## Verify

Use a C3 checkout and its matching S3 specs. Set `AEON_ROOT` to a built candidate checkout or install matching candidate modules alongside SANSA.

~~~sh
for lane in query instruction mutate
do
  python3 -B "$CTS/runners/run_downstream.py" --lane "$lane" \
    --specs-root "$SPECS" --sut node scripts/header-prose-cts.mjs
done
~~~

Run `npm test` with both module paths and `AEON_ROOT` set to require the complete candidate source and carrier integration test. The pinned AEON 0.21.0 job leaves `AEON_ROOT` unset and checks that revised input is refused. The separate C3 adapter uses protocol v2. Existing snapshot commands and historical Aeonic engine claims keep their own scope.
