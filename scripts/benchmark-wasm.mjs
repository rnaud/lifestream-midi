import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {parseMidi} from '../src/midi.js';
import {renderAudio} from '../src/synth.js';
import {createWasmSynth} from '../src/wasm-synth.js';
const library=JSON.parse(await readFile(new URL('../public/library/index.json',import.meta.url)));
const bytes=await readFile(new URL('../src/voice.wasm',import.meta.url));
const start=performance.now(),module=await WebAssembly.compile(bytes),compileMilliseconds=performance.now()-start;
const results=[],rounds=3;
const median=a=>a.toSorted((a,b)=>a-b)[Math.floor(a.length/2)];
for(const title of ['Prelude',"Tifa's Theme",'Opening ~ Bombing Mission','Title Theme 1','Gerudo Valley 1','Lost Woods 2']){
  const item=library.find(e=>e.title===title&&(e.variant==='GM'||e.collection==='oot'));
  const song=parseMidi(await readFile(new URL('../public'+item.file,import.meta.url)));
  for(const useWasm of [false,true])renderAudio(song,{sampleRate:32000,maxDuration:2},()=>{},useWasm?createWasmSynth(new WebAssembly.Instance(module)):null);
  const times={javascript:[],wasm:[]};let peakError=0,error=0,samples=0;
  for(let round=0;round<rounds;round++){
    const outputs={};
    for(const backend of round%2?['wasm','javascript']:['javascript','wasm']){
      const t=performance.now();
      outputs[backend]=renderAudio(song,{sampleRate:32000},()=>{},backend==='wasm'?createWasmSynth(new WebAssembly.Instance(module)):null);
      times[backend].push((performance.now()-t)/1000);
    }
    if(round===rounds-1)for(const side of ['left','right'])for(let i=0;i<outputs.wasm[side].length;i++){
      const d=outputs.wasm[side][i]-outputs.javascript[side][i];
      if(!Number.isFinite(d))throw new Error('Invalid samples');
      error+=d*d;samples++;peakError=Math.max(peakError,Math.abs(d));
    }
  }
  const js=median(times.javascript),wasm=median(times.wasm),result={title,audioSeconds:song.duration+4,javascriptSeconds:js,wasmSeconds:wasm,speedup:js/wasm,peakSampleDifference:peakError,rmsSampleDifference:Math.sqrt(error/samples),trials:times};
  if(result.rmsSampleDifference>1e-6||peakError>2e-5)throw new Error('Audio differs: '+title);
  results.push(result);console.log(`${title}: ${js.toFixed(3)}s → ${wasm.toFixed(3)}s (${result.speedup.toFixed(2)}×), max Δ ${peakError}`);
}
await mkdir(new URL('../artifacts/',import.meta.url),{recursive:true});
await writeFile(new URL('../artifacts/wasm-benchmark.json',import.meta.url),JSON.stringify({runtime:process.version,platform:process.platform,architecture:process.arch,wasmBytes:bytes.length,compileMilliseconds,rounds,sampleRate:32000,results},null,2));
