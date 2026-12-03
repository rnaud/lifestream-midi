import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeSong, roleAt, balanceAt } from '../src/arrangement.js';
import { palettes } from '../src/instruments.js';
import { pianoLayout, hitTest } from '../src/visualizer.js';
export function makeSong(notes,duration=4){
  const sorted=notes.map(n=>({velocity:.8,program:0,track:n.channel,duration:.3,...n})).sort((a,b)=>a.start-b.start);
  const channels=[...new Set(sorted.map(n=>n.channel))];
  return {duration,bpm:120,notes:sorted,parts:channels.map(channel=>({channel,name:`Part ${channel}`,programs:[sorted.find(n=>n.channel===channel).program]})),automation:Array.from({length:16},()=>[{time:0,volume:.8,expression:1,pan:.5,bend:0,modulation:0}])};
}
test('arrangement identifies bass, arpeggios, melody and percussion from musical evidence',()=>{
  const notes=[];
  for(let i=0;i<16;i++)notes.push({channel:0,program:46,pitch:60+i%8,start:i*.2,duration:.15});
  notes.push({channel:1,program:73,pitch:84,start:0,duration:1},{channel:1,program:73,pitch:81,start:1.2,duration:1});
  notes.push({channel:2,program:33,pitch:36,start:0,duration:3},{channel:9,pitch:36,start:0,duration:.1});
  const song=makeSong(notes),analysis=analyzeSong(song);
  assert.equal(roleAt(analysis,0,0),'arpeggio');assert.equal(roleAt(analysis,1,0),'melody');
  assert.equal(roleAt(analysis,2,0),'bass');assert.equal(roleAt(analysis,9,0),'percussion');
  assert.equal(roleAt(analysis,0,0,'texture'),'texture');
  assert.equal(analysis.contexts.length,song.notes.length);assert.ok(analysis.phrases.length>=4);
  assert.ok(balanceAt(analysis,0,0,'harmony',palettes.crystal)<balanceAt(analysis,1,0,'melody',palettes.crystal));
  assert.equal(balanceAt(analysis,0,0,'harmony',palettes.crystal,false),1);
});
test('roles evolve with a changing passage and legato is limited to connected lines',()=>{
  const notes=[];
  for(let i=0;i<16;i++)notes.push({channel:0,program:46,pitch:60+i%8,start:i*.2,duration:.15});
  notes.push({channel:0,program:46,pitch:60,start:8,duration:3},{channel:1,program:73,pitch:84,start:8,duration:1},{channel:1,program:73,pitch:86,start:8.98,duration:1});
  const song=makeSong(notes,12),analysis=analyzeSong(song);
  assert.equal(roleAt(analysis,0,0),'arpeggio');assert.equal(roleAt(analysis,0,8),'texture');
  const last=song.notes.findIndex(n=>n.pitch===86);assert.equal(analysis.contexts[last].legatoFrom,84);
  assert.ok(analysis.sections.every((s,i)=>s.end>=s.start&&(!i||s.start===analysis.sections[i-1].end)));
});
test('piano roll uses actual pitch/time geometry and supports voice hit targets',()=>{
  const range={low:48,high:84},a=pianoLayout({pitch:60,start:2,duration:1},0,800,365,range),b=pianoLayout({pitch:72,start:3,duration:2},0,800,365,range);
  assert.ok(b.x>a.x);assert.ok(b.y<a.y);assert.ok(b.w>a.w);
  assert.equal(hitTest([{...a,channel:4}],a.x+1,a.y+1).channel,4);
  assert.equal(hitTest([{...a,channel:4}],0,0),undefined);
});
