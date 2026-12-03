import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { createDemo } from '../scripts/demo.mjs';
import { parseMidi } from '../src/midi.js';

test('original hosted demo has playable instrument parts', () => {
  const song = parseMidi(createDemo());
  assert.equal(song.parts.length, 4);
  assert.ok(song.duration > 30 && song.duration < 40);
  assert.ok(song.notes.length > 200);
});

test('Pages build contains only app assets and original demo, with subpath-safe URLs', async () => {
  execFileSync(process.execPath, ['scripts/build.mjs'], { cwd: new URL('..', import.meta.url) });
  const dist = new URL('../dist/', import.meta.url);
  assert.deepEqual((await readdir(dist)).sort(), ['.nojekyll', 'index.html', 'library', 'src']);
  assert.deepEqual((await readdir(new URL('library/', dist))).sort(), ['first-light.mid', 'index.json']);
  const html = await readFile(new URL('index.html', dist), 'utf8');
  assert.doesNotMatch(html, /(?:href|src)="\/(?!\/)/);
  const app = await readFile(new URL('src/app.js', dist), 'utf8');
  assert.doesNotMatch(app, /(?:fetch|Worker)\('\//);
  const library = JSON.parse(await readFile(new URL('library/index.json', dist)));
  const base = new URL('https://example.github.io/lifestream-midi/');
  assert.equal(new URL(library[0].file, base).pathname, '/lifestream-midi/library/first-light.mid');
});
