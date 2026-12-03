import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { parseMidi } from '../src/midi.js';
const library = JSON.parse(await readFile(new URL('../public/library/index.json', import.meta.url)));
const results = [], errors = [];
for (const item of library) {
  try {
    const song = parseMidi(await readFile(new URL('../public' + item.file, import.meta.url)), item.original);
    results.push({ title: item.title, variant: item.variant, seconds: Math.round(song.duration), notes: song.notes.length, parts: song.parts.length, families: [...new Set(song.parts.map(p => p.family))] });
  } catch (error) { errors.push({ file: item.original, error: error.message }); }
}
await mkdir(new URL('../artifacts/', import.meta.url), { recursive: true });
await writeFile(new URL('../artifacts/library-analysis.json', import.meta.url), JSON.stringify({ results, errors }, null, 2));
console.log(JSON.stringify({ parsed: results.length, errors, variants: [...new Set(results.map(r => r.variant))], examples: results.filter(r => r.variant === 'GM').slice(0, 6) }, null, 2));
if (errors.some(e => e.file !== 'YGM - Bonus - Ygm079.mid' || !e.error.includes('no playable notes'))) process.exitCode = 1;
