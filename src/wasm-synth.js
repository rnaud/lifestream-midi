// One module/linear-memory arena per render worker. No threads or shared memory.
const ENGINES={fm:0,string:1,modal:2,air:4,bow:5,pulse:6,bass:7};
const ALIGN=8, BASE=65536, MAX_FRAMES=18000000, MAX_PARTIALS=8;
const align=n=>Math.ceil(n/ALIGN)*ALIGN;
export function createWasmSynth(instance){
  const {memory,voice}=instance.exports;
  if(!(memory instanceof WebAssembly.Memory)||typeof voice!=='function')throw new Error('Invalid synthesis module.');
  let offsets, length, frameBuffers;
  function allocate(frames,sampleRate,sine){
    if(!Number.isInteger(frames)||frames<=0||frames>MAX_FRAMES)throw new Error('Invalid synthesis buffer size.');
    length=frames; let at=BASE;offsets={};
    const reserve=(name,bytes)=>{offsets[name]=at;at+=align(bytes);};
    for(const name of ['left','right','wood','metal'])reserve(name,frames*4);
    reserve('table',sine.byteLength);reserve('config',32*8);
    for(const name of ['ratios','harmonics','partials','decays'])reserve(name,MAX_PARTIALS*8);
    reserve('controls',Math.ceil(frames/64)*(6+MAX_PARTIALS)*8);
    reserve('ring',(Math.ceil(sampleRate/8)+4)*4);
    const pages=Math.ceil(at/65536);
    if(pages>8192)throw new Error('Synthesis memory limit exceeded.');
    if(pages>memory.buffer.byteLength/65536)memory.grow(pages-memory.buffer.byteLength/65536);
    // Reusing an arena must not leak notes or resonator state into the next song.
    new Uint8Array(memory.buffer,BASE,at-BASE).fill(0);
    new Float32Array(memory.buffer,offsets.table,sine.length).set(sine);
    frameBuffers=Object.fromEntries(['left','right','wood','metal'].map(name=>[name,new Float32Array(memory.buffer,offsets[name],frames)]));
    return frameBuffers;
  }
  function prepare(count,ratios,harmonics,partials,decays,ring){
    if(count>length||harmonics.length>MAX_PARTIALS)throw new Error('Voice exceeds synthesis arena.');
    for(const [key,values] of Object.entries({ratios,harmonics,partials,decays}))new Float64Array(memory.buffer,offsets[key],values.length).set(values);
    new Float32Array(memory.buffer,offsets.ring,ring.length).set(ring);
    return new Float64Array(memory.buffer,offsets.controls,Math.ceil(count/64)*(6+harmonics.length));
  }
  function render(config,engine,body,start,count,sampleRate){
    if(start<0||count<0||start+count>length)throw new Error('Voice exceeds output buffer.');
    const packed=new Float64Array(memory.buffer,offsets.config,32);
    packed.fill(0);packed.set([ENGINES[engine]??3,...config]);
    voice(offsets.left,offsets.right,offsets[body],start,count,sampleRate,offsets.table,offsets.config,offsets.ratios,offsets.harmonics,offsets.partials,offsets.decays,offsets.controls,offsets.ring);
  }
  return {allocate,prepare,render};
}

export async function loadWasmSynth(fetcher=fetch){
  // ArrayBuffer instantiation also works on hosts with an incorrect .wasm MIME type.
  const response=await fetcher(new URL('./voice.wasm',import.meta.url));
  if(!response.ok)throw new Error(`Synthesis module unavailable (${response.status}).`);
  const {instance}=await WebAssembly.instantiate(await response.arrayBuffer(),{});
  return createWasmSynth(instance);
}
