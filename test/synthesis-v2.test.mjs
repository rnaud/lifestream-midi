import test from 'node:test';
import assert from 'node:assert/strict';
import { renderAudio, createRenderPlan, coupleBodies } from '../src/synth.js';
import { instruments, palettes } from '../src/instruments.js';

function song(notes,duration=1){return {duration,bpm:120,notes:notes.map(n=>({duration:.4,velocity:.8,program:0,...n})).sort((a,b)=>a.start-b.start),parts:[...new Set(notes.map(n=>n.channel))].map(channel=>({channel,programs:[0],name:'test'})),automation:Array.from({length:16},()=>[{time:0,volume:.8,expression:1,pan:.5,bend:0,modulation:0}])};}
const energy=(data,start,end)=>data.slice(start,end).reduce((sum,n)=>sum+n*n,0);
test('all nineteen voices produce distinct, finite, non-silent stereo waveforms',()=>{
  const source=song([{channel:0,pitch:60,start:0}]),fingerprints=new Set();
  for(const id of Object.keys(instruments)){
    const audio=renderAudio(source,{sampleRate:16000,space:0,mix:{0:{instrument:id}}});
    assert.ok(audio.stats.rms>.0001,id);assert.ok(audio.left.every(n=>Number.isFinite(n)&&Math.abs(n)<=.881),id);
    fingerprints.add(Array.from(audio.left.slice(1000,1100)).map(n=>n.toFixed(5)).join(','));
  }
  assert.equal(fingerprints.size,19);
});
test('palettes change instrument allocation and manual choices take precedence without changing notes',()=>{
  const source=song([{channel:0,pitch:60,start:0},{channel:1,pitch:36,start:0,program:33}]);
  const original=JSON.stringify(source.notes),plans=Object.keys(palettes).map(palette=>createRenderPlan(source,{palette}));
  assert.equal(new Set(plans.map(p=>p.plan[0].instrument)).size,3);
  const manual=createRenderPlan(source,{palette:'industrial',mix:{0:{instrument:'woodMallet',role:'arpeggio'}}});
  assert.equal(manual.plan[0].instrument,'woodMallet');assert.equal(manual.plan[0].role,'arpeggio');assert.equal(JSON.stringify(source.notes),original);
});
test('shared bodies ring after excitation and couple simultaneous excitation nonlinearly',()=>{
  const n=8000,pitchClasses=Array(12).fill(1);
  function body(amplitude){const l=new Float32Array(n),r=new Float32Array(n),w=new Float32Array(n),m=new Float32Array(n);w[0]=amplitude;coupleBodies(l,r,w,m,pitchClasses,16000,1);return l;}
  const a=body(.5),b=body(1);assert.ok(energy(a,100,2000)>0);
  assert.ok(Math.abs(b[10]-2*a[10])>1e-7);
});
test('closed hi-hats choke open hats while percussion remains deterministic',()=>{
  const open={channel:9,pitch:46,start:0,duration:.1};
  const a=renderAudio(song([open]),{sampleRate:16000,space:0,resonance:0});
  const b=renderAudio(song([open,{channel:9,pitch:42,start:.1,duration:.1}]),{sampleRate:16000,space:0,resonance:0});
  assert.ok(energy(b.left,4800,7000)<energy(a.left,4800,7000)*.1);
  const c=renderAudio(song([open]),{sampleRate:16000,space:0,resonance:0});assert.deepEqual(a.left,c.left);
});
test('expression strength changes rendered articulation; silent/muted output stays silent',()=>{
  const source=song([{channel:0,pitch:72,start:0,duration:.8,program:73}]);
  const a=renderAudio(source,{sampleRate:16000,expression:0}),b=renderAudio(source,{sampleRate:16000,expression:1});
  assert.notDeepEqual(a.left,b.left);
  const silent=renderAudio(source,{sampleRate:16000,resonance:1,mix:{0:{mute:true}}});assert.ok(silent.left.every(n=>n===0));
});
