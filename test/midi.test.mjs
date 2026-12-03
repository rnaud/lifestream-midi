import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseMidi } from '../src/midi.js';
import { renderAudio, encodeWav } from '../src/synth.js';

const vlq = n => { const a = [n & 127]; while ((n >>= 7)) a.unshift((n & 127) | 128); return a; };
const event = (ticks, ...bytes) => [...vlq(ticks), ...bytes];
function midi(tracks, division = 480) {
  const header = Buffer.from([77, 84, 104, 100, 0, 0, 0, 6, 0, tracks.length > 1 ? 1 : 0, 0, tracks.length, division >> 8, division & 255]);
  return Buffer.concat([header, ...tracks.map(events => { const data = Buffer.from([...events.flat(), 0, 255, 47, 0]); const h = Buffer.alloc(8); h.write('MTrk'); h.writeUInt32BE(data.length, 4); return Buffer.concat([h, data]); })]);
}
test('format 1 notes follow the shared changing tempo map', () => {
  const song = parseMidi(midi([
    [event(0, 255, 81, 3, 7, 161, 32), event(480, 255, 81, 3, 15, 66, 64)],
    [event(0, 144, 60, 100), event(960, 128, 60, 0)]
  ]));
  assert.equal(song.notes[0].duration, 1.5); assert.equal(song.duration, 1.5);
});
test('running status, sustain, and overlapping notes of the same pitch', () => {
  const song = parseMidi(midi([[
    event(0, 176, 64, 127), event(0, 144, 60, 100), event(120, 60, 90),
    event(120, 60, 0), event(120, 60, 0), event(120, 176, 64, 0)
  ]]));
  assert.equal(song.notes.length, 2); assert.equal(song.notes[0].duration, 0.5); assert.equal(song.notes[1].duration, 0.375);
});
test('program changes are retained per note and pitch bend range follows RPN', () => {
  const song = parseMidi(midi([[
    event(0, 192, 32), event(0, 144, 40, 100), event(100, 128, 40, 0),
    event(0, 192, 8), event(0, 144, 70, 100), event(0, 176, 101, 0),
    event(0, 176, 100, 0), event(0, 176, 6, 12), event(0, 224, 0, 96), event(100, 128, 70, 0)
  ]]));
  assert.deepEqual(song.notes.map(n => n.program), [32, 8]);
  assert.equal(song.automation[0].at(-1).bend, 6);
});
test('SMPTE division converts to seconds independently of tempo', () => {
  const song = parseMidi(midi([[event(0, 144, 60, 100), event(1000, 128, 60, 0)]], 0xe728));
  assert.equal(song.duration, 1);
});
test('truncated and unsupported files fail with a readable error', () => {
  assert.throws(() => parseMidi(Buffer.from('nope')), /not a Standard/);
  const valid = midi([[event(0, 144, 60, 100), event(480, 128, 60, 0)]]);
  assert.throws(() => parseMidi(valid.subarray(0, -3)), /incomplete/);
  const type2 = Buffer.from(valid); type2[9] = 2;
  assert.throws(() => parseMidi(type2), /Format 2/);
});
test('channel 10 uses percussion and does not sustain on pedal', () => {
  const song = parseMidi(midi([[event(0, 185, 64, 127), event(0, 153, 36, 100), event(120, 137, 36, 0), event(360, 185, 64, 0)]]));
  assert.equal(song.notes[0].family, 'Percussion'); assert.equal(song.notes[0].duration, 0.125);
});
test('all supplied playable MIDI files parse, and the empty bonus file is detected', async t => {
  let library;
  try { library = JSON.parse(await readFile(new URL('../public/library/index.json', import.meta.url))); }
  catch (error) { if (error.code !== 'ENOENT') throw error; t.skip('Local soundtrack archive is not included in the public repository.'); return; }
  const failures = [];
  for (const entry of library) {
    try {
      const song = parseMidi(await readFile(new URL('../public' + entry.file, import.meta.url)));
      assert.ok(song.duration > 0 && Number.isFinite(song.duration));
      assert.ok(song.notes.every(n => n.duration > 0 && Number.isFinite(n.start)));
    } catch (error) { failures.push([entry.original, error.message]); }
  }
  assert.deepEqual(failures, [['YGM - Bonus - Ygm079.mid', 'This MIDI file contains no playable notes.']]);
});
test('renderer is deterministic, finite, bounded, and produces valid stereo PCM', () => {
  const song = parseMidi(midi([[event(0, 144, 60, 100), event(480, 128, 60, 0)]]));
  const a = renderAudio(song, { sampleRate: 16000 }), b = renderAudio(song, { sampleRate: 16000 });
  assert.deepEqual(a.left, b.left); assert.ok(a.stats.rms > 0.001);
  assert.ok(a.left.every(n => Number.isFinite(n) && Math.abs(n) <= 0.881));
  assert.equal(a.left.at(-1), 0);
  const wav = Buffer.from(encodeWav(a));
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF'); assert.equal(wav.readUInt16LE(22), 2); assert.equal(wav.readUInt32LE(24), 16000);
  assert.equal(wav.length, 44 + a.left.length * 4);
});
test('mute and solo actually remove audio; palettes change the waveform', () => {
  const song = parseMidi(midi([[event(0, 144, 60, 100), event(480, 128, 60, 0)]]));
  const a = renderAudio(song, { sampleRate: 8000, mix: { 0: { mute: true } } });
  const b = renderAudio(song, { sampleRate: 8000, mix: { 1: { solo: true } } });
  assert.ok(a.left.every(n => n === 0)); assert.ok(b.left.every(n => n === 0));
  const c = renderAudio(song, { sampleRate: 8000, palette: 'velvet' }), d = renderAudio(song, { sampleRate: 8000, palette: 'prism' });
  assert.notDeepEqual(c.left, d.left);
});
