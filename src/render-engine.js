import { renderAudio } from './synth.js';
import { loadWasmSynth } from './wasm-synth.js';

export async function renderWithBestEngine(song,options={},progress=()=>{},load=loadWasmSynth){
  const started=performance.now();
  progress({progress:0,stage:'Preparing audio engine'});
  let accelerator=null;
  try { accelerator=await load(); } catch { /* Network/compatibility fallback. */ }
  let result;
  try { result=renderAudio(song,options,progress,accelerator); }
  catch(error){
    if(!accelerator)throw error;
    // A trap or memory limit must not leave a partially rendered mix in playback.
    accelerator=null;
    progress({progress:0,stage:'Using compatible audio engine'});
    result=renderAudio(song,options,progress);
  }
  result.stats.renderSeconds=(performance.now()-started)/1000;
  return result;
}
