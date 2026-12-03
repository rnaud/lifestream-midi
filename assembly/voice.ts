// Sample loop only. JS computes MIDI automation and musical controls every 64 samples.
// All synthesis state is f64; mix/ring buffers and the sine table are f32, like JS.
@inline function numberAt(p: usize, i: i32): f64 { return load<f64>(p + (<usize>i << 3)); }
@inline function wave(table: usize, phase: f64): f64 {
  const p=(phase-Math.floor(phase))*16384, i=<i32>p;
  const a=<f64>load<f32>(table+(<usize>i<<2));
  return a+(<f64>load<f32>(table+(<usize>(i+1)<<2))-a)*(p-i);
}
let seed:u32=1;
@inline function noise():f64 { seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return <f64>seed/2147483648-1; }
// Config layout is documented beside packing in src/synth.js; the bridge prepends the engine number.
export function voice(left:usize,right:usize,body:usize,start:i32,count:i32,sr:f64,table:usize,c:usize,ratios:usize,harmonics:usize,partials:usize,decays:usize,controls:usize,ring:usize):void {
  const engine=<i32>numberAt(c,0), sustained=numberAt(c,1)!=0, hold=numberAt(c,2),attack=numberAt(c,3),amp=numberAt(c,4);
  const releaseFactor=numberAt(c,5),attackFactor=numberAt(c,6),transientFactor=numberAt(c,7),sustainFactor=numberAt(c,8);
  let volume=numberAt(c,9),phase2=numberAt(c,10);
  const detune=numberAt(c,11),drive=numberAt(c,12),send=numberAt(c,13),baseHz=numberAt(c,14),fmRatio=numberAt(c,15),fmIndex=numberAt(c,16),excitation=numberAt(c,17),noteStart=numberAt(c,18);
  const ringSize=<i32>numberAt(c,19),n=<i32>numberAt(c,20),noiseLevel=numberAt(c,23),breath=numberAt(c,24);
  seed=<u32>numberAt(c,21);if(seed==0)seed=1;
  let tailEnv:f64=1,attackNoise:f64=1,transient:f64=1,sustainDecay:f64=1,noiseLP:f64=0,phase:f64=0,ringFilter:f64=0;
  let ringPos:i32=0;
  // Initial ring values are generated in JS. Advance the RNG by those draws.
  for(let i:i32=0;i<ringSize;i++)noise();
  let increment:f64=0,targetVolume:f64=0,panL:f64=0,panR:f64=0,timbre:f64=0,swell:f64=1,stringDelay:f64=2,stringFeedback:f64=0,weights:usize=0;
  for(let j:i32=0;j<count;j++){
    const t=<f64>j/sr;
    if((j&63)==0){
      const block=controls+<usize>(j>>6)*<usize>(8+n)*8;
      increment=numberAt(block,0);targetVolume=numberAt(block,1);panL=numberAt(block,2);panR=numberAt(block,3);timbre=numberAt(block,4);swell=numberAt(block,5);stringDelay=numberAt(block,6);stringFeedback=numberAt(block,7);weights=block+64;
    }
    volume+=(targetVolume-volume)*.003;
    const attackEnv=Math.min(1,t/Math.max(.001,attack));
    if(t>hold)tailEnv*=releaseFactor;
    attackNoise*=attackFactor;transient*=transientFactor;sustainDecay*=sustainFactor;
    const env=attackEnv*(2-attackEnv)*tailEnv*swell;
    let sample:f64=0;
    if(engine==0){
      const budget=Math.max(0,(sr*.42/(increment*sr)-1)/(fmRatio*12));
      const indexFM=Math.min(budget,fmIndex*timbre*(.2+.8*transient)*(.7+excitation));
      sample=wave(table,phase+indexFM*wave(table,phase*fmRatio))*sustainDecay;
      if(baseHz*3<sr*.42)sample+=wave(table,phase*3)*.06*timbre*transient;
    }else if(engine==1){
      const delay=stringDelay,read=(ringPos-delay+ringSize)%ringSize;
      const a=<i32>Math.floor(read),f=read-a;
      sample=<f64>load<f32>(ring+(<usize>a<<2))*(1-f)+<f64>load<f32>(ring+(<usize>((a+1)%ringSize)<<2))*f;
      ringFilter+=(sample-ringFilter)*(.45+timbre*.48);
      store<f32>(ring+(<usize>ringPos<<2),<f32>(ringFilter*stringFeedback));
      ringPos=(ringPos+1)%ringSize;sample*=1.6;
    }else if(engine==2){
      for(let h:i32=0;h<n;h++){
        const partial=numberAt(partials,h);
        sample+=wave(table,phase*numberAt(ratios,h))*numberAt(weights,h)*(partial/numberAt(harmonics,h));
        store<f64>(partials+(<usize>h<<3),partial*numberAt(decays,h));
      }
    }else{
      for(let h:i32=0;h<n;h++){
        let value=wave(table,phase*numberAt(ratios,h));
        if(detune!=1)value=(value+wave(table,phase2*numberAt(ratios,h)))*.5;
        if(engine==6)value*=.65+.35*wave(table,.18*(noteStart+t)+h*.13);
        sample+=value*numberAt(weights,h);
      }
      sample*=sustained?(.82+.18*sustainDecay):sustainDecay;
      if(engine==7)sample*=.75+.25*transient;
    }
    if(engine==4||engine==5||attackNoise>.001){
      const raw=noise();noiseLP+=(raw-noiseLP)*(.08+timbre*.22);
      const high=raw-noiseLP;
      sample+=noiseLP*breath;
      sample+=(high*.4+noiseLP*.6)*attackNoise*(.015+.04*excitation)*(engine==1?0:noiseLevel);
    }
    sample=sample*(1+drive*.25)/(1+Math.abs(sample)*drive)*env*amp*volume;
    const offset=<usize>(start+j)<<2;
    store<f32>(left+offset,<f32>(<f64>load<f32>(left+offset)+sample*panL));
    store<f32>(right+offset,<f32>(<f64>load<f32>(right+offset)+sample*panR));
    store<f32>(body+offset,<f32>(<f64>load<f32>(body+offset)+sample*send));
    phase+=increment;phase2+=increment*detune;
  }
}
