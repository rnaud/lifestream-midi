import { mkdir, rm, copyFile, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createDemo } from './demo.mjs';
import { parseMidi } from '../src/midi.js';

const output = new URL('../dist/', import.meta.url);
await rm(output, { recursive: true, force: true });
await mkdir(new URL('src/', output), { recursive: true });
await mkdir(new URL('library/', output), { recursive: true });
// Explicit allowlist: publish app assets and indexed MIDI, not archives or recordings.
for (const file of ['index.html', 'src/app.js', 'src/collections.js', 'src/midi.js', 'src/synth.js', 'src/render-worker.js', 'src/style.css', 'src/instruments.js', 'src/arrangement.js', 'src/expression.js', 'src/expression-features.js', 'src/expression-model.js', 'src/visualizer.js']) {
  await copyFile(new URL('../' + file, import.meta.url), new URL(file, output));
}
const soundtrack = JSON.parse(await readFile(new URL('../public/library/index.json', import.meta.url)));
const published = [];
for (const item of soundtrack) {
  const filename = item.file.replace(/^\/?library\//, '');
  if (!/^(?:oot-)?\d+\.mid$/.test(filename)) throw new Error(`Invalid library path: ${item.file}`);
  const input = new URL('../public/library/' + filename, import.meta.url);
  try { parseMidi(await readFile(input), item.original); }
  catch (error) {
    if (error.message === 'This MIDI file contains no playable notes.') {
      console.log(`Skipping empty MIDI: ${item.original}`);
      continue;
    }
    throw error;
  }
  await copyFile(input, new URL('library/' + filename, output));
  published.push({ ...item, file: 'library/' + filename });
}
await writeFile(new URL('library/first-light.mid', output), createDemo());
await writeFile(new URL('library/index.json', output), JSON.stringify([...published,
  { id: 'first-light', file: 'library/first-light.mid', variant: 'Demo', title: 'First light', disc: 0, number: 1, original: 'First light.mid' }
], null, 2));
await writeFile(new URL('.nojekyll', output), '');
console.log(`Built GitHub Pages bundle in ${fileURLToPath(output)} (${published.length} soundtrack MIDIs and original demo).`);
