import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createWasmSynth,loadWasmSynth} from '../src/wasm-synth.js';
import {renderAudio} from '../src/synth.js';
import {renderWithBestEngine} from '../src/render-engine.js';
import {instruments} from '../src/instruments.js';
import {parseMidi} from '../src/midi.js';
import {createDemo} from '../scripts/demo.mjs';
const bytes=await readFile(new URL('../src/voice.wasm',import.meta.url));
const module=await WebAssembly.compile(bytes);
const create=()=>createWasmSynth(new WebAssembly.Instance(module));
const song=parseMidi(createDemo());
// Include automation changes inside notes, short connected lines, and overlapping chords.
for(const auto of song.automation)auto.push({...auto[0],time:.25,bend:1.25,modulation:.6,expression:.5,pan:.2},{...auto[0],time:1.1,bend:-1,pan:.8});
function compare(a,b){
  for(const side of ['left','right']){
    assert.equal(a[side].length,b[side].length);
    let error=0,peakError=0;
    for(let i=0;i<a[side].length;i++){
      assert.ok(Number.isFinite(b[side][i]));const d=a[side][i]-b[side][i];error+=d*d;peakError=Math.max(peakError,Math.abs(d));
    }
    assert.ok(Math.sqrt(error/a[side].length)<1e-6,`RMS difference ${Math.sqrt(error/a[side].length)}`);
    assert.ok(peakError<2e-5,`Peak difference ${peakError}`);
  }
}
test('WASM preserves every instrument with automation, all palettes and both playback rates',()=>{
  assert.equal(WebAssembly.Module.imports(module).length,0);
  const wasm=create();
  for(const instrument of Object.keys(instruments)){
    const options={sampleRate:16000,maxDuration:3,mix:Object.fromEntries(song.parts.map(p=>[p.channel,{instrument}]))};
    compare(renderAudio(song,options),renderAudio(song,options,()=>{},wasm));
  }
  for(const palette of ['crystal','industrial','nocturne'])for(const sampleRate of [32000,44100]){
    const options={palette,sampleRate,maxDuration:3};
    compare(renderAudio(song,options),renderAudio(song,options,()=>{},wasm));
  }
});
test('WASM arena resets, returned audio survives reuse, and buffers can transfer',()=>{
  const wasm=create(),options={sampleRate:16000,maxDuration:2};
  const first=renderAudio(song,options,()=>{},wasm),saved=first.left.slice();
  const silent=renderAudio(song,{...options,mix:Object.fromEntries(song.parts.map(p=>[p.channel,{mute:true}]))},()=>{},wasm);
  assert.ok(silent.left.every(v=>v===0));assert.deepEqual(first.left,saved);
  assert.deepEqual(renderAudio(song,options,()=>{},wasm).left,saved);
  const transferred=structuredClone(first,{transfer:[first.left.buffer,first.right.buffer]});assert.deepEqual(transferred.left,saved);
  assert.throws(()=>wasm.allocate(18000001,32000,new Float32Array(16385)));
});
test('failed WASM fetch, compilation and runtime fall back to a clean JS render',async()=>{
  const options={sampleRate:16000,maxDuration:2};
  const expected=renderAudio(song,options);
  for(const load of [
    ()=>loadWasmSynth(async()=>{throw new Error('offline');}),
    ()=>loadWasmSynth(async()=>({ok:false,status:404})),
    ()=>loadWasmSynth(async()=>({ok:true,arrayBuffer:async()=>new Uint8Array([1,2,3]).buffer})),
    async()=>({allocate(){throw new RangeError('memory');}}),
    async()=>{const wasm=create();return {...wasm,render(){throw new WebAssembly.RuntimeError('trap');}};}
  ]){
    const actual=await renderWithBestEngine(song,options,()=>{},load);
    assert.equal(actual.stats.backend,'javascript');compare(expected,actual);
  }
  const actual=await renderWithBestEngine(song,options,()=>{},async()=>create());
  assert.equal(actual.stats.backend,'wasm');assert.ok(actual.stats.renderSeconds>0);
});
