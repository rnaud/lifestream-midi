import { collections, collectionOf, collectionTracks, collectionVariants } from './collections.js';
import { interpretationFor, interpretationMix, releaseAuthoredVoices } from './interpretations.js';
import { parseMidi } from './midi.js';
import { encodeWav } from './synth.js';
import { instruments, palettes, instrumentFor } from './instruments.js';
import { analyzeSong, roles, roleNames } from './arrangement.js';
import { createVisualizer, partColors } from './visualizer.js';
const $ = s => document.querySelector(s);
const colors = partColors;
const visualizer = createVisualizer($('#visualizer'), isolateChannel);
let viewMode = 'landscape';
let collection = 'ff7';
let library = [], imported = [], current = null, song = null, songToken = 0;
let palette = 'crystal', mix = {}, worker = null, rendered = null, audioBuffer = null;
let audioContext = null, output = null, source = null, playing = false, offset = 0, startedAt = 0, looping = false;
let wavePeaks = null, noticeTimer;
let interpretation = null, manualVoices = new Set();
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const formatTime = s => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;
function notice(message) { $('#notice').textContent = message; $('#notice').hidden = false; clearTimeout(noticeTimer); noticeTimer = setTimeout(() => $('#notice').hidden = true, 6500); }
function status(message) { $('#render-status').textContent = message; }
function filteredLibrary() {
  const query = $('#search').value.toLowerCase(), variant = $('#variant').value;
  return collectionTracks(library, imported, collection, variant, query);
}
function displayLibrary() {
  const items = filteredLibrary(); $('#library-count').textContent = `${items.length} ${items.length === 1 ? 'piece' : 'pieces'}`;
  const fragment = document.createDocumentFragment(); let disc = -1;
  for (const item of items) {
    if (item.disc !== disc) {
      const heading = document.createElement('div'); heading.className = 'disc-label';
      heading.textContent = item.disc ? `DISC ${String(item.disc).padStart(2, '0')}` : item.variant === 'Imported' ? 'YOUR MIDI FILES' : item.variant === 'Demo' ? 'ORIGINAL DEMO' : collectionOf(item) === 'oot' ? 'OCARINA OF TIME' : 'BONUS TRACKS';
      fragment.append(heading); disc = item.disc;
    }
    const b = document.createElement('button'); b.className = 'song' + (current?.id === item.id ? ' active' : '');
    b.setAttribute('aria-current', current?.id === item.id ? 'true' : 'false'); b.title = item.title;
    const n = document.createElement('span'); n.className = 'number'; n.textContent = item.number ? String(item.number).padStart(2, '0') : '·';
    const name = document.createElement('span'); name.className = 'song-name'; name.textContent = item.title;
    b.append(n, name); b.onclick = () => loadSong(item); fragment.append(b);
  }
  if (!items.length) { const p = document.createElement('p'); p.className = 'empty-list'; p.textContent = 'No pieces here. Try another search or import a MIDI file.'; fragment.append(p); }
  $('#song-list').replaceChildren(fragment);
}
function stopSource() { if (source) { source.onended = null; source.stop(); source.disconnect(); source = null; } playing = false; updatePlayButton(); }
function currentTime() { return playing ? Math.min(audioBuffer?.duration || 0, offset + audioContext.currentTime - startedAt) : offset; }
function pause() { offset = currentTime(); stopSource(); }
function updatePlayButton() {
  $('#play').innerHTML = worker ? '<span style="font-size:18px">×</span>' : playing ? '<svg viewBox="0 0 24 24"><path d="M6 5h4v14H6zm8 0h4v14h-4z"/></svg>' : '<svg viewBox="0 0 24 24"><path d="m9 5 11 7-11 7z"/></svg>';
  $('#play').setAttribute('aria-label', worker ? 'Cancel rendering' : playing ? 'Pause' : rendered ? 'Play' : 'Render and play');
}
function cancelRender() { if (worker) { worker.terminate(); worker = null; } $('#render-progress').style.width = '0'; updatePlayButton(); }
function customized(){ if(interpretation) $('#interpretation-state').textContent = 'Customized'; }
function syncPalette(){ document.querySelectorAll('[data-palette]').forEach(b=>{const selected=b.dataset.palette===palette;b.classList.toggle('selected',selected);b.setAttribute('aria-pressed',String(selected));}); }
function applyInterpretation(){
  if(!interpretation)return;
  palette=interpretation.palette; mix=interpretationMix(interpretation,song); manualVoices.clear();
  for(const id of ['brightness','space','expression','resonance']){ $('#'+id).value=interpretation[id]; $('#'+id+'-value').textContent=Math.round(interpretation[id]*100)+'%'; }
  $('#smart-balance').checked=true; syncPalette();
  $('#interpretation-name').textContent=interpretation.name; $('#interpretation-description').textContent=interpretation.description;
  $('#interpretation-state').textContent='Track sound'; $('#track-description').textContent=interpretation.description;
}
$('#restore-interpretation').onclick=()=>{ applyInterpretation(); invalidate('Track sound restored · press play to render'); renderParts(); };
function invalidate(message = 'Sound updated · press play to render') {
  pause(); cancelRender(); rendered = null; audioBuffer = null; wavePeaks = null; offset = 0;
  updatePlayButton(); $('#engine-name').textContent = 'Synthesis + learned expression';
  $('#export').disabled = true; status(message); $('#visual-status').textContent = 'READY TO RENDER';
}
async function loadSong(item) {
  const token = ++songToken; invalidate('Reading MIDI…');
  $('#play').disabled = true;
  try {
    // Normalize the local archive's old root paths for GitHub project Pages.
    const response = item.bytes ? null : await fetch(new URL(item.file.replace(/^\/+/, ''), document.baseURI));
    if (response && !response.ok) throw new Error('This MIDI file could not be loaded.');
    const next = parseMidi(item.bytes || await response.arrayBuffer(), item.original || item.title);
    if (token !== songToken) return;
    song = next; song.analysis = analyzeSong(song); current = item; mix = {}; manualVoices.clear(); interpretation=interpretationFor(item); $('#interpretation').hidden=!interpretation; applyInterpretation(); displayLibrary(); renderParts(); renderSections();
    $('#track-title').textContent = item.title;
    $('#track-kicker').textContent = item.variant === 'Imported' ? 'YOUR MIDI · REIMAGINED' : item.variant === 'Demo' ? 'LIFESTREAM · ORIGINAL DEMO' : `${collections[collectionOf(item)].name.toUpperCase()} · ${item.disc ? `DISC ${String(item.disc).padStart(2, '0')} · ` : ''}${item.variant}`;
    $('.breadcrumb b').textContent = collections[collectionOf(item)].name;
    $('#track-description').textContent = interpretation?.description || palettes[palette].description;
    $('#note-count').textContent = `${song.notes.length.toLocaleString()} notes`;
    $('#part-count').textContent = `${song.parts.length} parts`;
    $('#tempo').textContent = `${Math.round(song.bpm)} BPM${song.tempos.length > 1 ? ' · variable' : ''}`;
    $('#duration').textContent = formatTime(song.duration); $('#elapsed').textContent = '0:00';
    $('#seek').max = song.duration; $('#seek').value = 0;
    $('#midi-warnings').replaceChildren(...song.warnings.map(w => { const p = document.createElement('p'); p.textContent = w; return p; }));
    status('Press play to bring it to life');
  } catch (error) { if (token === songToken) { notice(error.message); status('Could not load this piece'); } }
  finally { if (token === songToken) $('#play').disabled = !song; }
}
function selectedVoice(part) {
  const analyzed = song.analysis.parts.find(p => p.channel === part.channel);
  const role = mix[part.channel]?.role || analyzed.role;
  const id = instrumentFor({channel:part.channel,program:part.programs[0]}, song.analysis, palettes[palette], mix[part.channel]);
  return { id, role, name: instruments[id]?.name || `${palettes[palette].kit === 'glass' ? 'Glass' : palettes[palette].kit === 'machine' ? 'Machine' : 'Brush'} percussion` };
}
function renderParts() {
  const fragment = document.createDocumentFragment();
  song.parts.forEach((part, i) => {
    mix[part.channel] ||= { mute:false, solo:false, gain:1, role:'', instrument:'' };
    const chosen = selectedVoice(part);
    const card = document.createElement('div'); card.className = 'part';
    const top = document.createElement('div'); top.className = 'part-top';
    const bar = document.createElement('span'); bar.className = 'part-color'; bar.style.background = colors[i % colors.length];
    const name = document.createElement('span'); name.className = 'part-name'; name.textContent = chosen.name; name.title = part.name;
    top.append(bar, name);
    for (const [key, label] of [['mute', 'M'], ['solo', 'S']]) {
      const b = document.createElement('button'); b.textContent = label; b.setAttribute('aria-pressed', String(mix[part.channel][key]));
      b.setAttribute('aria-label', `${key === 'mute' ? 'Mute' : 'Solo'} channel ${part.channel + 1}`);
      b.onclick = () => { customized(); mix[part.channel][key] = !mix[part.channel][key]; b.setAttribute('aria-pressed', String(mix[part.channel][key])); invalidate(); renderLegend(); };
      top.append(b);
    }
    const detail = document.createElement('small'); detail.textContent = `CH ${String(part.channel + 1).padStart(2, '0')} · ${part.family} · ${part.count.toLocaleString()} notes`;
    const roleLabel = document.createElement('label'); roleLabel.textContent = 'Musical role';
    const roleSelect = document.createElement('select'); roleSelect.setAttribute('aria-label', `Musical role for channel ${part.channel + 1}`);
    roleSelect.append(new Option(`Auto · ${roleNames[song.analysis.parts.find(p=>p.channel===part.channel).role]}`, ''));
    for(const role of roles) if(role !== 'percussion' || part.channel === 9) roleSelect.append(new Option(roleNames[role], role));
    roleSelect.value = mix[part.channel].role; roleSelect.disabled = part.channel === 9;
    roleSelect.onchange = () => { customized(); mix[part.channel].role = roleSelect.value; invalidate(); renderParts(); };
    roleLabel.append(roleSelect);
    const voiceLabel = document.createElement('label'); voiceLabel.textContent = 'Instrument';
    const voiceSelect = document.createElement('select'); voiceSelect.setAttribute('aria-label', `Instrument for channel ${part.channel + 1}`);
    voiceSelect.append(new Option('Auto · follows the palette', ''));
    if(part.channel !== 9) for(const [id, voice] of Object.entries(instruments)) voiceSelect.append(new Option(voice.name, id));
    voiceSelect.value = mix[part.channel].instrument; voiceSelect.disabled = part.channel === 9;
    voiceSelect.onchange = () => { customized(); manualVoices.add(part.channel); mix[part.channel].instrument = voiceSelect.value; invalidate(); renderParts(); };
    voiceLabel.append(voiceSelect);
    const gain = document.createElement('input'); gain.type = 'range'; gain.min = 0; gain.max = 1.6; gain.step = 0.01; gain.value = mix[part.channel].gain;
    gain.setAttribute('aria-label', `Volume for channel ${part.channel + 1}`);
    gain.onchange = () => { customized(); mix[part.channel].gain = Number(gain.value); invalidate(); };
    card.append(top, detail, roleLabel, voiceLabel, gain); fragment.append(card);
  });
  $('#parts').replaceChildren(fragment); renderLegend();
}
function renderLegend() {
  $('#voice-legend').replaceChildren(...song.parts.map((part,i)=>{
    const b = document.createElement('button'); b.style.setProperty('--voice-color', colors[i % colors.length]);
    b.textContent = `${part.channel + 1} · ${selectedVoice(part).name}`;
    b.setAttribute('aria-label', `Isolate channel ${part.channel + 1}: ${selectedVoice(part).name}`);
    b.setAttribute('aria-pressed',String(mix[part.channel].solo)); b.classList.toggle('muted',mix[part.channel].mute);
    b.onclick=()=>isolateChannel(part.channel); return b;
  }));
  $('#clear-solo').hidden = !Object.values(mix).some(m=>m.solo);
}
function isolateChannel(channel) {
  if(!song)return;
  customized(); const wasSolo = mix[channel]?.solo;
  for(const part of song.parts) mix[part.channel].solo = !wasSolo && part.channel === channel;
  if(!wasSolo)mix[channel].mute=false;
  invalidate(wasSolo ? 'Ensemble restored · press play to render' : `Channel ${channel + 1} isolated · press play to render`);
  renderParts();
}
$('#clear-solo').onclick = () => { customized(); for(const m of Object.values(mix))m.solo=false; invalidate(); renderParts(); };
function seekTo(value) {
  const wasPlaying = playing; stopSource(); offset = Math.max(0,Math.min(value,audioBuffer?.duration || song?.duration || 0));
  $('#seek').value=offset; $('#elapsed').textContent=formatTime(offset); if(wasPlaying)startPlayback();
}
function renderSections() {
  $('#sections').replaceChildren(...song.analysis.sections.map(section=>{
    const b=document.createElement('button'); b.textContent=`${section.label} ${formatTime(section.start)}`;
    b.style.flexGrow=Math.max(1,section.end-section.start); b.onclick=()=>seekTo(section.start);return b;
  }));
}
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{
  viewMode=b.dataset.view; document.querySelectorAll('[data-view]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));
  $('.stage').classList.toggle('piano-mode',viewMode==='piano');
});
async function ensureAudio() {
  if (!audioContext) { audioContext = new AudioContext(); output = audioContext.createGain(); output.gain.value = Number($('#volume').value); output.connect(audioContext.destination); }
  await audioContext.resume();
}
function startPlayback() {
  if (!audioBuffer) return;
  if (offset >= audioBuffer.duration - 0.02) offset = 0;
  stopSource(); source = audioContext.createBufferSource(); source.buffer = audioBuffer; source.connect(output);
  startedAt = audioContext.currentTime; playing = true;
  source.onended = () => { playing = false; source = null; offset = 0; updatePlayButton(); if (looping) startPlayback(); else { status('End of piece'); $('#visual-status').textContent = 'READY TO PLAY'; } };
  source.start(0, offset); updatePlayButton(); status('Playing · ' + palettes[palette].name); $('#visual-status').textContent = 'NOW PLAYING';
}
function renderSong() {
  if (!song) return;
  cancelRender(); pause();
  const localWorker = new Worker(new URL('./render-worker.js', import.meta.url), { type: 'module' }); worker = localWorker;
  updatePlayButton(); status('Shaping instruments…'); $('#visual-status').textContent = 'RENDERING';
  worker.onmessage = async ({ data }) => {
    if (worker !== localWorker) return;
    if (data.type === 'progress') { $('#render-progress').style.width = `${data.progress * 100}%`; status(`${data.stage} · ${Math.round(data.progress * 100)}%`); }
    if (data.type === 'error') { cancelRender(); notice(data.message); status('Render failed · try another piece'); $('#visual-status').textContent = 'RENDER FAILED'; }
    if (data.type === 'complete') {
      worker.terminate(); worker = null; rendered = data;
      $('#engine-name').textContent = `${data.stats.backend === 'wasm' ? 'WebAssembly' : 'JavaScript'} · ${data.stats.renderSeconds.toFixed(1)}s render`;
      audioBuffer = audioContext.createBuffer(2, data.left.length, data.sampleRate);
      audioBuffer.copyToChannel(data.left, 0); audioBuffer.copyToChannel(data.right, 1);
      $('#seek').max = audioBuffer.duration; $('#duration').textContent = formatTime(audioBuffer.duration);
      $('#export').disabled = false; $('#render-progress').style.width = '100%';
      computePeaks(); startPlayback();
    }
  };
  worker.onerror = event => { if (worker !== localWorker) return; cancelRender(); notice(event.message || 'The audio renderer stopped unexpectedly.'); status('Render failed'); };
  worker.postMessage({ song, options: { palette, mix, brightness: Number($('#brightness').value), space: Number($('#space').value), sampleRate: Number($('#quality').value), expression: Number($('#expression').value), resonance: Number($('#resonance').value), arrangement: $('#smart-balance').checked } });
}
$('#play').onclick = async () => {
  if (worker) { cancelRender(); status('Rendering cancelled'); $('#visual-status').textContent = 'READY TO RENDER'; return; }
  try { await ensureAudio(); if (playing) { pause(); status('Paused'); $('#visual-status').textContent = 'PAUSED'; } else if (audioBuffer) startPlayback(); else renderSong(); }
  catch (error) { notice(error.message); }
};
$('#seek').addEventListener('input', () => seekTo(Number($('#seek').value)));
$('#volume').oninput = () => { if (output) output.gain.setTargetAtTime(Number($('#volume').value), audioContext.currentTime, 0.02); };
$('#loop').onclick = () => { looping = !looping; $('#loop').setAttribute('aria-pressed', String(looping)); };
function adjacent(direction) { const items = filteredLibrary(); if (!items.length) return; const i = items.findIndex(s => s.id === current?.id); loadSong(items[(i + direction + items.length) % items.length]); }
$('#previous').onclick = () => adjacent(-1); $('#next').onclick = () => adjacent(1);
$('#search').oninput = displayLibrary; $('#variant').onchange = displayLibrary;
function configureCollection() {
  const info=collections[collection];
  $('#collection-name').textContent=info.name; $('#collection-credit').textContent=info.credit; $('#collection-art').textContent=info.art;
  $('#collection-source').hidden=!info.source;
  if(info.source) $('#collection-source').href=info.source;
  const variants=collectionVariants(collection==='imported'?imported:library,collection);
  $('#variant').replaceChildren(...variants.map(v=>new Option(v,v)));
  $('#variant').disabled=variants.length<2;
  $('#search').value=''; displayLibrary();
}
$('#collection-select').onchange = async () => {
  collection=$('#collection-select').value; configureCollection();
  const tracks=filteredLibrary();
  const first=tracks.find(t=>t.title===(collection==='oot'?'Title Theme 1':'Prelude'))||tracks[0];
  if(first) await loadSong(first);
};
document.querySelectorAll('[data-palette]').forEach(b => b.onclick = () => {
  customized(); releaseAuthoredVoices(mix,interpretation,manualVoices); palette = b.dataset.palette;
  document.querySelectorAll('[data-palette]').forEach(x => { x.classList.toggle('selected', x === b); x.setAttribute('aria-pressed', String(x === b)); });
  $('#brightness').value = palettes[palette].brightness; $('#brightness-value').textContent = `${Math.round(palettes[palette].brightness * 100)}%`;
  $('#space').value = palettes[palette].space; $('#space-value').textContent = `${Math.round(palettes[palette].space * 100)}%`;
  $('#track-description').textContent = palettes[palette].description; invalidate(); if(song)renderParts();
});
for (const id of ['brightness', 'space', 'expression', 'resonance']) {
  $('#' + id).oninput = () => $('#' + id + '-value').textContent = Math.round(Number($('#' + id).value) * 100) + '%';
  $('#' + id).onchange = () => { customized(); invalidate(); };
}
$('#quality').onchange = () => invalidate();
$('#smart-balance').onchange = () => { customized(); invalidate(); };
$('#reset').onclick = () => { customized(); $('#brightness').value = palettes[palette].brightness; $('#space').value = palettes[palette].space; $('#expression').value = .75; $('#resonance').value = .4; $('#smart-balance').checked = true; for (const id of ['brightness', 'space', 'expression', 'resonance']) $('#' + id).oninput(); invalidate(); };
$('#export').onclick = () => {
  if (!rendered) return;
  const url = URL.createObjectURL(new Blob([encodeWav(rendered)], { type: 'audio/wav' }));
  const a = document.createElement('a'); a.href = url; a.download = `${current.title.replace(/[^\w\s-]/g, '')} - ${palettes[palette].name}.wav`; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
  notice('Your stereo WAV is ready to save.');
};
$('#import').onclick = $('#import-small').onclick = () => $('#file-input').click();
async function importFiles(files) {
  let first;
  for (const file of files) {
    if (!/\.midi?$/i.test(file.name)) { notice('Choose a .mid or .midi file.'); continue; }
    if (file.size > 20 * 1024 * 1024) { notice('Please choose a MIDI file smaller than 20 MB.'); continue; }
    try {
      const bytes = await file.arrayBuffer(); parseMidi(bytes, file.name);
      const item = { id: crypto.randomUUID(), title: file.name.replace(/\.midi?$/i, ''), original: file.name, bytes, variant: 'Imported', disc: 0, number: imported.length + 1 };
      imported.push(item); first ||= item;
    } catch (error) { notice(`${file.name}: ${error.message}`); }
  }
  if (first) { collection='imported'; $('#collection-select').value=collection; configureCollection(); await loadSong(first); }
}
$('#file-input').onchange = async e => { await importFiles([...e.target.files]); e.target.value = ''; };
let dragDepth = 0;
window.addEventListener('dragenter', e => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); dragDepth++; document.body.classList.add('drop-active'); } });
window.addEventListener('dragover', e => e.preventDefault());
window.addEventListener('dragleave', () => { if (--dragDepth <= 0) document.body.classList.remove('drop-active'); });
window.addEventListener('drop', e => { e.preventDefault(); dragDepth = 0; document.body.classList.remove('drop-active'); importFiles([...e.dataTransfer.files]); });
$('#about').onclick = () => $('#about-dialog').showModal();
document.querySelectorAll('.dialog-close').forEach(b => b.onclick = () => $('#about-dialog').close());
document.addEventListener('keydown', e => { if (e.code === 'Space' && !['INPUT', 'SELECT', 'BUTTON', 'TEXTAREA'].includes(document.activeElement.tagName) && !$('#about-dialog').open) { e.preventDefault(); $('#play').click(); } });

function computePeaks() {
  wavePeaks = new Float32Array(400); const stride = Math.ceil(rendered.left.length / 400);
  for (let i = 0; i < 400; i++) { let peak = 0; for (let j = i * stride; j < Math.min((i + 1) * stride, rendered.left.length); j += 20) peak = Math.max(peak, Math.abs(rendered.left[j])); wavePeaks[i] = peak; }
}
function sizeCanvas(canvas) {
  const rect = canvas.getBoundingClientRect(), ratio = Math.min(devicePixelRatio || 1, 2);
  if (canvas.width !== Math.round(rect.width * ratio) || canvas.height !== Math.round(rect.height * ratio)) { canvas.width = Math.round(rect.width * ratio); canvas.height = Math.round(rect.height * ratio); }
  const ctx = canvas.getContext('2d'); ctx.setTransform(ratio, 0, 0, ratio, 0, 0); return { ctx, w: rect.width, h: rect.height };
}
function drawWave(time) {
  const { ctx, w, h } = sizeCanvas($('#waveform')); ctx.clearRect(0, 0, w, h);
  const ratio = time / (audioBuffer?.duration || song?.duration || 1), bars = Math.floor(w / 4);
  for (let i = 0; i < bars; i++) {
    const value = wavePeaks ? Math.sqrt(wavePeaks[Math.floor(i / bars * wavePeaks.length)] / 0.88) : 0.035;
    const height = Math.min(h - 3, Math.max(2, value * (h - 3)));
    ctx.fillStyle = i / bars <= ratio ? '#b4eac8' : '#365449'; ctx.fillRect(i * 4, (h - height) / 2, 2, height);
  }
}
let lastFrame = 0;
function animate(now) {
  if (now - lastFrame > (reducedMotion ? 150 : 32)) {
    const time = currentTime(); visualizer.draw({song, analysis:song?.analysis, palette, mix, mode:viewMode, time, playing, now, reducedMotion}); drawWave(time);
    if(song) { const section=song.analysis.sections.find(s=>time>=s.start&&time<s.end)||song.analysis.sections.at(-1); $('#section-label').textContent=section?.label||'Opening'; $('#sections').querySelectorAll('button').forEach((b,i)=>b.setAttribute('aria-current',String(song.analysis.sections[i]===section))); }
    $('#elapsed').textContent = formatTime(time);
    if (document.activeElement !== $('#seek')) $('#seek').value = time;
    lastFrame = now;
  }
  requestAnimationFrame(animate);
}
requestAnimationFrame(animate);
try {
  const response = await fetch(new URL('./library/index.json', document.baseURI), { cache: 'no-cache' });
  if (response.ok) library = await response.json();
  const available=Object.keys(collections).filter(id=>id==='imported'||library.some(item=>collectionOf(item)===id));
  $('#collection-select').replaceChildren(...available.map(id=>new Option(collections[id].name,id)));
  collection=available[0]; configureCollection();
  const initial = library.find(s => s.variant === 'GM' && s.title === 'Prelude') || library[0];
  if (initial) await loadSong(initial);
  else { $('#track-title').textContent = 'Your next world'; $('#track-kicker').textContent = 'DROP IN A MIDI FILE'; $('#play').disabled = true; status('Import a MIDI file to begin'); }
} catch { displayLibrary(); status('Import a MIDI file to begin'); $('#play').disabled = true; }
