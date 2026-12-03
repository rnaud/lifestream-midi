import { collectionOf } from './collections.js';
// Channel assignments belong to these exact arrangements, not every version of a tune.
const part=(instrument,gain=1,role='')=>({instrument,gain,role});
export const interpretations = {
  '095.mid': {collection:'ff7',title:'Prelude',name:'Prismatic prelude',description:'A clear glass-harp cascade, soft strings, and distant woodwinds.',palette:'crystal',brightness:.62,space:.34,expression:.8,resonance:.24,
    parts:{0:part('reedFlute',.9),1:part('hollowReed',.55),2:part('hollowReed',.5),3:part('hollowReed',.5),4:part('amberBrass',.45),5:part('amberBrass',.4),6:part('silkStrings',.65),7:part('silkStrings',.55),8:part('silkStrings',.55),10:part('roundBass',.75,'bass'),11:part('glassHarp',1,'arpeggio'),12:part('glassHarp',.5,'arpeggio'),15:part('glassHarp',.35,'arpeggio')}},
  '157.mid': {collection:'ff7',title:"Aerith's Theme",name:'Felt & breath',description:'Intimate felt keys, singing woodwinds, and a quiet string ensemble.',palette:'nocturne',brightness:.4,space:.32,expression:.85,resonance:.2,
    parts:{0:part('reedFlute',.75),1:part('reedFlute',.95),2:part('hollowReed',.9),3:part('hollowReed',.5),4:part('hollowReed',.45),5:part('amberBrass',.5),6:part('amberBrass',.45),7:part('amberBrass',.45),8:part('feltKeys',1.1),10:part('silkStrings',.55),11:part('glassHarp',.65),12:part('silkStrings',.65),13:part('roundBass',.65,'bass')}},
  'oot-028.mid': {collection:'oot',title:'Gerudo Valley 1',name:'Cedar & sun',description:'Dry cedar strums, a rounded bass, and bright brass above the rhythm.',palette:'crystal',brightness:.6,space:.16,expression:.85,resonance:.2,
    parts:{0:part('cedarPluck',.85,'arpeggio'),1:part('roundBass',.85,'bass'),2:part('wirePluck',.75,'arpeggio'),3:part('amberBrass',1.05,'melody'),4:part('cedarPluck',.8),5:part('amberBrass',.7),6:part('cedarPluck',.7),9:part('',.65,'percussion')}},
  'oot-093.mid': {collection:'oot',title:'Lost Woods 1',name:'Woodland dance',description:'A playful reed lead, rosewood accents, and light, close accompaniment.',palette:'crystal',brightness:.58,space:.2,expression:.85,resonance:.2,
    parts:{0:part('cedarPluck',.65,'harmony'),1:part('reedFlute',1.1,'melody'),2:part('roundBass',.85,'bass'),3:part('woodMallet',.65),4:part('hollowReed',.7),5:part('silkStrings',.5),6:part('woodMallet',.5),7:part('crystalBell',.4),8:part('feltKeys',.45),9:part('',.55,'percussion'),10:part('cedarPluck',.5),11:part('breathChoir',.4)}},
  'oot-015.mid': {collection:'oot',title:'Fairy Fountain 1',name:'Moonlit fountain',description:'Rippling glass harp and soft copper keys in a luminous, floating room.',palette:'crystal',brightness:.52,space:.45,expression:.8,resonance:.3,
    parts:{1:part('glassHarp',1,'arpeggio'),2:part('feltKeys',.55,'harmony'),3:part('roundBass',.7,'bass'),4:part('silkStrings',.55,'melody'),5:part('frostPad',.35,'texture'),6:part('roundBass',.35,'bass')}}
};
export function interpretationFor(item){
  const preset=interpretations[item.id];
  return !item.bytes && item.variant!=='Imported' && preset?.collection===collectionOf(item) && preset.title===item.title ? preset : null;
}
export function interpretationMix(preset,song){
  return Object.fromEntries(song.parts.map(p=>[p.channel,{mute:false,solo:false,gain:1,role:'',instrument:'',...preset.parts[p.channel]}]));
}
// Switching palettes releases authored voice choices, while keeping explicit user choices.
export function releaseAuthoredVoices(mix,preset,manualVoices){
  if(preset)for(const ch of Object.keys(preset.parts))if(mix[ch]&&!manualVoices.has(Number(ch)))mix[ch].instrument='';
}
