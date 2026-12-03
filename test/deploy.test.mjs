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

test('Pages build includes playable soundtrack variants and demo with subpath-safe URLs', async () => {
  execFileSync(process.execPath, ['scripts/build.mjs'], { cwd: new URL('..', import.meta.url) });
  const dist = new URL('../dist/', import.meta.url);
  assert.deepEqual((await readdir(dist)).sort(), ['.nojekyll', 'index.html', 'library', 'src']);
  const html = await readFile(new URL('index.html', dist), 'utf8');
  assert.doesNotMatch(html, /(?:href|src)="\/(?!\/)/);
  const app = await readFile(new URL('src/app.js', dist), 'utf8');
  assert.doesNotMatch(app, /(?:fetch|Worker)\('\//);
  // Every relative module dependency, including the trained weights, must ship.
  for(const file of (await readdir(new URL('src/',dist))).filter(f=>f.endsWith('.js'))){
    const module = new URL('src/'+file,dist), source=await readFile(module,'utf8');
    for(const match of source.matchAll(/from ['"](\.\/?[^'"]+)['"]/g)) await readFile(new URL(match[1],module));
  }
  assert.ok(WebAssembly.validate(await readFile(new URL('src/voice.wasm',dist))));
  const version=html.match(/app\.js\?v=([a-f0-9]{12})/)[1];
  for(const file of ['index.html',...(await readdir(new URL('src/',dist))).filter(f=>f.endsWith('.js')).map(f=>'src/'+f)]){
    const path=new URL(file,dist),source=await readFile(path,'utf8');
    for(const match of source.matchAll(/['"](\.\/?[^'"\s]+\.(?:js|css|wasm))(?:\?v=([^'"\s]+))?['"]/g)){
      assert.equal(match[2],version,`${file}: dependency must use deployment revision`);
      await readFile(new URL(match[1],path));
    }
  }
  const library = JSON.parse(await readFile(new URL('library/index.json', dist)));
  assert.equal(library.length, 556); // 384 FFVII + 171 OoT + original demo.
  assert.equal(library.filter(item => item.collection === 'oot').length, 171);
  assert.equal(new Set(library.map(item=>item.id)).size, library.length);
  assert.equal(library.filter(item => item.variant === 'GM').length, 94);
  assert.deepEqual([...new Set(library.map(item => item.variant))].sort(), ['AWE', 'Arrangements', 'Demo', 'GM', 'Remixes', 'XG', 'YGM']);
  assert.ok(!library.some(item => item.original === 'YGM - Bonus - Ygm079.mid'));
  const files = await readdir(new URL('library/', dist));
  assert.equal(files.length, library.length + 1);
  const base = new URL('https://example.github.io/lifestream-midi/');
  for (const item of library) {
    assert.ok(new URL(item.file, base).pathname.startsWith('/lifestream-midi/library/'));
    const data = await readFile(new URL(item.file, dist));
    assert.ok(parseMidi(data).notes.length > 0);
    if (item.variant !== 'Demo') {
      const original = await readFile(new URL('../public/' + item.file, import.meta.url));
      assert.deepEqual(data, original);
    }
  }
  assert.ok(library.some(item => item.variant === 'Demo' && item.file === 'library/first-light.mid'));
});
