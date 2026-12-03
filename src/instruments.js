import { identityRole } from './arrangement.js';
// Compact, sample-free instrument definitions. Time constants are seconds.
const voice = (name, engine, options) => ({ name, engine, attack: .01, decay: 2, release: .35, level: .55, brightness: .6, harmonics: [1,.35,.15,.07], body: 'wood', send: .2, ...options });
export const instruments = {
  glassHarp: voice('Glass harp', 'modal', { attack:.003, decay:2.6, release:.48, ratios:[1,2,3.001,4.003,5.006,6.009], harmonics:[1,.32,.16,.075,.035,.015], signature:'harp', attackNoise:.12, send:.28, body:'metal' }),
  wirePluck: voice('Silver wire', 'string', { attack:.003, decay:1.7, release:.23, brightness:.72, signature:'pluck', attackNoise:0, send:.28 }),
  cedarPluck: voice('Cedar strings', 'string', { attack:.004, decay:1.55, release:.24, brightness:.38, signature:'pluck', attackNoise:0, send:.32 }),
  feltKeys: voice('Felt & copper', 'fm', { attack:.007, decay:3.0, release:.3, ratio:1, index:.12, brightness:.3, signature:'keys', attackNoise:.28, send:.18 }),
  tineKeys: voice('Amber tines', 'fm', { attack:.003, decay:2.8, release:.6, ratio:2, index:.48, send:.32, body:'metal' }),
  crystalBell: voice('Crystal bells', 'modal', { attack:.002, decay:3.5, release:1.1, ratios:[1,2.756,4.07,5.43,7.1], harmonics:[1,.3,.19,.09,.03], body:'metal', send:.4 }),
  woodMallet: voice('Rosewood marimba', 'modal', { attack:.001, decay:.65, release:.22, ratios:[1,3.99,9.97], harmonics:[1,.24,.07], brightness:.4, send:.5 }),
  bowedMetal: voice('Bowed bronze', 'bow', { attack:.13, decay:20, release:.75, ratios:[1,2.002,3.008,4.02,5.04,6.07], harmonics:[1,.45,.27,.16,.1,.05], body:'metal', send:.5, detune:.002 }),
  silkStrings: voice('Silk ensemble', 'ensemble', { attack:.09, decay:18, release:.65, harmonics:[1,.42,.25,.16,.1,.05,.03], detune:.003, send:.35 }),
  breathChoir: voice('Breathing choir', 'formant', { attack:.16, decay:20, release:.85, harmonics:[1,.3,.4,.2,.25,.12,.07,.05], detune:.0015, send:.12, brightness:.45 }),
  reedFlute: voice('Reed & air', 'air', { attack:.028, decay:20, release:.16, harmonics:[1,.18,.055,.012], brightness:.36, signature:'flute', attackNoise:.3, breath:.035, send:.1 }),
  amberBrass: voice('Amber brass', 'brass', { attack:.04, decay:16, release:.25, harmonics:[1,.5,.33,.23,.15,.09,.04], send:.22, body:'metal' }),
  hollowReed: voice('Hollow reed', 'reed', { attack:.025, decay:15, release:.2, harmonics:[1,.03,.35,.02,.13,.01,.06], send:.2 }),
  velvetOrgan: voice('Velvet organ', 'organ', { attack:.014, decay:40, release:.16, harmonics:[1,.5,.08,.23,.03,.12,.01,.06], brightness:.4, send:.16 }),
  roundBass: voice('Roundwood bass', 'bass', { attack:.009, decay:2.0, release:.14, harmonics:[1,.28,.09,.025], level:.8, brightness:.3, signature:'bass', attackNoise:.08, send:.1 }),
  drivenBass: voice('Iron bass', 'bass', { attack:.004, decay:1.1, release:.13, harmonics:[1,.4,.23,.1,.05], drive:1.8, level:.7, body:'metal', send:.22 }),
  pulseLead: voice('Pulse filament', 'pulse', { attack:.012, decay:12, release:.22, harmonics:[1,.3,.25,.17,.1,.06,.03], drive:.7, send:.12, body:'metal' }),
  frostPad: voice('Frost halo', 'ensemble', { attack:.35, decay:30, release:1.3, harmonics:[1,.25,.12,.08,.03], detune:.004, brightness:.45, send:.2 }),
  emberPad: voice('Ember cloud', 'formant', { attack:.25, decay:30, release:1, harmonics:[1,.17,.22,.06,.1,.02], detune:.002, brightness:.25, send:.22 })
};

export const palettes = {
  crystal: { name:'Crystal', description:'Glass harp, silver strings & luminous air', brightness:.7, space:.42, release:1.08, motion:.45, drive:.08, kit:'glass', feedback:.77, damping:.42, delay:.16,
    roles:{melody:'crystalBell',bass:'roundBass',arpeggio:'glassHarp',harmony:'tineKeys',texture:'frostPad'}, balance:{melody:1.07,bass:.94,arpeggio:1,harmony:.8,texture:.68,percussion:.8} },
  industrial: { name:'Industrial', description:'Bowed metal, driven bass & machine percussion', brightness:.85, space:.22, release:.72, motion:.6, drive:.5, kit:'machine', feedback:.65, damping:.65, delay:.08,
    roles:{melody:'pulseLead',bass:'drivenBass',arpeggio:'wirePluck',harmony:'amberBrass',texture:'bowedMetal'}, balance:{melody:1.02,bass:1.08,arpeggio:.88,harmony:.82,texture:.72,percussion:1.05} },
  nocturne: { name:'Nocturne', description:'Felt keys, cedar strings & a breathing choir', brightness:.36, space:.29, release:1.15, motion:.2, drive:.12, kit:'brush', feedback:.71, damping:.24, delay:.04,
    roles:{melody:'feltKeys',bass:'roundBass',arpeggio:'cedarPluck',harmony:'velvetOrgan',texture:'breathChoir'}, balance:{melody:1.12,bass:.9,arpeggio:.87,harmony:.74,texture:.63,percussion:.63} }
};
export function resolvePalette(id) { return palettes[id] || palettes[{lifestream:'crystal',velvet:'nocturne',prism:'industrial'}[id]] || palettes.crystal; }
export function chooseInstrument(note, role, palette, override) {
  if (note.channel === 9) return 'drums';
  if (override && instruments[override]) return override;
  const group = note.program >> 3;
  if (role === 'bass' || role === 'arpeggio' || role === 'texture') return palette.roles[role];
  if (palette === palettes.industrial) return group === 8 || group === 9 ? 'hollowReed' : palette.roles[role];
  if (palette === palettes.nocturne) return group === 8 || group === 9 ? 'reedFlute' : group === 6 && note.program >= 52 ? 'breathChoir' : palette.roles[role];
  if (group === 0) return 'tineKeys';
  if (group === 1) return note.program === 12 || note.program === 13 ? 'woodMallet' : 'crystalBell';
  if (group === 2) return 'velvetOrgan';
  if (group === 3 || note.program === 46) return 'glassHarp';
  if (group === 5) return 'silkStrings';
  if (group === 6) return note.program >= 52 && note.program <= 54 ? 'breathChoir' : 'silkStrings';
  if (group === 7) return 'amberBrass';
  if (group === 8) return 'hollowReed';
  if (group === 9) return 'reedFlute';
  if (group === 10) return 'pulseLead';
  if (group === 14) return 'woodMallet';
  return palette.roles[role] || 'frostPad';
}

// Shared by the renderer and UI: explicit overrides > stable MIDI player identity.
export function instrumentFor(note,analysis,palette,setting={}){
  return chooseInstrument(note,identityRole(analysis,note.channel,note.program,setting.role),palette,setting.instrument);
}
// Register-sensitive tails and velocity-sensitive tone for the signature instruments.
export function shapeVoice(voice,note){
  const register=Math.max(-2,Math.min(2,(note.pitch-60)/24)),velocity=Math.max(0,Math.min(1,note.velocity));
  if(!voice.signature)return {decay:1,release:1,level:1,brightness:0,attack:1,noise:voice.attackNoise??1,breath:voice.breath??(voice.engine==='air'?.1:voice.engine==='bow'?.055:0)};
  const struck=['harp','pluck','keys'].includes(voice.signature);
  return {decay:struck?2**(-register*.3):1,release:struck?2**(-register*.2):1,
    level:2**(-Math.max(0,register)*.1),brightness:(velocity-.65)*.3-Math.max(0,register)*.045,
    attack:1.2-velocity*.3,noise:voice.attackNoise??1,breath:voice.breath??0};
}
