import test from 'node:test';
import assert from 'node:assert/strict';
import { Worker } from 'node:worker_threads';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { OFFSET_MATERIALIZATION_EXAMPLES as examples } from '../tools/playground/offset-materialization-examples.mjs';
import * as model from '../tools/playground/arithmetic-model.mjs';
import { evaluateArithmeticPlayground } from '../tools/playground/arithmetic-evaluator.mjs';
const run = (request, lane = 'offsetMaterialization') => evaluateArithmeticPlayground({ lane, requestText: JSON.stringify(request) });
const example = id => examples.find(e => e.id === id).request;

test('materialization playground executes the real API, renders literals and retains complete bundles', () => {
  for (const e of examples) {
    const result = run(e.request), rejected = ['offset-materialize-no-widening', 'offset-materialize-no-narrowing', 'offset-materialize-unknown'].includes(e.id);
    assert.equal(result.outcome, rejected ? 'diagnostic' : 'value', e.id);
    if (rejected) { assert.equal('value' in result, false); assert.equal('literal' in result, false); }
  }
  const result = run(example('offset-materialize-history'));
  assert.equal(result.literal, '2024-03-01T10:30:00.5+02:00');
  assert.equal(result.value.originalOffset, '+01:00');
  assert.ok(model.knownOffsetFacts(result).some(([name, value]) => name === 'Current offset' && value === '+02:00'));
  const converted = run(model.continueArithmetic(result.value, 'offset', 'convert'), 'offset');
  assert.equal(converted.value.temporal.pieces[0].at, '2024-03-01T08:30:00.5');
  const materialized = run(model.prepareOffsetMaterialization(converted.value));
  assert.equal(materialized.literal, '2024-03-01T08:30:00.5Z');
  assert.deepEqual(materialized.value.history, result.value.history);
  assert.throws(() => model.validateArithmeticInput({ lane: 'offsetMaterialization', requestText: '{}', outputPolicyText: '{}' }), TypeError);
  assert.throws(() => model.prepareOffsetMaterialization({ number: { category: 'finiteNumber', value: '1' } }), TypeError);
});

test('a full leap-year result repeats compactly without losing pieces, selectors or metadata', () => {
  const first = run(example('offset-materialize-year')), saved = structuredClone(first.value);
  const request = model.continueArithmetic(first.value, 'offsetMaterialization', 'materialize', first.metadata.effectivePolicy);
  assert.ok(Buffer.byteLength(JSON.stringify(request)) < 65536);
  const again = run(request); assert.equal(again.literal, '2024-T09:30Z'); assert.equal(again.value.temporal.pieces.length, 366);
  assert.deepEqual(again.value, first.value); assert.deepEqual(first.value, saved);
  const edited = structuredClone(example('offset-materialize-minute')); edited.input.policy.clockForm = 'second';
  assert.match(model.describeArithmeticInput('offsetMaterialization', JSON.stringify(edited)), /day\/second form in its current offset frame/);
  assert.equal(run(edited).reason, 'unrepresentable_result');
});

test('materialization worker uses portable text ingress without Node globals', async t => {
  const url = new URL('../tools/playground/arithmetic-worker.mjs', import.meta.url).href;
  const worker = new Worker("const {parentPort}=require('node:worker_threads');globalThis.Buffer=undefined;globalThis.process=undefined;globalThis.self={postMessage:x=>parentPort.postMessage(x)};import(" + JSON.stringify(url) + ").then(()=>parentPort.on('message',data=>self.onmessage({data}))).catch(e=>{throw e});", { eval: true });
  t.after(() => worker.terminate());
  const response = await new Promise((resolve,reject) => { const timer=setTimeout(()=>reject(Error('Worker timed out')),8000);
    worker.once('error',e=>{clearTimeout(timer);reject(e);}); worker.once('message',r=>{clearTimeout(timer);resolve(r);});
    worker.postMessage({ lane: 'offsetMaterialization', requestText: JSON.stringify(example('offset-materialize-fraction')) }); });
  assert.equal(response.status,'completed'); assert.equal(response.result.literal,'2024-03-01T09:30:00.125+00:00');
});

test('actual page handlers repeat materialization and continue through conversion and arithmetic', () => {
  class Element {
    constructor(){this.value='';this.hidden=false;this.children=[];this.listeners={};this.dataset={};this.text='';}
    set textContent(v){this.text=String(v);this.children=[];} get textContent(){return this.text+this.children.map(c=>c.textContent).join('');}
    replaceChildren(...children){this.text='';this.children=children;} append(...children){this.children.push(...children);}
    setAttribute(){} addEventListener(k,f){this.listeners[k]=f;} dispatch(k){this.listeners[k]?.({preventDefault(){}});} focus(){}
  }
  const nodes=new Map(), workers=[], buttons=['materialize','shiftClock','difference','convert'].map(op=>{const b=new Element();b.dataset.continue=op;return b;});
  const document={getElementById(id){if(!nodes.has(id))nodes.set(id,new Element());return nodes.get(id);},createElement:()=>new Element(),querySelectorAll:()=>buttons,addEventListener(){}};
  class PendingWorker{constructor(){workers.push(this);}postMessage(input){this.input=input;}terminate(){}}
  let source=readFileSync(new URL('../tools/playground/arithmetic.mjs',import.meta.url),'utf8');
  source=source.slice(source.indexOf('const $ =')).replace('import.meta.url',JSON.stringify(new URL('../tools/playground/arithmetic.mjs',import.meta.url).href));
  vm.runInNewContext(source,{...model,document,Worker:PendingWorker,URL,setTimeout:()=>1,clearTimeout(){}});
  const node=id=>document.getElementById(id), render=()=>{node('run').dispatch('click');const w=workers.at(-1),result=evaluateArithmeticPlayground(w.input);w.onmessage({data:{status:'completed',result}});return result;};
  const start=id=>{node('lane').value='offsetMaterialization';node('request').value=JSON.stringify(example(id));node('request').dispatch('input');return render();};
  const first=start('offset-materialize-year');assert.match(node('result').textContent,/2024-T09:30Z/);assert.equal(node('result-mode-field').hidden,true);
  buttons[0].dispatch('click');let request=JSON.parse(node('request').value);assert.deepEqual(request.input.value,first.value);assert.equal(request.input.policy.dateGranularity,'year');assert.ok(node('request').value.length<65536);assert.deepEqual(render(),first);
  const fractional=start('offset-materialize-fraction');node('offset-convert-result').dispatch('click');request=JSON.parse(node('request').value);assert.equal(node('lane').value,'offset');assert.deepEqual(request.input.value,fractional.value);
  const converted=render();node('offset-materialize-result').dispatch('click');request=JSON.parse(node('request').value);assert.equal(node('lane').value,'offsetMaterialization');assert.deepEqual(request.input.value,converted.value);assert.equal(render().literal,'2024-03-01T09:30:00.125Z');
  node('offset-shift-result').dispatch('click');assert.equal(node('lane').value,'offsetArithmetic');assert.equal(render().value.temporal.pieces[0].at,'2024-03-01T09:30:00.325');
  start('offset-materialize-no-widening');assert.equal(node('continue').hidden,true);assert.match(node('result').textContent,/unrepresentable_result/);
});
