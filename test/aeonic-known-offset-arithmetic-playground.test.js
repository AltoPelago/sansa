import test from 'node:test';
import assert from 'node:assert/strict';
import { Worker } from 'node:worker_threads';
import { OFFSET_ARITHMETIC_EXAMPLES as examples } from '../tools/playground/offset-arithmetic-examples.mjs';
import { continueArithmetic, prepareOffsetShiftAmount, describeArithmeticInput, offsetArithmeticFacts, validateArithmeticInput } from '../tools/playground/arithmetic-model.mjs';
import { evaluateArithmeticPlayground } from '../tools/playground/arithmetic-evaluator.mjs';
const run = (request, lane = 'offsetArithmetic') => evaluateArithmeticPlayground({ lane, requestText: JSON.stringify(request) });
const example = id => examples.find(e => e.id === id).request;
test('offset arithmetic playground supports exact sets and reusable numerical differences', () => {
  for (const e of examples) assert.equal(run(e.request).outcome, ['offset-difference-period', 'offset-shift-unknown', 'offset-shift-boundary'].includes(e.id) ? 'diagnostic' : 'value', e.id);
  const difference = run(example('offset-difference-fraction'));
  assert.deepEqual(difference.value.number, { category: 'exactNumber', coefficient: '125', exponent: '-3' });
  assert.ok(offsetArithmeticFacts(difference).some(([k,v]) => k === 'Left current offset' && v === '+01:00'));
  const shifted = run(prepareOffsetShiftAmount(difference.value));
  assert.equal(shifted.value.temporal.pieces[0].at, '2024-03-01T09:00:00.125');
  assert.equal(run(continueArithmetic(difference.value, 'finite', 'multiply'), 'finite').value.number.coefficient, '375');
  const converted = run(continueArithmetic(shifted.value, 'offset', 'convert'), 'offset');
  assert.deepEqual(converted.value, shifted.value);
  const history = run(example('offset-shift-history')).value.history;
  assert.equal(history.approximation, 'approximation-declared');
  assert.throws(() => validateArithmeticInput({ lane: 'offsetArithmetic', requestText: '{}', outputPolicyText: '{}' }), TypeError);
  assert.throws(() => continueArithmetic(difference.value, 'offsetArithmetic', 'shiftClock'), TypeError);
});
test('wide offset continuation stays compact, preserves every interval and updates descriptions', () => {
  const value = { temporal: { category: 'knownOffsetDateTimeSet', offset: '+01:00', pieces: Array.from({ length: 320 }, (_, i) => {
    const clock = String(Math.floor(i / 60)).padStart(2, '0') + ':' + String(i % 60).padStart(2, '0');
    return { kind: 'interval', start: '2024-03-01T' + clock + ':00', end: '2024-03-01T' + clock + ':30', includeStart: true, includeEnd: false };
  }) }, originDateGranularity: 'month', originClockForm: 'minute', history: { clamping: 'clamping-declared', approximation: 'approximation-declared' }, originalOffset: 'Z' };
  const saved = structuredClone(value), q = continueArithmetic(value, 'offsetArithmetic', 'shiftClock');
  assert.ok(Buffer.byteLength(JSON.stringify(q)) < 65536); const result = run(q);
  assert.equal(result.outcome, 'value'); assert.equal(result.value.temporal.pieces.length, 320);
  assert.deepEqual(value, saved); assert.equal(result.value.originalOffset, 'Z');
  const edited = structuredClone(example('offset-shift-midnight')); edited.input.amount.number.value = '-2.5';
  assert.match(describeArithmeticInput('offsetArithmetic', JSON.stringify(edited)), /-2\.5 coordinate seconds in its current offset frame/);
  const exact = prepareOffsetShiftAmount({ number: { category: 'exactNumber', coefficient: '125', exponent: '-3' }, history: 'approximation-declared' });
  assert.match(describeArithmeticInput('offsetArithmetic', JSON.stringify(exact)), /125 × 10\^-3/);
  assert.equal(run(exact).value.history.approximation, 'approximation-declared');
});
test('offset arithmetic worker uses portable text ingress without process or Buffer', async t => {
  const url = new URL('../tools/playground/arithmetic-worker.mjs', import.meta.url).href;
  const worker = new Worker("const {parentPort}=require('node:worker_threads');globalThis.Buffer=undefined;globalThis.process=undefined;globalThis.self={postMessage:x=>parentPort.postMessage(x)};import(" + JSON.stringify(url) + ").then(()=>parentPort.on('message',data=>self.onmessage({data}))).catch(e=>{throw e});", { eval: true });
  t.after(() => worker.terminate());
  const response = await new Promise((resolve,reject) => { const timer = setTimeout(() => reject(Error('Worker timed out')), 8000);
    worker.once('error', e => {clearTimeout(timer);reject(e);}); worker.once('message', r => {clearTimeout(timer);resolve(r);});
    worker.postMessage({ lane: 'offsetArithmetic', requestText: JSON.stringify(example('offset-shift-midnight')) }); });
  assert.equal(response.status, 'completed'); assert.equal(response.result.value.temporal.offset, '+01:00');
  assert.equal(response.result.value.temporal.pieces[0].at, '2024-03-02T00:00:00.1');
});

import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import * as model from '../tools/playground/arithmetic-model.mjs';
test('actual offset page handlers preserve numerical and temporal bundles across explicit lanes', () => {
  class Element {
    constructor() { this.value='';this.hidden=false;this.children=[];this.listeners={};this.dataset={};this.text=''; }
    set textContent(v) {this.text=String(v);this.children=[];} get textContent(){return this.text+this.children.map(c=>c.textContent).join('');}
    replaceChildren(...children){this.text='';this.children=children;} append(...children){this.children.push(...children);}
    setAttribute(){} addEventListener(k,f){this.listeners[k]=f;} dispatch(k){this.listeners[k]?.({preventDefault(){}});} focus(){}
  }
  const nodes=new Map(),workers=[],buttons=['shiftClock','difference','convert','multiply','materialize'].map(op=>{const b=new Element();b.dataset.continue=op;return b;});
  const document={getElementById(id){if(!nodes.has(id))nodes.set(id,new Element());return nodes.get(id);},createElement:()=>new Element(),querySelectorAll:()=>buttons,addEventListener(){}};
  class PendingWorker {constructor(){workers.push(this);}postMessage(input){this.input=input;}terminate(){}}
  let source=readFileSync(new URL('../tools/playground/arithmetic.mjs',import.meta.url),'utf8');
  source=source.slice(source.indexOf('const $ =')).replace('import.meta.url',JSON.stringify(new URL('../tools/playground/arithmetic.mjs',import.meta.url).href));
  vm.runInNewContext(source,{...model,document,Worker:PendingWorker,URL,setTimeout:()=>1,clearTimeout(){}});
  const node=id=>document.getElementById(id);
  const render=()=>{node('run').dispatch('click');const worker=workers.at(-1),result=evaluateArithmeticPlayground(worker.input);worker.onmessage({data:{status:'completed',result}});return result;};
  const start=()=>{node('lane').value='offsetArithmetic';node('request').value=JSON.stringify(model.VALUE_EXAMPLES.find(e=>e.id==='offset-difference-fraction').request);node('request').dispatch('input');return render();};
  const difference=start();assert.equal(node('offset-amount-result').hidden,false);assert.match(node('result').textContent,/Left current offset/);
  node('offset-amount-result').dispatch('click');let q=JSON.parse(node('request').value);assert.deepEqual(q.input.amount,difference.value);assert.equal(node('lane').value,'offsetArithmetic');
  const shifted=render();assert.equal(node('offset-convert-result').hidden,false);assert.equal(node('offset-amount-result').hidden,true);
  node('offset-convert-result').dispatch('click');q=JSON.parse(node('request').value);assert.equal(node('lane').value,'offset');assert.deepEqual(q.input.value,shifted.value);assert.equal(render().outcome,'value');
  start();node('number-result').dispatch('click');q=JSON.parse(node('request').value);assert.equal(node('lane').value,'finite');assert.deepEqual(q.input.left,difference.value);assert.equal(render().value.number.coefficient,'375');
});
