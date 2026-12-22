const $ = (id) => document.getElementById(id),
  B = 'aeonic.operations.temporal.wtc.v1',
  P = 'aeon.wtc.zone-resolution.v1';
const examples = {
  elapsedDST: '2024-03-31T01:30:00&Test/Shift',
  elapsedDifference: '2024-03-31T12:00:00&Test/Shift',
  elapsedLeap: '2024-06-30T23:59:59.25Z&Etc/UTC',
  elapsedDeleted: '2024-11-30T23:59:58Z&Etc/UTC',
  shiftGap: '2024-03-30T02:30:00.2500+01:00&Test/Shift',
  shiftOverlap: '2024-10-26T02:30:00+02:00&Test/Shift',
  shiftLeap: '2024-02-28T09:00:00-00:00&Test/Constant',
  normal: '2024-01-01T10:00:00&Test/Constant',
  gap: '2024-03-31T02:30:00&Test/Shift',
  overlap: '2024-10-27T02:30:00-00:00&Test/Shift',
  conflict: '2024-01-01T10:00:00+00:00&Test/Constant',
  projection: '2024-01-01T10:00:00Z&Test/Constant',
  seconds: '2024-01-01T00:00:36&Test/Seconds',
};
let program = [],
  latest = [],
  busy = false,
  sequence = 0;
function prior() {
  if (!$('source').value) return;
  const index = Number($('source').value);
  return latest[index]?.result;
}
function elapsedSource() {
  const index = $('elapsed-from').value;
  if (!index) return null;
  const result = latest[Number(index)].result;
  if (result.outcome === 'assessment') return result.assessment;
  if (result.outputPolicy) {
    const { assessment, target, outputPolicy, transformations, losses } = result;
    return { record: 'materialization.v1', assessment, target, outputPolicy, transformations, losses };
  }
  return result.value?.instant ?? result.value;
}
function elapsedRequest(operation) {
  const shift = operation === 'shiftElapsed',
    claim = (text) => ({ datatype: 'wtc', text });
  const first = elapsedSource() ?? claim($('claim').value);
  const durationStep = $('duration-from').value;
  const duration = durationStep
    ? latest[Number(durationStep)].result.value
    : { number: { category: 'finiteNumber', value: $('duration').value } };
  const input = shift ? { source: first, duration } : { left: first, right: claim($('right').value) };
  const policy = { profile: 'aeon.wtc.elapsed.v1' };
  for (const [key, value] of Object.entries(input)) {
    if (value.datatype === 'wtc' && !value.text.includes('Z&'))
      policy[key] = { disambiguation: $('elapsed-choice').value };
  }
  return { binding: 'aeonic.operations.temporal.wtc-elapsed.v1', operation, input, policy };
}
function makeRequest() {
  const operation = $('operation').value,
    request = { binding: B, profile: P, operation, input: {} };
  if (operation === 'materializeElapsed') {
    const index = $('instant-from').value;
    if (!index) return null;
    const value = latest[Number(index)].result.value;
    return {
      binding: 'aeonic.operations.temporal.wtc-elapsed-materialization.v1',
      operation,
      input: { instant: value.instant ?? value },
      policy: {
        profile: 'aeon.wtc.elapsed-materialization.v1',
        form: $('instant-form').value,
        fractionScale: $('scale').value,
      },
    };
  }
  if (operation.endsWith('Elapsed')) return elapsedRequest(operation);
  if (operation === 'shiftCivilDay')
    return {
      binding: 'aeonic.operations.temporal.wtc-civil-day.v1',
      operation,
      input: { claim: { datatype: 'wtc', text: $('claim').value } },
      policy: { profile: 'aeon.wtc.civil-day.v1', count: $('count').value },
    };
  if (operation === 'resolve') {
    request.input.claim = { datatype: 'wtc', text: $('claim').value };
    request.policies = { conflictAuthority: $('conflict').value, disambiguation: $('overlap').value };
  } else {
    const source = prior();
    if (source?.assessment) {
      if (operation === 'export' && source.outcome === 'value' && source.outputPolicy.action)
        request.input.materialization = {
          record: 'materialization.v1',
          ...Object.fromEntries(
            ['assessment', 'target', 'outputPolicy', 'transformations', 'losses'].map((k) => [k, source[k]]),
          ),
        };
      else if (operation === 'export' && source.outputPolicy?.mode === 'preserve-null') {
        // Reuse the submitted materialization, including its original null policy.
        request.input.materialization = JSON.parse(
          program[Number($('source').value)].requestText,
        ).input.materialization;
      } else request.input.assessment = source.assessment;
    }
    if (operation === 'materializeGap') {
      const action = $('gap-action').value;
      request.outputPolicy = {
        action,
        ...(action === 'null'
          ? { nullType: $('null-type').value, reason: $('null-reason').value }
          : ['previousValid', 'nextValid'].includes(action)
            ? { fractionScale: $('scale').value === 'minimal' ? '0' : $('scale').value }
            : {}),
      };
    } else {
      const mode = $('export-mode').value;
      request.outputPolicy = {
        mode,
        ...(mode === 'preserve-null'
          ? {}
          : mode === 'resolved-wtc'
            ? { spelling: 'canonical', fractionScale: $('scale').value }
            : { spelling: 'preserve', fractionScale: 'authored' }),
      };
      request.permittedLosses = Array.from(
        document.querySelectorAll('input[name="loss"]:checked'),
        (x) => x.value,
      );
    }
  }
  return request;
}
function describe() {
  const op = $('operation').value;
  const first = elapsedSource() ? 'step ' + (Number($('elapsed-from').value) + 1) : $('claim').value;
  if (op === 'materializeElapsed') {
    const index = $('instant-from').value;
    return index
      ? `Format the instant from step ${Number(index) + 1} as ${$('instant-form').value} with fraction scale ${$('scale').value}.`
      : 'Run a shift by SI seconds first to establish an instant.';
  }
  if (op === 'shiftElapsed')
    return (
      'Shift ' +
      first +
      ' by ' +
      ($('duration-from').value
        ? 'the duration from step ' + (Number($('duration-from').value) + 1)
        : $('duration').value + ' SI seconds') +
      '. Keep the source zone.'
    );
  if (op === 'differenceElapsed')
    return 'Subtract ' + $('right').value + ' from ' + first + ' on the continuous TAI timeline.';
  if (op === 'shiftCivilDay')
    return `Shift ${$('claim').value} by ${$('count').value} calendar ${['1', '-1'].includes($('count').value) ? 'day' : 'days'}. No timezone lookup.`;
  if (op !== 'resolve' && !$('source').value) return 'Assess a claim first to select a prior result.';
  return op === 'resolve'
    ? `Assess ${$('claim').value} with conflict authority ${$('conflict').value} and overlap choice ${$('overlap').value}.`
    : op === 'materializeGap'
      ? `Use prior result ${Number($('source').value) + 1} and explicitly request ${$('gap-action').value}. The original assessment stays intact.`
      : `Export prior result ${Number($('source').value) + 1} using ${$('export-mode').value}; only this call’s checked losses are permitted.`;
}
function update() {
  const op = $('operation').value,
    action = $('gap-action').value;
  const shift = op === 'shiftCivilDay';
  const elapsed = op.endsWith('Elapsed');
  const format = op === 'materializeElapsed';
  $('instant-fields').hidden = !format;
  $('elapsed-fields').hidden = !elapsed || format;
  $('run').disabled = busy || (format && !$('instant-from').value);
  $('duration-source').hidden = op !== 'shiftElapsed';
  $('duration-field').hidden = op !== 'shiftElapsed' || !!$('duration-from').value;
  $('right-field').hidden = op !== 'differenceElapsed';
  $('claim-fields').hidden = elapsed ? format || !!elapsedSource() : !shift && op !== 'resolve';
  $('elapsed-choice-field').hidden =
    !elapsed ||
    ((!!elapsedSource() || $('claim').value.includes('Z&')) &&
      (op !== 'differenceElapsed' || $('right').value.includes('Z&')));
  $('count-field').hidden = !shift;
  $('resolve-fields').hidden = op !== 'resolve';
  $('source-field').hidden = elapsed || shift || op === 'resolve';
  $('gap-fields').hidden = op !== 'materializeGap';
  $('export-fields').hidden = op !== 'export';
  $('null-fields').hidden = action !== 'null';
  $('scale-field').hidden = !(
    format ||
    (op === 'materializeGap' && ['previousValid', 'nextValid'].includes(action)) ||
    (op === 'export' && $('export-mode').value === 'resolved-wtc')
  );
  $('description').textContent = describe();
  const request = makeRequest();
  $('request').value = request ? JSON.stringify(request) : '';
  if (latest.length) $('status').textContent = 'Inputs changed · previous run shown.';
}
function sources(preferLatest = false) {
  const instants = $('instant-from'),
    selected = instants.value;
  instants.replaceChildren();
  latest.forEach(({ result }, i) => {
    const value = result.value;
    if (value?.current || value?.instant)
      instants.append(
        new Option('Step ' + (i + 1) + ' · ' + (value.literal?.text ?? value.current.local), String(i)),
      );
  });
  if (selected) instants.value = selected;
  // A failed format has no new instant. Retrying with another scale must
  // still use the chosen step, even when newer instants are available.
  const newest = latest.at(-1)?.result.value;
  if (instants.selectedIndex < 0 || (preferLatest && (newest?.current || newest?.instant)))
    instants.selectedIndex = instants.options.length - 1;
  for (const [id, title] of [
    ['elapsed-from', 'Enter a claim'],
    ['duration-from', 'Enter seconds'],
  ]) {
    const menu = $(id),
      previous = menu.value;
    menu.replaceChildren(new Option(title, ''));
    latest.forEach(({ result }, i) => {
      let label;
      if (id === 'duration-from') {
        if (result.value?.number) label = seconds(result.value.number);
      } else if (result.value?.instant) label = result.value.literal.text;
      else if (result.value?.current) label = result.value.current.local;
      else if (result.outcome === 'assessment') label = result.assessment.claim.text;
      else if (['nextValid', 'previousValid'].includes(result.outputPolicy?.action))
        label = result.target.text;
      if (label) menu.append(new Option('Step ' + (i + 1) + ' · ' + label, String(i)));
    });
    menu.value = previous;
    if (menu.selectedIndex < 0) menu.value = '';
  }
  const old = $('source').value;
  $('source').replaceChildren();
  for (let i = 0; i < latest.length; i++)
    if (latest[i].result.assessment) {
      const option = document.createElement('option');
      option.value = String(i);
      option.textContent = `${i + 1} · ${latest[i].result.outcome}`;
      $('source').append(option);
    }
  if (!preferLatest && Array.from($('source').options).some((o) => o.value === old)) $('source').value = old;
  else $('source').value = $('source').options[$('source').options.length - 1]?.value ?? '';
}
function clear() {
  cancelRun();
  $('operation-form').reset();
  sequence++;
  for (const box of document.querySelectorAll('input[name=loss]')) box.checked = false;
  program = [];
  latest = [];
  $('instant-actions').hidden = true;
  $('shift-actions').hidden = true;
  $('operation').value = $('example').value.startsWith('shift') ? 'shiftCivilDay' : 'resolve';
  const sample = $('example').value;
  if (sample.startsWith('elapsed'))
    $('operation').value = sample === 'elapsedDifference' ? 'differenceElapsed' : 'shiftElapsed';
  $('duration').value = ['elapsedLeap', 'elapsedDeleted'].includes(sample) ? '1' : '3600';
  $('right').value = '2024-03-30T12:00:00&Test/Shift';
  $('elapsed-choice').value = 'preserve';
  $('count').value = '1';
  $('claim').value = examples[$('example').value];
  $('results').replaceChildren();
  $('authority').textContent = '';
  $('history').textContent = '[]';
  $('status').textContent = 'New chain · no state carried over.';
  sources();
  update();
}
function seconds({ coefficient, exponent }) {
  const n = Number(exponent);
  return (n >= 0 && n <= 12 ? coefficient + '0'.repeat(n) : coefficient + 'e' + exponent) + ' SI seconds';
}
function render(runs) {
  $('results').replaceChildren();
  $('instant-actions').hidden = true;
  $('shift-actions').hidden = true;
  for (const run of runs) {
    const title = document.createElement('h3');
    title.textContent = run.runtime.toUpperCase();
    $('results').append(title);
    if (run.status !== 'completed') {
      const p = document.createElement('p');
      p.textContent = run.error;
      $('results').append(p);
      continue;
    }
    const last = run.result.steps.at(-1),
      value = last.result;
    const h = document.createElement('p');
    h.className = 'result-value';
    const current = value.value?.current;
    $('instant-actions').hidden = !(current || value.value?.instant);
    if (current) {
      h.textContent =
        current.local +
        (current.fraction === '0' ? '' : '.' + current.fraction) +
        (current.leap === 'inserted' ? ' · inserted second after this clock second' : '') +
        ' · ' +
        current.zone;
    } else if (value.value?.literal) h.textContent = value.value.literal.text;
    else if (value.value?.number) h.textContent = seconds(value.value.number);
    else if (value.outcome === 'derived') {
      h.textContent = value.derivedClaim.text;
      $('shift-actions').hidden = false;
    } else
      h.textContent =
        value.outcome === 'failure' || value.outcome === 'diagnostic'
          ? value.reason
          : value.outcome === 'assessment'
            ? `${value.assessment.disposition} · ${value.assessment.zoneMapping?.cardinality ?? 'UTC projection'}`
            : value.target.kind === 'typedNull'
              ? `null<${value.target.of}> · ${value.target.reason}`
              : value.target.text;
    const pre = document.createElement('pre');
    pre.textContent = JSON.stringify(last, null, 2);
    $('results').append(h);
    if (current) {
      const detail = document.createElement('p');
      detail.textContent =
        'UTC offset ' + current.offsetSeconds + ' s · ' + seconds(current.tai) + ' since 1970 TAI';
      $('results').append(detail);
    }
    $('results').append(pre);
    $('authority').textContent = run.result.authority
      ? JSON.stringify(run.result.authority, null, 2)
      : 'No authority loaded.';
  }
}

let worker, timer;
function cancelRun() {
  clearTimeout(timer);
  worker?.terminate();
  busy = false;
  $('run').disabled = false;
}
$('operation-form').addEventListener('submit', (event) => {
  event.preventDefault();
  if (busy) return;
  const status = $('status');
  if (program.length >= 8) {
    status.textContent = 'Eight steps reached. Start a new chain.';
    return;
  }
  const requestText = $('request').value;
  const shift = $('operation').value === 'shiftCivilDay';
  const source =
    shift || $('operation').value === 'resolve' || !$('source').value ? null : Number($('source').value);
  const elapsed = $('operation').value.endsWith('Elapsed');
  const index = $('elapsed-from').value;
  const step =
    $('operation').value === 'materializeElapsed'
      ? { requestText, materializeElapsed: true, source: Number($('instant-from').value) }
      : elapsed
        ? { requestText, elapsed: true, source: index ? Number(index) : null }
        : shift
          ? { requestText, civilDay: true }
          : { requestText, source };
  const next = [...program, step],
    text = JSON.stringify({ steps: next });
  if (new TextEncoder().encode(text).length > 262144) {
    status.textContent = 'Program exceeds 256 KiB. Start a new chain.';
    return;
  }
  const ticket = ++sequence;
  busy = true;
  $('run').disabled = true;
  status.textContent = 'Running…';
  const fail = () => {
    if (ticket === sequence) {
      cancelRun();
      status.textContent = 'Worker unavailable or timed out. Chain unchanged.';
    }
  };
  try {
    worker = new Worker(new URL('./wtc-worker.mjs', import.meta.url), { type: 'module' });
    timer = setTimeout(fail, 10000);
    worker.onerror = fail;
    worker.onmessage = ({ data }) => {
      if (ticket !== sequence) return;
      cancelRun();
      render([data]);
      if (data.status !== 'completed') {
        status.textContent = 'Run failed. Chain unchanged.';
        return;
      }
      program = next;
      latest = data.result.steps;
      sources(true);
      for (const box of document.querySelectorAll('input[name=loss]')) box.checked = false;
      update();
      $('history').textContent = JSON.stringify(
        latest.map((x, i) => ({ step: i + 1, request: program[i], work: x.result.work, trace: x.trace })),
        null,
        2,
      );
      status.textContent = 'Completed step ' + latest.length + '. See history for the submitted request.';
    };
    worker.postMessage(text);
  } catch {
    fail();
  }
});
$('operation-form').addEventListener('input', (event) => {
  if (busy) {
    cancelRun();
    sequence++;
  }
  if (event.target.id === 'request') {
    $('status').textContent = 'Request JSON edited. Previous results remain visible.';
    $('description').textContent =
      $('operation').value === 'shiftCivilDay'
        ? 'Run the edited civil-day request without a timezone lookup.'
        : 'Run the edited JSON with the selected prior state.';
  } else update();
});
$('build').addEventListener('click', () => {
  cancelRun();
  sequence++;
  update();
});
function useShift(operation) {
  const claim = latest.at(-1)?.result.derivedClaim;
  if (busy || !claim) return;
  $('operation').value = operation;
  $('claim').value = claim.text;
  update();
  $('status').textContent = 'Derived claim copied. Run to apply the selected operation.';
  $('run').focus();
}
function continueInstant(format) {
  if (busy) return;
  $('operation').value = format ? 'materializeElapsed' : 'shiftElapsed';
  $(format ? 'instant-from' : 'elapsed-from').value = String(latest.length - 1);
  update();
  $(format ? 'instant-form' : 'run').focus();
}
$('format-instant').addEventListener('click', () => continueInstant(true));
$('shift-instant').addEventListener('click', () => continueInstant(false));
$('shift-again').addEventListener('click', () => useShift('shiftCivilDay'));
$('assess-shift').addEventListener('click', () => useShift('resolve'));
$('reset').addEventListener('click', clear);
$('example').addEventListener('change', clear);
clear();
