import { mkdir, rm, copyFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createDemo } from './demo.mjs';

const output = new URL('../dist/', import.meta.url);
await rm(output, { recursive: true, force: true });
await mkdir(new URL('src/', output), { recursive: true });
await mkdir(new URL('library/', output), { recursive: true });
// Explicit allowlist: never copy the local library, archive, recordings, or credentials.
for (const file of ['index.html', 'src/app.js', 'src/midi.js', 'src/synth.js', 'src/render-worker.js', 'src/style.css']) {
  await copyFile(new URL('../' + file, import.meta.url), new URL(file, output));
}
await writeFile(new URL('library/first-light.mid', output), createDemo());
await writeFile(new URL('library/index.json', output), JSON.stringify([
  { id: 'first-light', file: 'library/first-light.mid', variant: 'Demo', title: 'First light', disc: 0, number: 1, original: 'First light.mid' }
], null, 2));
await writeFile(new URL('.nojekyll', output), '');
console.log(`Built GitHub Pages bundle in ${fileURLToPath(output)} (original demo only).`);
