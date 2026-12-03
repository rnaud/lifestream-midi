import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {interpretations,interpretationFor,interpretationMix,releaseAuthoredVoices} from '../src/interpretations.js';
import {parseMidi} from '../src/midi.js';
import {analyzeSong} from '../src/arrangement.js';
import {instruments} from '../src/instruments.js';
import {createRenderPlan,renderAudio} from '../src/synth.js';
import {createWasmSynth} from '../src/wasm-synth.js';
const library=JSON.parse(await readFile(new URL('../public/library/index.json',import.meta.url)));
const wasm=createWasmSynth(await WebAssembly.instantiate(await WebAssembly.compile(await readFile(new URL('../src/voice.wasm',import.meta.url)))));
test('five authored interpretations match exact library arrangements and preserve manual choices',async()=>{
  assert.equal(Object.keys(interpretations).length,5);
  for(const [id,preset] of Object.entries(interpretations)){
    const item=library.find(i=>i.id===id),song=parseMidi(await readFile(new URL('../public'+item.file,import.meta.url)));
    assert.equal(interpretationFor(item),preset);
    assert.equal(interpretationFor({...item,variant:'Imported'}),null);
    assert.equal(interpretationFor({...item,id:'different.mid'}),null);
    assert.equal(interpretationFor({...item,bytes:new ArrayBuffer(1)}),null);
    assert.equal(interpretationFor({...item,title:'Another arrangement'}),null);
    const mix=interpretationMix(preset,song);
    assert.deepEqual(Object.keys(preset.parts).sort(),song.parts.map(p=>String(p.channel)).sort());
    for(const [ch,p] of Object.entries(mix)){assert.ok(Number(ch)===9||instruments[p.instrument]);assert.ok(p.gain>0&&p.gain<=1.6);}
    const planned=createRenderPlan(song,{...preset,mix});
    for(const e of planned.plan)assert.equal(e.instrument,e.note.channel===9?'drums':mix[e.note.channel].instrument);
    const first=song.parts[0].channel;mix[first].instrument='velvetOrgan';
    releaseAuthoredVoices(mix,preset,new Set([first]));
    assert.equal(mix[first].instrument,'velvetOrgan');
    for(const p of song.parts.filter(p=>p.channel!==first))assert.equal(mix[p.channel].instrument,'');
    assert.equal(interpretationMix(preset,song)[first].instrument,preset.parts[first].instrument);
  }
});
test('all five full authored arrangements render finite non-silent bounded WASM audio',async()=>{
  for(const [id,preset] of Object.entries(interpretations)){
    const item=library.find(i=>i.id===id),song=parseMidi(await readFile(new URL('../public'+item.file,import.meta.url)));
    const audio=renderAudio(song,{...preset,mix:interpretationMix(preset,song),sampleRate:32000},()=>{},wasm);
    let peak=0,energy=0;
    for(let i=0;i<audio.left.length;i++){assert.ok(Number.isFinite(audio.left[i])&&Number.isFinite(audio.right[i]));peak=Math.max(peak,Math.abs(audio.left[i]),Math.abs(audio.right[i]));energy+=audio.left[i]**2;}
    assert.ok(peak>.01&&peak<=.881,`${id}: peak ${peak}`);assert.ok(energy/audio.left.length>1e-6);
  }
});
test('changing roles keep a stable instrument, while program changes and manual choices are respected',()=>{
  const notes=Array.from({length:16},(_,i)=>({channel:0,program:46,pitch:60+i%8,start:i*.2,duration:.15,velocity:.8}));
  notes.push({channel:0,program:46,pitch:60,start:8,duration:3,velocity:.8},{channel:1,program:73,pitch:84,start:8,duration:1,velocity:.8});
  const song={notes:notes.sort((a,b)=>a.start-b.start),duration:12,bpm:120,parts:[{channel:0,programs:[46]},{channel:1,programs:[73]}]};
  const plan=createRenderPlan(song).plan.filter(e=>e.note.channel===0);
  assert.ok(new Set(plan.map(e=>e.role)).size>1);assert.equal(new Set(plan.map(e=>e.instrument)).size,1);
  const overridden=createRenderPlan(song,{mix:{0:{instrument:'feltKeys',role:'melody'}}}).plan.filter(e=>e.note.channel===0);
  assert.ok(overridden.every(e=>e.instrument==='feltKeys'&&e.role==='melody'));
  const changed={notes:[{channel:0,program:0,pitch:70,start:0,duration:1,velocity:.8},{channel:0,program:73,pitch:72,start:.98,duration:1,velocity:.8}],duration:2,bpm:120,parts:[{channel:0,programs:[0,73]}]};
  assert.equal(analyzeSong(changed).contexts[1].legatoFrom,null);
  assert.deepEqual(createRenderPlan(changed).plan.map(e=>e.instrument),['tineKeys','reedFlute']);
});
