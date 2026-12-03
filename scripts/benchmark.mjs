import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { parseMidi } from '../src/midi.js';
import { renderAudio, encodeWav } from '../src/synth.js';
const library = JSON.parse(await readFile(new URL('../public/library/index.json', import.meta.url)));
await mkdir(new URL('../artifacts/', import.meta.url), { recursive: true });
const results = [];
for (const title of ['Prelude', "Tifa's Theme", 'Opening ~ Bombing Mission']) {
  const entry = library.find(e => e.variant === 'GM' && e.title === title);
  const song = parseMidi(await readFile(new URL('../public' + entry.file, import.meta.url)));
  const started = performance.now();
  const audio = renderAudio(song, { sampleRate: 32000, maxDuration: process.argv.includes('--full') ? song.duration : 25 });
  const stats = { title, ...audio.stats, audioSeconds: audio.duration, renderSeconds: +(performance.now() - started).toFixed(0) / 1000 };
  if (!audio.left.every(Number.isFinite) || !audio.right.every(Number.isFinite) || stats.rms <= 0 || stats.peak > 0.89) throw new Error('Invalid render: ' + title);
  results.push(stats); console.log(stats);
  await writeFile(new URL('../artifacts/' + title.replace(/[^a-z0-9]/gi, '-') + '.wav', import.meta.url), Buffer.from(encodeWav(audio)));
}
await writeFile(new URL('../artifacts/render-benchmarks.json', import.meta.url), JSON.stringify(results, null, 2));
