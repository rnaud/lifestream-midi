import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { collectionOf, collectionTracks, collectionVariants } from '../src/collections.js';
import { parseMidi } from '../src/midi.js';
import { renderAudio } from '../src/synth.js';
const library=JSON.parse(await readFile(new URL('../public/library/index.json',import.meta.url)));
test('collection filtering keeps soundtrack variants, remixes and imports separate',()=>{
  assert.equal(collectionTracks(library,[],'oot').length,171);
  assert.equal(collectionTracks(library,[],'ff7','GM').length,94);
  assert.deepEqual(collectionVariants(library,'oot'),['All','Arrangements','Remixes']);
  const remixes=collectionTracks(library,[],'oot','Remixes','lost woods');
  assert.ok(remixes.length>0&&remixes.every(t=>t.title.includes('Lost Woods')&&t.title.includes('Remix')));
  assert.ok(collectionTracks(library,[],'oot','All','title theme').length>=3);
  const imported=[{id:'personal',title:'Title Theme',variant:'Imported'}];
  assert.deepEqual(collectionTracks(library,imported,'imported'),imported);
  assert.equal(collectionOf({variant:'Demo'}),'demo');
});
test('Ocarina of Time title, harp and dense ensemble pieces render valid audio',async()=>{
  for(const title of ['Title Theme 1','Fairy Fountain 1','Gerudo Valley 1']){
    const entry=library.find(item=>item.collection==='oot'&&item.title===title);
    assert.ok(entry,title);
    const song=parseMidi(await readFile(new URL('../public'+entry.file,import.meta.url)));
    const result=renderAudio(song,{sampleRate:16000,maxDuration:15});
    assert.ok(result.stats.rms>0.001,title);
    assert.ok(result.left.every(n=>Number.isFinite(n)&&Math.abs(n)<=.881),title);
  }
});
