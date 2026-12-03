import { instruments, palettes, resolvePalette, instrumentFor, shapeVoice } from './instruments.js';
import { analyzeSong, roleAt, balanceAt } from './arrangement.js';
import { predictExpression, expressionModelInfo } from './expression.js';
export { palettes } from './instruments.js';
const TAU=Math.PI*2, TABLE_SIZE=16384;
const SINE=Float32Array.from({length:TABLE_SIZE+1},(_,i)=>Math.sin(i/TABLE_SIZE*TAU));
function sin(phase){const p=(phase-Math.floor(phase))*TABLE_SIZE,i=p|0;return SINE[i]+(SINE[i+1]-SINE[i])*(p-i);}
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
function rng(seed){let s=seed|0 || 1;return ()=>{s^=s<<13;s^=s>>>17;s^=s<<5;return (s>>>0)/2147483648-1;};}
const saturate=(x,drive)=>x*(1+drive*.25)/(1+Math.abs(x)*drive);
const isSustained=engine=>['ensemble','formant','bow','air','brass','reed','organ','pulse'].includes(engine);

export function createRenderPlan(song,options={}){
  const analysis=song.analysis || analyzeSong(song), palette=resolvePalette(options.palette),mix=options.mix||{};
  const plan=song.notes.map((note,index)=>{
    const role=roleAt(analysis,note.channel,note.start,mix[note.channel]?.role);
    const instrument=instrumentFor(note,analysis,palette,mix[note.channel]);
    const context=analysis.contexts[index];
    const bin=analysis.bins[Math.min(analysis.bins.length-1,Math.floor(note.start/analysis.window))];
    const expression=predictExpression(note,context,role,instruments[instrument]?.engine || 'drums',bin?.density||0,options.expression??.75);
    return {note,index,role,instrument,context,expression};
  });
  return {analysis,palette,plan};
}

// Full offline rendering remains intentional. No streaming, caching, or listening-lab UI.
export function renderAudio(song,options={},onProgress=()=>{},accelerator=null){
  const sampleRate=options.sampleRate||32000;
  if(!Number.isFinite(sampleRate)||sampleRate<8000||sampleRate>96000)throw new Error('Unsupported sample rate.');
  const maxDuration=Math.min(song.duration,options.maxDuration??song.duration),duration=maxDuration+4;
  if(!Number.isFinite(duration)||duration<=0||duration*sampleRate>18000000)throw new Error('This render is too long for the selected quality. Try a shorter MIDI file.');
  const length=Math.ceil(duration*sampleRate);
  const {left,right,wood,metal}=accelerator?accelerator.allocate(length,sampleRate,SINE):{left:new Float32Array(length),right:new Float32Array(length),wood:new Float32Array(length),metal:new Float32Array(length)};
  const {analysis,palette,plan}=createRenderPlan(song,options);
  const brilliance=clamp(options.brightness??palette.brightness,0,1),space=clamp(options.space??palette.space,0,1);
  const resonance=clamp(options.resonance??.4,0,1),mix=options.mix||{},smart=options.arrangement!==false;
  const hasSolo=Object.values(mix).some(v=>v.solo),voiceCounts={};
  let renderedNotes=0;
  // Closed/pedal hats choke preceding open hats; repeated notes still keep their MIDI timing.
  const hatTimes=song.notes.filter(n=>n.channel===9&&[42,44].includes(n.pitch)).map(n=>n.start);
  for(const entry of plan){
    const {note,index,role,instrument,context,expression:e}=entry;
    if(note.start>=maxDuration)break;
    const setting=mix[note.channel]||{};
    if(setting.mute||(hasSolo&&!setting.solo))continue;
    const voice=instruments[instrument];
    const start=Math.floor(note.start*sampleRate);
    if(instrument==='drums'){
      let choke=Infinity;
      if(note.pitch===46){const at=hatTimes.find(t=>t>note.start+.001);if(at!==undefined)choke=at-note.start;}
      renderDrum(note,{left,right,start,sampleRate,palette,automation:song.automation[note.channel],gain:(setting.gain??1)*palette.balance.percussion,choke});
    }else{
      const sustained=isSustained(voice.engine),shape=shapeVoice(voice,note);
      const hold=Math.min(note.duration,maxDuration-note.start);
      const tail=voice.release*shape.release*palette.release*(.55+e.release*.9);
      const count=Math.min(length-start,Math.ceil((hold+tail)*sampleRate));
      const noise=rng((index+1)*2654435761+note.pitch*97);
      const baseHz=440*2**((note.pitch-69)/12),previousHz=context.legatoFrom===null?baseHz:440*2**((context.legatoFrom-69)/12);
      const linked=sustained&&context.legatoFrom!==null;
      const glideTime=linked?(.012+e.legato*.03):0;
      const attack=voice.attack*shape.attack*(.45+e.attack*1.4)*(linked?.35:1);
      const amp=note.velocity**1.25*voice.level*shape.level*(setting.gain??1)*.2;
      const decayTime=voice.decay*shape.decay*(.65+e.decay*.8),releaseFactor=Math.exp(-9/(tail*sampleRate));
      const attackNoiseFactor=Math.exp(-1/(sampleRate*(.008+e.excitation*.024)));
      const transientFactor=Math.exp(-1/(sampleRate*(.055+e.excitation*.12)));
      let tailEnv=1,attackNoise=1,transient=1,noiseLP=0,phase=0,phase2=(note.channel*.137)%1;
      let state,ai=0,increment=baseHz/sampleRate,volume=0,targetVolume=0,panL=.707,panR=.707,timbre=.5,swell=1;
      const auto=song.automation[note.channel];while(ai+1<auto.length&&auto[ai+1].time<=note.start)ai++;state=auto[ai];
      volume=state.volume*state.expression;
      const ratios=voice.ratios||voice.harmonics.map((_,i)=>i+1);
      const partials=Float64Array.from(voice.harmonics),partialDecay=Float64Array.from(ratios,r=>Math.exp(-1/(sampleRate*decayTime/(1+(r-1)*.28))));
      const weights=new Float64Array(ratios.length);
      let sustainDecay=1;const sustainFactor=Math.exp(-1/(sampleRate*decayTime));
      const ringSize=voice.engine==='string'?Math.ceil(sampleRate/Math.max(8,Math.min(baseHz,previousHz)))+4:0;
      const ring=new Float32Array(ringSize);let ringPos=0,ringFilter=0;
      if(ringSize)for(let i=0;i<ringSize;i++)ring[i]=noise()*(.5+.4*e.excitation)*Math.sin(Math.PI*i/ringSize);
      if(ringSize){
        // Remove DC from the excitation so a pluck does not start with a low thump.
        const mean=ring.reduce((a,b)=>a+b,0)/ring.length;
        for(let i=0;i<ring.length;i++)ring[i]-=mean;
      }
      let stringDelay=2,stringFeedback=0;
      const body=voice.body==='metal'?metal:wood;
      function updateControls(j,transientAtBlock){
        const t=j/sampleRate,at=note.start+t;
          while(ai+1<auto.length&&auto[ai+1].time<=at)state=auto[++ai];
          const vibrato=sustained?(.005+.12*e.vibrato)*Math.min(1,t*2):.002;
          const glide=glideTime?Math.min(1,t/glideTime):1;
          const nominal=previousHz*(1-glide)+baseHz*glide;
          const hz=clamp(nominal*2**((state.bend+sin(at*(4.6+note.channel*.031))*(vibrato+state.modulation*.25))/12),5,sampleRate*.44);
          increment=hz/sampleRate;
          const roleGain=balanceAt(analysis,note.channel,at,role,palette,smart);
          targetVolume=state.volume*state.expression*roleGain;
          const pan=role==='bass'&&smart?.5+(state.pan-.5)*.25:state.pan;
          panL=Math.cos(pan*Math.PI/2);panR=Math.sin(pan*Math.PI/2);
          timbre=clamp(brilliance*.45+voice.brightness*.25+e.brightness*.3+shape.brightness,0,1);
          if(smart&&(role==='harmony'||role==='texture'))timbre*=.88;
          if(voice.engine==='string'){
            const alpha=.45+timbre*.48;
            stringDelay=clamp(1/increment-(1-alpha)/alpha,2,ringSize-2);
            stringFeedback=Math.exp(-3/(decayTime*Math.max(10,increment*sampleRate)));
          }
          swell=sustained?1+(e.swell-.35)*.32*Math.sin(Math.PI*Math.min(1,t/Math.max(.2,hold))):1;
          for(let h=0;h<ratios.length;h++){
            const ratio=ratios[h];
            let weight=ratio*hz<sampleRate*.43?voice.harmonics[h]*Math.pow(.4+timbre*.7,h*.38):0;
            if(voice.engine==='formant'){
              const freq=ratio*hz,formant=650+sin(at*.3)*90;
              weight*=.35+1.2*Math.exp(-(((freq-formant)/330)**2))+.8*Math.exp(-(((freq-1250)/550)**2));
            }
            if(voice.engine==='brass')weight*=h?(.3+.7*Math.min(1,t/.09))*(.6+.4*transientAtBlock):1;
            weights[h]=weight;
          }
      }
      if(accelerator){
        const controls=accelerator.prepare(count,ratios,voice.harmonics,partials,partialDecay,ring),stride=8+ratios.length;
        for(let j=0;j<count;j+=64){
          updateControls(j,Math.pow(transientFactor,j));
          const at=(j>>6)*stride;
          controls.set([increment,targetVolume,panL,panR,timbre,swell,stringDelay,stringFeedback],at);controls.set(weights,at+8);
        }
        // Packed f64 config: sustained, hold, attack, amp, release/attack/transient/sustain
        // factors, initial volume/phase, detune, drive, send, frequency, FM ratio/index,
        // excitation, onset, ring length, partial count, RNG seed, decay time, attack noise level, breath level.
        const initialState=auto.findLast(s=>s.time<=note.start)||auto[0];
        accelerator.render([+sustained,hold,attack,amp,releaseFactor,attackNoiseFactor,transientFactor,sustainFactor,
          initialState.volume*initialState.expression,(note.channel*.137)%1,1+(voice.detune||0)*(.6+palette.motion),
          (voice.drive||0)+palette.drive,voice.send,baseHz,voice.ratio||1,voice.index||0,e.excitation,note.start,
          ringSize,ratios.length,((index+1)*2654435761+note.pitch*97)>>>0,decayTime,shape.noise,shape.breath],voice.engine,voice.body==='metal'?'metal':'wood',start,count,sampleRate);
      }else for(let j=0;j<count;j++){
        const t=j/sampleRate,at=note.start+t;
        if((j&63)===0)updateControls(j,transient);
        volume+=(targetVolume-volume)*.003;
        const attackEnv=Math.min(1,t/Math.max(.001,attack));
        if(t>hold)tailEnv*=releaseFactor;
        attackNoise*=attackNoiseFactor;transient*=transientFactor;sustainDecay*=sustainFactor;
        const env=attackEnv*(2-attackEnv)*tailEnv*swell;
        let sample=0;
        if(voice.engine==='fm'){
          const budget=Math.max(0,(sampleRate*.42/(increment*sampleRate)-1)/(voice.ratio*12));
          const indexFM=Math.min(budget,voice.index*timbre*(.2+.8*transient)*(.7+e.excitation));
          sample=sin(phase+indexFM*sin(phase*voice.ratio))*sustainDecay;
          if(baseHz*3<sampleRate*.42)sample+=sin(phase*3)*.06*timbre*transient;
        }else if(voice.engine==='string'){
          const delay=stringDelay;
          let read=(ringPos-delay+ringSize)%ringSize;const a=Math.floor(read),f=read-a;
          sample=ring[a]*(1-f)+ring[(a+1)%ringSize]*f;
          ringFilter+=(sample-ringFilter)*(.45+timbre*.48);
          ring[ringPos]=ringFilter*stringFeedback;
          ringPos=(ringPos+1)%ringSize;
          sample*=1.6;
        }else if(voice.engine==='modal'){
          for(let h=0;h<ratios.length;h++){sample+=sin(phase*ratios[h])*weights[h]*(partials[h]/voice.harmonics[h]);partials[h]*=partialDecay[h];}
        }else{
          for(let h=0;h<ratios.length;h++){
            let wave=sin(phase*ratios[h]);
            if(voice.detune)wave=(wave+sin(phase2*ratios[h]))*.5;
            if(voice.engine==='pulse')wave*=.65+.35*sin(.18*at+h*.13);
            sample+=wave*weights[h];
          }
          sample*=sustained?(.82+.18*sustainDecay):sustainDecay;
          if(voice.engine==='bass')sample*=.75+.25*transient;
        }
        if(voice.engine==='air'||voice.engine==='bow'||attackNoise>.001){
          const raw=noise();noiseLP+=(raw-noiseLP)*(.08+timbre*.22);
          const high=raw-noiseLP;
          sample+=noiseLP*shape.breath;
          sample+=(high*.4+noiseLP*.6)*attackNoise*(.015+.04*e.excitation)*(voice.engine==='string'?0:shape.noise);
        }
        sample=saturate(sample,(voice.drive||0)+palette.drive)*env*amp*volume;
        left[start+j]+=sample*panL;right[start+j]+=sample*panR;
        body[start+j]+=sample*voice.send;
        phase+=increment;phase2+=increment*(1+(voice.detune||0)*(.6+palette.motion));
      }
    }
    voiceCounts[instrument]=(voiceCounts[instrument]||0)+1;renderedNotes++;
    if(index%40===0)onProgress({progress:index/song.notes.length*.78,stage:'Voicing the arrangement'});
  }
  onProgress({progress:.8,stage:'Coupling instrument bodies'});
  coupleBodies(left,right,wood,metal,analysis.pitchClasses,sampleRate,resonance);
  onProgress({progress:.88,stage:'Shaping the acoustic space'});
  room(left,right,sampleRate,space,palette,60/song.bpm);
  let peak=0,energy=0,dcL=0,dcR=0;
  const dc=1-Math.exp(-TAU*12/sampleRate);
  for(let i=0;i<length;i++){
    dcL+=(left[i]-dcL)*dc;dcR+=(right[i]-dcR)*dc;left[i]-=dcL;right[i]-=dcR;
    const l=left[i],r=right[i];
    if(!Number.isFinite(l)||!Number.isFinite(r))throw new Error('The renderer produced invalid audio.');
    peak=Math.max(peak,Math.abs(l),Math.abs(r));energy+=l*l+r*r;
  }
  const masterGain=peak?Math.min(3,.88/peak):1;
  for(let i=0;i<length;i++){const fade=Math.min(1,(length-1-i)/(sampleRate*.1));left[i]*=masterGain*fade;right[i]*=masterGain*fade;}
  left[length-1]=0;right[length-1]=0;
  onProgress({progress:1,stage:'Ready to play'});
  return {left:accelerator?left.slice():left,right:accelerator?right.slice():right,sampleRate,duration,stats:{backend:accelerator?'wasm':'javascript',peak:peak*masterGain,rms:Math.sqrt(energy/(length*2))*masterGain,renderedNotes,voiceCounts,expressionParameters:expressionModelInfo.parameters}};
}

// Two common nonlinear soundboards: every overlapping note excites the same state.
export function coupleBodies(left,right,wood,metal,pitchClasses,sampleRate,amount){
  if(!amount)return;
  const pitches=pitchClasses.map((weight,pitch)=>({weight,pitch})).sort((a,b)=>b.weight-a.weight).slice(0,4).map(p=>p.pitch);
  const modes=[];
  for(let b=0;b<2;b++)for(let k=0;k<6;k++){
    const midi=48+pitches[k%4]+(k>=4?12:0), hz=440*2**((midi-69)/12)*(b?1.003+(k%3)*.001:1);
    const r=Math.exp(-1/(sampleRate*(b?.65:.3)));
    modes.push({b,a:2*r*Math.cos(TAU*hz/sampleRate),r2:r*r,g:(1-r)*1.7,y1:0,y2:0});
  }
  for(let i=0;i<left.length;i++){
    const inputWood=saturate(wood[i],.7),inputMetal=saturate(metal[i],1.2);let l=0,r=0;
    for(let k=0;k<modes.length;k++){
      const m=modes[k],y=m.a*m.y1-m.r2*m.y2+(m.b?inputMetal:inputWood)*m.g;m.y2=m.y1;m.y1=y;
      l+=y*(k%2?.5:.8);r+=y*(k%2?.8:.5);
    }
    left[i]+=l*amount;right[i]+=r*amount;
  }
}
function room(left,right,sr,space,palette,beat){
  if(!space)return;
  const times=[.0297,.0371,.0411,.0437,.0531,.0617,.0671,.0713];
  const lines=times.map(t=>new Float32Array(Math.floor(t*sr))),pos=Array(8).fill(0),damp=Array(8).fill(0);
  const predelay=new Float32Array(Math.max(1,Math.floor(sr*(.012+space*.025))));let prePos=0;
  const echoL=new Float32Array(Math.max(1,Math.floor(sr*beat*.75))),echoR=new Float32Array(Math.max(1,Math.floor(sr*beat*1.25)));let epL=0,epR=0;
  for(let i=0;i<left.length;i++){
    const dry=(left[i]+right[i])*.5,early=predelay[prePos];predelay[prePos]=dry;prePos=(prePos+1)%predelay.length;
    let sum=0;for(let d=0;d<8;d++){const value=lines[d][pos[d]];damp[d]+=(value-damp[d])*palette.damping;sum+=damp[d];}
    let wetL=0,wetR=0;
    for(let d=0;d<8;d++){
      lines[d][pos[d]]=early*.4+(sum*.25-damp[d])*palette.feedback;
      pos[d]=(pos[d]+1)%lines[d].length;
      if(d&1)wetR+=damp[d]*(d<4?1:-.7);else wetL+=damp[d]*(d<4?1:-.7);
    }
    const el=echoL[epL],er=echoR[epR];echoL[epL]=dry+er*.25;echoR[epR]=dry+el*.25;
    epL=(epL+1)%echoL.length;epR=(epR+1)%echoR.length;
    left[i]+=space*(wetL*.45+el*palette.delay);right[i]+=space*(wetR*.45+er*palette.delay);
  }
}
function renderDrum(note,{left,right,start,sampleRate:sr,palette,automation,gain,choke}){
  const p=note.pitch,noise=rng((start+1)^p*7919),machine=palette.kit==='machine',brush=palette.kit==='brush',glass=palette.kit==='glass';
  const kick=[35,36].includes(p),snare=[38,40].includes(p),clap=p===39,rim=p===37;
  const hat=[42,44,46].includes(p),cymbal=[49,51,52,53,55,57,59].includes(p),tom=[41,43,45,47,48,50].includes(p);
  const shaker=[69,70,73,74,82].includes(p),triangle=[80,81].includes(p);
  const duration=kick?.48:snare?.32:clap?.22:rim?.12:hat?(p===46?.5:.1):cymbal?2.3:triangle?.85:shaker?.17:.42;
  const count=Math.min(left.length-start,Math.ceil(Math.min(duration,choke+.025)*sr));
  let ai=0;while(ai+1<automation.length&&automation[ai+1].time<=note.start)ai++;let state=automation[ai];
  let lp=0,phase=0,volume=state.volume*state.expression;
  const amp=note.velocity**1.2*gain*.19;
  const hz=tom?70*2**((p-41)/12):220*2**((p-60)/12);
  for(let i=0;i<count;i++){
    const t=i/sr;while(ai+1<automation.length&&automation[ai+1].time<=note.start+t)state=automation[++ai];
    volume+=(state.volume*state.expression-volume)*.004;
    const raw=noise();lp+=(raw-lp)*(brush?.1:.35);const high=raw-lp;
    let value=0;
    if(kick){phase+=(43+(machine?150:100)*Math.exp(-t*38))/sr;value=sin(phase)*Math.exp(-t*11)+high*Math.exp(-t*150)*.16;}
    else if(snare){value=(lp*.45+high*(brush?.35:.7))*Math.exp(-t*(brush?16:25))+(sin(t*182)+sin(t*329)*.4)*Math.exp(-t*35)*.3;}
    else if(clap){const burst=Math.exp(-t*65)+.8*Math.exp(-Math.abs(t-.013)*210)+.6*Math.exp(-Math.abs(t-.027)*190);value=high*burst*.45;}
    else if(rim)value=(sin(t*970)+sin(t*1530)*.5)*Math.exp(-t*70)*.5;
    else if(hat||cymbal){
      const decay=hat?(p===46?10:65):3.3;
      value=high*(brush?.25:.45);
      for(const f of [3179,4231,5791,6137,8111])if(f<sr*.42)value+=sin(t*f)*.065;
      value*=Math.exp(-t*decay)*(glass?1.1:1);
    }else if(triangle){value=(sin(t*2200)+sin(t*3687)*.4+sin(t*4979)*.2)*Math.exp(-t*(p===80?25:6))*.35;}
    else if(shaker)value=high*Math.sin(Math.PI*Math.min(1,t/.17))*Math.exp(-t*17)*.7;
    else{phase+=(hz*(1+.25*Math.exp(-t*28)))/sr;value=(sin(phase)+sin(phase*1.59)*.17)*Math.exp(-t*(tom?12:20))+lp*Math.exp(-t*70)*.12;}
    const chokeEnv=t>choke?Math.max(0,1-(t-choke)/.025):1;
    const end=Math.min(1,(count-1-i)/(sr*.008)),attack=Math.min(1,t/.001);
    value=saturate(value,machine?1.8:.15)*amp*volume*end*attack*chokeEnv;
    const pan=.5+(state.pan-.5)*.6+((p%5)-2)*.035;
    left[start+i]+=value*Math.cos(pan*Math.PI/2);right[start+i]+=value*Math.sin(pan*Math.PI/2);
  }
}

export function encodeWav({ left, right, sampleRate }) {
  const out = new ArrayBuffer(44 + left.length * 4), view = new DataView(out);
  const text = (at, str) => { for (let i = 0; i < str.length; i++) view.setUint8(at + i, str.charCodeAt(i)); };
  text(0, 'RIFF'); view.setUint32(4, out.byteLength - 8, true); text(8, 'WAVE'); text(12, 'fmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 2, true);
  view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 4, true);
  view.setUint16(32, 4, true); view.setUint16(34, 16, true); text(36, 'data'); view.setUint32(40, left.length * 4, true);
  for (let i = 0; i < left.length; i++) {
    view.setInt16(44 + i * 4, clamp(left[i], -1, 1) * 32767, true);
    view.setInt16(46 + i * 4, clamp(right[i], -1, 1) * 32767, true);
  }
  return out;
}
