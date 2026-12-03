export const collections = {
  ff7: {name:'Final Fantasy VII', credit:'Nobuo Uematsu · MIDI collection', art:'VII', source:'https://www.mirsoft.info/'},
  oot: {name:'Zelda: Ocarina of Time', credit:'MIDI arrangements · Zelda Dungeon', art:'△', source:'https://www.zeldadungeon.net/wiki/Ocarina_of_Time_Midis'},
  demo: {name:'Lifestream sessions', credit:'Original compositions', art:'◈'},
  imported: {name:'Your MIDI files', credit:'Stored in this browser session', art:'＋'}
};
export const collectionOf = item => item.collection || (item.variant === 'Demo' ? 'demo' : item.variant === 'Imported' ? 'imported' : 'ff7');
export function collectionTracks(library, imported, collection, variant='All', query='') {
  return (collection==='imported'?imported:library).filter(item=>collectionOf(item)===collection && (variant==='All'||item.variant===variant) && item.title.toLowerCase().includes(query.toLowerCase()));
}
export function collectionVariants(library, collection) {
  const variants=[...new Set(library.filter(item=>collectionOf(item)===collection).map(item=>item.variant))].sort((a,b)=>a==='GM'?-1:b==='GM'?1:a.localeCompare(b));
  return collection==='ff7'?variants:['All',...variants];
}
