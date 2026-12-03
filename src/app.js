import { parseMidi } from './midi.js';
import { palettes, encodeWav } from './synth.js';
const $ = s => document.querySelector(s);
const colors = ['#a8e8bc', '#a5cfe7', '#d6bfec', '#f1cc9a', '#a1dbc8', '#ebafae', '#b5c3ee', '#cce39a'];
let library = [], imported = [], current = null, song = null, songToken = 0;
let palette = 'lifestream', mix = {}, worker = null, rendered = null, audioBuffer = null;
let audioContext = null, output = null, source = null, playing = false, offset = 0, startedAt = 0, looping = false;
let wavePeaks = null, noticeTimer;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const formatTime = s => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;
function notice(message) { $('#notice').textContent = message; $('#notice').hidden = false; clearTimeout(noticeTimer); noticeTimer = setTimeout(() => $('#notice').hidden = true, 6500); }
function status(message) { $('#render-status').textContent = message; }
function filteredLibrary() {
  const query = $('#search').value.toLowerCase(), variant = $('#variant').value;
  return (variant === 'Imported' ? imported : library.filter(s => s.variant === variant)).filter(s => s.title.toLowerCase().includes(query));
}
function displayLibrary() {
  const items = filteredLibrary(); $('#library-count').textContent = `${items.length} ${items.length === 1 ? 'piece' : 'pieces'}`;
  const fragment = document.createDocumentFragment(); let disc = -1;
  for (const item of items) {
    if (item.disc !== disc) {
      const heading = document.createElement('div'); heading.className = 'disc-label';
      heading.textContent = item.disc ? `DISC ${String(item.disc).padStart(2, '0')}` : item.variant === 'Imported' ? 'YOUR MIDI FILES' : item.variant === 'Demo' ? 'ORIGINAL DEMO' : 'BONUS TRACKS';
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
function invalidate(message = 'Sound updated · press play to render') {
  pause(); cancelRender(); rendered = null; audioBuffer = null; wavePeaks = null; offset = 0;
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
    song = next; current = item; mix = {}; displayLibrary(); renderParts();
    $('#track-title').textContent = item.title;
    $('#track-kicker').textContent = item.variant === 'Imported' ? 'YOUR MIDI · REIMAGINED' : item.variant === 'Demo' ? 'LIFESTREAM · ORIGINAL DEMO' : `FINAL FANTASY VII · ${item.disc ? `DISC ${String(item.disc).padStart(2, '0')}` : 'BONUS TRACK'} · ${item.variant}`;
    $('.breadcrumb b').textContent = item.variant === 'Imported' ? 'Your collection' : item.variant === 'Demo' ? 'First light' : 'Final Fantasy VII';
    $('#track-description').textContent = palettes[palette].description;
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
function renderParts() {
  const fragment = document.createDocumentFragment();
  song.parts.forEach((part, i) => {
    mix[part.channel] = { mute: false, solo: false, gain: 1 };
    const card = document.createElement('div'); card.className = 'part';
    const top = document.createElement('div'); top.className = 'part-top';
    const bar = document.createElement('span'); bar.className = 'part-color'; bar.style.background = colors[i % colors.length];
    const name = document.createElement('span'); name.className = 'part-name'; name.textContent = part.family; name.title = part.name;
    top.append(bar, name);
    for (const [key, label] of [['mute', 'M'], ['solo', 'S']]) {
      const b = document.createElement('button'); b.textContent = label; b.setAttribute('aria-pressed', 'false');
      b.setAttribute('aria-label', `${key === 'mute' ? 'Mute' : 'Solo'} ${part.family}, channel ${part.channel + 1}`);
      b.onclick = () => { mix[part.channel][key] = !mix[part.channel][key]; b.setAttribute('aria-pressed', String(mix[part.channel][key])); invalidate(); };
      top.append(b);
    }
    const detail = document.createElement('small'); detail.textContent = `CH ${String(part.channel + 1).padStart(2, '0')} · ${part.count.toLocaleString()} notes`;
    const gain = document.createElement('input'); gain.type = 'range'; gain.min = 0; gain.max = 1.6; gain.step = 0.01; gain.value = 1;
    gain.setAttribute('aria-label', `${part.family} volume, channel ${part.channel + 1}`);
    gain.onchange = () => { mix[part.channel].gain = Number(gain.value); invalidate(); };
    card.append(top, detail, gain); fragment.append(card);
  });
  $('#parts').replaceChildren(fragment);
}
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
  cancelRender(); pause(); offset = 0;
  const localWorker = new Worker(new URL('./render-worker.js', import.meta.url), { type: 'module' }); worker = localWorker;
  updatePlayButton(); status('Shaping instruments…'); $('#visual-status').textContent = 'RENDERING';
  worker.onmessage = async ({ data }) => {
    if (worker !== localWorker) return;
    if (data.type === 'progress') { $('#render-progress').style.width = `${data.progress * 100}%`; status(`${data.stage} · ${Math.round(data.progress * 100)}%`); }
    if (data.type === 'error') { cancelRender(); notice(data.message); status('Render failed · try another piece'); $('#visual-status').textContent = 'RENDER FAILED'; }
    if (data.type === 'complete') {
      worker.terminate(); worker = null; rendered = data;
      audioBuffer = audioContext.createBuffer(2, data.left.length, data.sampleRate);
      audioBuffer.copyToChannel(data.left, 0); audioBuffer.copyToChannel(data.right, 1);
      $('#seek').max = audioBuffer.duration; $('#duration').textContent = formatTime(audioBuffer.duration);
      $('#export').disabled = false; $('#render-progress').style.width = '100%';
      computePeaks(); startPlayback();
    }
  };
  worker.onerror = event => { if (worker !== localWorker) return; cancelRender(); notice(event.message || 'The audio renderer stopped unexpectedly.'); status('Render failed'); };
  worker.postMessage({ song, options: { palette, mix, brightness: Number($('#brightness').value), space: Number($('#space').value), sampleRate: Number($('#quality').value) } });
}
$('#play').onclick = async () => {
  if (worker) { cancelRender(); status('Rendering cancelled'); $('#visual-status').textContent = 'READY TO RENDER'; return; }
  try { await ensureAudio(); if (playing) { pause(); status('Paused'); $('#visual-status').textContent = 'PAUSED'; } else if (audioBuffer) startPlayback(); else renderSong(); }
  catch (error) { notice(error.message); }
};
$('#seek').addEventListener('input', () => {
  const wasPlaying = playing; stopSource(); offset = Number($('#seek').value);
  $('#elapsed').textContent = formatTime(offset); if (wasPlaying) startPlayback();
});
$('#volume').oninput = () => { if (output) output.gain.setTargetAtTime(Number($('#volume').value), audioContext.currentTime, 0.02); };
$('#loop').onclick = () => { looping = !looping; $('#loop').setAttribute('aria-pressed', String(looping)); };
function adjacent(direction) { const items = filteredLibrary(); if (!items.length) return; const i = items.findIndex(s => s.id === current?.id); loadSong(items[(i + direction + items.length) % items.length]); }
$('#previous').onclick = () => adjacent(-1); $('#next').onclick = () => adjacent(1);
$('#search').oninput = displayLibrary; $('#variant').onchange = displayLibrary;
document.querySelectorAll('[data-palette]').forEach(b => b.onclick = () => {
  palette = b.dataset.palette;
  document.querySelectorAll('[data-palette]').forEach(x => { x.classList.toggle('selected', x === b); x.setAttribute('aria-pressed', String(x === b)); });
  $('#brightness').value = palettes[palette].brightness; $('#brightness-value').textContent = `${Math.round(palettes[palette].brightness * 100)}%`;
  $('#track-description').textContent = palettes[palette].description; invalidate();
});
for (const id of ['brightness', 'space']) {
  $('#' + id).oninput = () => $('#' + id + '-value').textContent = Math.round(Number($('#' + id).value) * 100) + '%';
  $('#' + id).onchange = () => invalidate();
}
$('#quality').onchange = () => invalidate();
$('#reset').onclick = () => { $('#brightness').value = palettes[palette].brightness; $('#space').value = 0.35; for (const id of ['brightness', 'space']) $('#' + id).oninput(); invalidate(); };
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
  if (first) { $('#variant').value = 'Imported'; $('#search').value = ''; await loadSong(first); }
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
function drawScene(time, now) {
  const { ctx, w, h } = sizeCanvas($('#visualizer'));
  const phase = reducedMotion ? 0 : now / 1000;
  const tint = palette === 'velvet' ? [94, 78, 121] : palette === 'prism' ? [130, 103, 58] : [64, 115, 88];
  ctx.fillStyle = '#10231f'; ctx.fillRect(0, 0, w, h);
  const glow = ctx.createRadialGradient(w * 0.73, h * 0.35, 0, w * 0.63, h * 0.4, w * 0.73);
  glow.addColorStop(0, `rgba(${tint},.8)`); glow.addColorStop(.4, `rgba(${tint},.22)`); glow.addColorStop(1, '#091c1c'); ctx.fillStyle = glow; ctx.fillRect(0, 0, w, h);
  // Fine contour lines form a gently moving landscape, drawn entirely in code.
  for (let row = 0; row < 30; row++) {
    ctx.beginPath();
    for (let x = 0; x <= w + 8; x += 8) {
      const nx = x / w;
      const ridge = Math.sin(nx * 6 + 0.4) * 25 + Math.sin(nx * 11.2 - row * 0.065) * 14;
      const y = h * 0.75 + row * 5.3 + ridge * (1 + row * 0.012) + Math.sin(nx * 3 + phase * 0.12) * 6;
      if (!x) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = `rgba(145,207,166,${0.12 - row * 0.0025})`; ctx.lineWidth = 0.7; ctx.stroke();
  }
  const orbX = w * 0.78, orbY = h * 0.39;
  for (let i = 0; i < 4; i++) {
    ctx.beginPath(); ctx.ellipse(orbX, orbY, 55 + i * 15, 83 + i * 9, -.5 + i * .23 + phase * .015, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(191,232,188,${0.09 - i * .014})`; ctx.lineWidth = 0.8; ctx.stroke();
  }
  for (let i = 0; i < 85; i++) {
    const x = (Math.sin(i * 127.1) * 43758.54 % 1 + 1) % 1 * w;
    const y = ((Math.cos(i * 311.7) * 17381.1 % 1 + 1) % 1 * h - phase * (i % 4 + 1) * 0.8 + h * 100) % h;
    ctx.fillStyle = `rgba(197,234,202,${0.12 + (Math.sin(phase * .6 + i) + 1) * .1})`; ctx.fillRect(x, y, i % 5 === 0 ? 2 : 1, i % 5 === 0 ? 2 : 1);
  }
  if (song) {
    const horizon = h * .86, span = 7;
    const at = playing || offset > 0 ? time : Math.min(12, song.duration * .1);
    for (const n of song.notes) {
      if (n.start > at + span) break;
      if (n.start + n.duration < at - 0.5) continue;
      const part = song.parts.findIndex(p => p.channel === n.channel);
      const x = w * .47 + (n.pitch - 34) / 64 * w * .48;
      if (x < w * .42 || x > w - 20) continue;
      const y = horizon - (n.start - at) / span * h * .8;
      const nh = Math.min(60, Math.max(3, n.duration / span * h * .8));
      const active = playing && n.start <= at && n.start + n.duration >= at;
      ctx.globalAlpha = active ? .9 : .3; ctx.fillStyle = colors[Math.max(0, part) % colors.length];
      ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = active ? 14 : 0;
      ctx.beginPath(); ctx.roundRect(x, y - nh, 3 + n.velocity * 2, nh, 2); ctx.fill();
      if (active) { ctx.beginPath(); ctx.arc(x + 2, horizon, 3 + n.velocity * 2, 0, Math.PI * 2); ctx.fill(); }
    }
    ctx.globalAlpha = 1; ctx.shadowBlur = 0;
  }
  const shade = ctx.createLinearGradient(0, 0, w, 0); shade.addColorStop(0, '#10231f90'); shade.addColorStop(.55, '#10231f00'); ctx.fillStyle = shade; ctx.fillRect(0, 0, w, h);
}
let lastFrame = 0;
function animate(now) {
  if (now - lastFrame > (reducedMotion ? 150 : 32)) {
    const time = currentTime(); drawScene(time, now); drawWave(time);
    $('#elapsed').textContent = formatTime(time);
    if (document.activeElement !== $('#seek')) $('#seek').value = time;
    lastFrame = now;
  }
  requestAnimationFrame(animate);
}
requestAnimationFrame(animate);
try {
  const response = await fetch(new URL('./library/index.json', document.baseURI));
  if (response.ok) library = await response.json();
  const variants = [...new Set(library.map(item => item.variant))].sort((a, b) => a === 'GM' ? -1 : b === 'GM' ? 1 : a.localeCompare(b));
  $('#variant').replaceChildren(...[...variants, 'Imported'].map(value => new Option(value, value)));
  const hasSoundtrack = library.some(item => item.variant === 'GM');
  $('#collection-name').textContent = hasSoundtrack ? 'Final Fantasy VII' : 'Lifestream sessions';
  $('#collection-credit').textContent = hasSoundtrack ? 'Nobuo Uematsu · MIDI collection' : 'Original demo · bring your own MIDI';
  $('#collection-art').textContent = hasSoundtrack ? 'VII' : '◈';
  displayLibrary();
  const initial = library.find(s => s.variant === 'GM' && s.title === 'Prelude') || library[0];
  if (initial) await loadSong(initial);
  else { $('#track-title').textContent = 'Your next world'; $('#track-kicker').textContent = 'DROP IN A MIDI FILE'; $('#play').disabled = true; status('Import a MIDI file to begin'); }
} catch { displayLibrary(); status('Import a MIDI file to begin'); $('#play').disabled = true; }
