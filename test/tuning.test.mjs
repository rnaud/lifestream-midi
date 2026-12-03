import test from 'node:test';
import assert from 'node:assert/strict';
import {renderAudio} from '../src/synth.js';
test('plucked strings stay within two cents from C3 through C5 at both playback rates',()=>{
for(const instrument of ['cedarPluck','wirePluck'])for(const sampleRate of [32000,44100])for(const pitch of [48,60,72]){
const song={duration:1,bpm:120,notes:[{channel:0,program:24,pitch,start:0,duration:1,velocity:.8}],parts:[{channel:0,programs:[24]}],automation:Array.from({length:16},()=>[{time:0,volume:.8,expression:1,pan:.5,bend:0,modulation:0}])};
const a=renderAudio(song,{sampleRate,space:0,resonance:0,expression:0,arrangement:false,mix:{0:{instrument}}}).left;
const expected=sampleRate/(440*2**((pitch-69)/12)),scores=[];
for(let lag=Math.floor(expected*.95);lag<=Math.ceil(expected*1.05);lag++){let cross=0,aa=0,bb=0;for(let i=Math.floor(sampleRate*.05);i<sampleRate*.3;i++){cross+=a[i]*a[i+lag];aa+=a[i]**2;bb+=a[i+lag]**2;}scores.push({lag,score:cross/Math.sqrt(aa*bb)});}
const best=scores.reduce((a,b)=>a.score>b.score?a:b),k=scores.indexOf(best),l=scores[k-1]?.score,c=best.score,r=scores[k+1]?.score,sub=.5*(l-r)/(l-2*c+r),period=best.lag+sub;
const cents=1200*Math.log2(expected/period);
assert.ok(Number.isFinite(cents)&&Math.abs(cents)<2,`${instrument} at ${pitch}/${sampleRate}: ${cents} cents`);
}
});
