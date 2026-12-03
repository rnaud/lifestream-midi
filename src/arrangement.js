export const roles = ['melody','bass','arpeggio','harmony','texture','percussion'];
export const roleNames = { melody:'Melody',bass:'Bass',arpeggio:'Arpeggio',harmony:'Harmony',texture:'Texture',percussion:'Percussion' };
const median = values => { const sorted = [...values].sort((a,b)=>a-b); return sorted[Math.floor(sorted.length / 2)] || 0; };
const clamp = (n,a,b) => Math.max(a,Math.min(b,n));

// Role/section estimates are deterministic heuristics. Overrides are exposed in the UI.
export function analyzeSong(song) {
  const beat = 60 / song.bpm, window = clamp(beat * 8, 3, 8);
  const count = Math.max(1, Math.ceil(song.duration / window));
  const bins = Array.from({length:count},(_,i)=>({start:i*window,end:Math.min(song.duration,(i+1)*window), parts:{}, density:0, energy:0}));
  const contexts = new Array(song.notes.length), parts = [], phrases = [];
  for (const part of song.parts) {
    const entries = song.notes.map((n,index)=>({n,index})).filter(e=>e.n.channel === part.channel);
    const notes = entries.map(e=>e.n);
    let overlaps=0, end=0;
    for(const n of notes) { if(n.start < end-.025) overlaps++; end=Math.max(end,n.start+n.duration); }
    const monophonic = overlaps / notes.length < .22;
    const phraseGroups=[]; let group=[];
    for (const e of entries) {
      const previous=group.at(-1)?.n;
      if (previous && (e.n.start-previous.start-previous.duration>Math.max(.6,beat*1.1) || e.n.start-group[0].n.start>beat*16)) { phraseGroups.push(group); group=[]; }
      group.push(e);
    }
    if(group.length) phraseGroups.push(group);
    for (const group of phraseGroups) {
      const start=group[0].n.start, end=group.reduce((end,e)=>Math.max(end,e.n.start+e.n.duration),0);
      phrases.push({channel:part.channel,start,end});
      for (let i=0;i<group.length;i++) {
        const {n,index}=group[i], prev=group[i-1]?.n, next=group[i+1]?.n;
        contexts[index]={prevGap:prev ? n.start-prev.start-prev.duration : 2,nextGap:next ? next.start-n.start-n.duration : 2,
          interval:prev ? n.pitch-prev.pitch : 0,phase:(n.start-start)/Math.max(.1,end-start),
          legatoFrom:monophonic && prev && prev.program===n.program && n.start-prev.start-prev.duration<.07 && Math.abs(n.pitch-prev.pitch)<=7 ? prev.pitch : null};
      }
    }
    for(const {n} of entries) {
      const first=Math.floor(n.start/window), last=Math.min(count-1,Math.floor((n.start+Math.min(n.duration,20))/window));
      for(let i=first;i<=last;i++) {
        const bin=bins[i]; if(!bin)continue;
        const s=bin.parts[part.channel] ||= {pitches:[],durations:[],onsets:0,energy:0,program:n.program};
        s.pitches.push(n.pitch); s.durations.push(n.duration);
        if(i===first) { s.onsets++; bin.density++; }
        s.energy+=n.velocity*Math.max(0,Math.min(n.start+n.duration,bin.end)-Math.max(n.start,bin.start));
      }
    }
    parts.push({...part,monophonic,pitch:median(notes.map(n=>n.pitch)),role:'harmony'});
  }
  for(const bin of bins) {
    let melodyCandidate=null, best=-Infinity;
    for(const [ch,s] of Object.entries(bin.parts)) {
      const pitch=median(s.pitches), duration=median(s.durations), rate=s.onsets/window;
      const part=parts.find(p=>p.channel===Number(ch));
      let role='harmony';
      if(Number(ch)===9) role='percussion';
      else if((s.program>>3)===4 || pitch<48) role='bass';
      else if(rate>2.0 && (part.monophonic || s.program===46 || [1,3].includes(s.program>>3))) role='arpeggio';
      else if(duration>1.1 && rate<1.5) role='texture';
      if(!['bass','percussion','arpeggio'].includes(role)) {
        const score=pitch*.02 + (part.monophonic?1:0) + ([7,8,9,10].includes(s.program>>3)?.65:0) + Math.min(rate,1)*.3 - (duration>3?.7:0);
        if(score>best){best=score;melodyCandidate=ch;}
      }
      bin.parts[ch]={role,pitch,rate,energy:s.energy}; bin.energy+=s.energy;
    }
    if(melodyCandidate!==null) bin.parts[melodyCandidate].role='melody';
    bin.density/=window;
  }
  for(const p of parts) {
    const votes={}; for(const b of bins) { const s=b.parts[p.channel]; if(s)votes[s.role]=(votes[s.role]||0)+s.energy+.1; }
    p.role=Object.entries(votes).sort((a,b)=>b[1]-a[1])[0]?.[0] || 'harmony';
  }
  // A MIDI channel/program is one player. Role estimates may evolve, its identity does not.
  const voiceRoles={};
  for(const n of song.notes){
    const key=`${n.channel}:${n.program}`,votes=voiceRoles[key] ||= {};
    const role=bins[Math.min(count-1,Math.floor(n.start/window))]?.parts[n.channel]?.role || 'harmony';
    votes[role]=(votes[role]||0)+Math.min(n.duration,4)*n.velocity+.02;
  }
  for(const key of Object.keys(voiceRoles))voiceRoles[key]=Object.entries(voiceRoles[key]).sort((a,b)=>b[1]-a[1])[0][0];
  const average=bins.reduce((a,b)=>a+b.energy,0)/bins.length;
  const sections=[];
  bins.forEach((bin,i)=>{
    const active=Object.keys(bin.parts).length;
    const label=i===0?'Opening':active===0?'Breath':bin.energy>average*1.35?'Full ensemble':bin.energy<average*.55?'Interlude':'Flow';
    const last=sections.at(-1);
    if(last && (last.label===label || bin.start-last.start<window*2)) last.end=bin.end;
    else sections.push({start:bin.start,end:bin.end,label});
  });
  if(sections.length>1 && sections.at(-1).label==='Flow') sections.at(-1).label='Closing';
  const pitchClasses=Array(12).fill(0);
  for(const n of song.notes) if(n.channel!==9) pitchClasses[n.pitch%12]+=Math.min(n.duration,3)*n.velocity;
  return {window,bins,parts,contexts,phrases,sections,pitchClasses,voiceRoles};
}
export function roleAt(analysis,channel,time,override) {
  if(channel===9)return 'percussion';
  if(roles.includes(override))return override;
  return analysis.bins[Math.min(analysis.bins.length-1,Math.floor(time/analysis.window))]?.parts[channel]?.role || analysis.parts.find(p=>p.channel===channel)?.role || 'harmony';
}
export function balanceAt(analysis,channel,time,role,palette,enabled=true) {
  if(!enabled)return 1;
  const bin=analysis.bins[Math.min(analysis.bins.length-1,Math.floor(time/analysis.window))];
  const peers=Object.values(bin?.parts||{}), same=peers.filter(p=>p.role===role).length;
  const supporting=role==='harmony'||role==='texture'||role==='arpeggio';
  const duck=supporting && peers.some(p=>p.role==='melody') ? 1-clamp((peers.length-3)*.025,0,.22) : 1;
  return (palette.balance[role]||1)*duck/Math.pow(Math.max(1,same),supporting?.2:.08);
}

export function identityRole(analysis,channel,program,override){
  if(channel===9)return 'percussion';
  if(roles.includes(override))return override;
  return analysis.voiceRoles?.[`${channel}:${program}`] || analysis.parts.find(p=>p.channel===channel)?.role || 'harmony';
}
