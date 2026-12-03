const families = ['Keys', 'Bells', 'Organ', 'Plucked', 'Bass', 'Strings', 'Ensemble', 'Brass', 'Reeds', 'Air', 'Lead', 'Atmosphere', 'Texture', 'World', 'Mallets', 'Effects'];
export function family(program, channel) { return channel === 9 ? 'Percussion' : program === 46 ? 'Harp' : families[Math.floor(program / 8)] || 'Keys'; }

// Standard MIDI File parser. All channels share one tempo map, including format 1.
export function parseMidi(input, filename = 'Untitled') {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.length > 20 * 1024 * 1024) throw new Error('Please choose a MIDI file smaller than 20 MB.');
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let p = 0;
  const need = (n, end = bytes.length) => { if (p + n > end) throw new Error('This MIDI file is incomplete or damaged.'); };
  const u8 = () => { need(1); return bytes[p++]; };
  const u16 = () => { need(2); const n = v.getUint16(p); p += 2; return n; };
  const u32 = () => { need(4); const n = v.getUint32(p); p += 4; return n; };
  const str = n => { need(n); const s = new TextDecoder().decode(bytes.subarray(p, p + n)); p += n; return s; };
  const vlq = end => { let n = 0; for (let i = 0; i < 4; i++) { need(1, end); const b = u8(); n = n * 128 + (b & 127); if (!(b & 128)) return n; } throw new Error('Invalid MIDI variable-length value.'); };
  if (str(4) !== 'MThd') throw new Error('This is not a Standard MIDI File (.mid or .midi).');
  const header = u32(); if (header < 6) throw new Error('Invalid MIDI header.');
  const format = u16(), count = u16(), division = u16();
  if (format > 1) throw new Error('Format 2 MIDI contains independent songs. Please export it as format 0 or 1.');
  if (!division) throw new Error('Invalid MIDI timing.');
  need(header - 6); p += header - 6;
  const events = [], tracks = [], warnings = new Set(); let lastTick = 0, sysex = 0;
  for (let ti = 0; ti < count; ti++) {
    if (str(4) !== 'MTrk') throw new Error('Missing MIDI track.');
    const len = u32(); need(len); const end = p + len;
    let tick = 0, running = 0; tracks.push({ name: `Track ${ti + 1}` });
    while (p < end) {
      tick += vlq(end); need(1, end); let status = u8();
      if (status < 128) { if (!running) throw new Error('Invalid MIDI running status.'); p--; status = running; }
      else if (status < 240) running = status;
      if (status === 255) {
        need(1, end); const type = u8(), size = vlq(end); need(size, end);
        if (type === 81 && size === 3) events.push({ tick, tempo: (bytes[p] << 16) | (bytes[p + 1] << 8) | bytes[p + 2], ti });
        if (type === 3) tracks[ti].name = new TextDecoder().decode(bytes.subarray(p, p + size)).replace(/\0/g, '').trim() || tracks[ti].name;
        p += size;
        if (type === 47) break;
      } else if (status === 240 || status === 247) {
        const size = vlq(end); need(size, end); sysex++; p += size; running = 0;
      } else {
        const type = status >> 4, ch = status & 15;
        if (type < 8 || type > 14) throw new Error('Unsupported MIDI system event.');
        need(type === 12 || type === 13 ? 1 : 2, end);
        const a = u8(), b = type === 12 || type === 13 ? 0 : u8();
        if (a > 127 || b > 127) throw new Error('Invalid MIDI event data.');
        events.push({ tick, type, ch, a, b, ti });
      }
      if (events.length > 1000000) throw new Error('This MIDI file has too many events to render safely.');
    }
    lastTick = Math.max(lastTick, tick); p = end;
  }
  events.sort((a, b) => a.tick - b.tick);
  let tempo = 500000, tick = 0, time = 0;
  const smpte = division & 32768;
  let ticksPerSecond = 0;
  if (smpte) { const fps = 256 - (division >> 8); ticksPerSecond = (fps === 29 ? 29.97 : fps) * (division & 255); if (!ticksPerSecond) throw new Error('Invalid SMPTE timing.'); }
  const delta = n => smpte ? n / ticksPerSecond : n * tempo / (division * 1000000);
  const channels = Array.from({ length: 16 }, () => ({ program: 0, volume: 100 / 127, expression: 1, pan: 0.5, sustain: false, bend: 0, bendRange: 2, rpnMSB: 127, rpnLSB: 127, active: new Map(), held: [], automation: [{ time: 0, volume: 100 / 127, expression: 1, pan: 0.5, bend: 0, modulation: 0 }], modulation: 0 }));
  const notes = []; const tempos = [];
  const finish = (n, at) => { n.duration = Math.max(0.01, at - n.start); notes.push(n); };
  const automate = (c, t) => c.automation.push({ time: t, volume: c.volume, expression: c.expression, pan: c.pan, bend: c.bend * c.bendRange, modulation: c.modulation });
  for (const e of events) {
    time += delta(e.tick - tick); tick = e.tick; e.time = time;
    if (e.tempo) { tempo = e.tempo; tempos.push({ time, bpm: 60000000 / tempo }); continue; }
    const c = channels[e.ch]; if (!c) continue;
    if (e.type === 12) c.program = e.a;
    if (e.type === 14) { c.bend = ((e.b << 7 | e.a) - 8192) / 8192; automate(c, time); }
    if (e.type === 11) {
      if (e.a === 0 || e.a === 32) { if (e.b) warnings.add('Bank variations use the nearest synthesized instrument family.'); }
      if (e.a === 7) c.volume = e.b / 127;
      if (e.a === 11) c.expression = e.b / 127;
      if (e.a === 10) c.pan = e.b / 127;
      if (e.a === 1) c.modulation = e.b / 127;
      if (e.a === 101) c.rpnMSB = e.b;
      if (e.a === 100) c.rpnLSB = e.b;
      if (e.a === 6 && c.rpnMSB === 0 && c.rpnLSB === 0) c.bendRange = e.b;
      if (e.a === 64) {
        c.sustain = e.b >= 64;
        if (!c.sustain) { c.held.forEach(n => finish(n, time)); c.held = []; }
      }
      if (e.a === 120 || e.a === 123) {
        for (const queue of c.active.values()) for (const n of queue) {
          if (e.a === 123 && c.sustain) c.held.push(n); else finish(n, time);
        }
        c.active.clear();
        if (e.a === 120) { c.held.forEach(n => finish(n, time)); c.held = []; }
      }
      if (e.a === 121) { c.expression = 1; c.bend = 0; c.modulation = 0; c.sustain = false; c.held.forEach(n => finish(n, time)); c.held = []; }
      if ([1, 6, 7, 10, 11, 121].includes(e.a)) automate(c, time);
    }
    if (e.type === 9 && e.b) {
      if (!c.active.has(e.a)) c.active.set(e.a, []);
      c.active.get(e.a).push({ start: time, pitch: e.a, velocity: e.b / 127, program: c.program, channel: e.ch, track: e.ti, family: family(c.program, e.ch) });
    }
    if (e.type === 8 || (e.type === 9 && !e.b)) {
      const n = c.active.get(e.a)?.shift();
      if (n) { if (c.sustain && e.ch !== 9) c.held.push(n); else finish(n, time); }
    }
  }
  const end = time + delta(lastTick - tick);
  for (const c of channels) {
    for (const queue of c.active.values()) queue.forEach(n => finish(n, Math.max(end, n.start + 0.25)));
    c.held.forEach(n => finish(n, end));
  }
  notes.sort((a, b) => a.start - b.start);
  if (!notes.length) throw new Error('This MIDI file contains no playable notes.');
  const duration = Math.max(end, notes.reduce((m, n) => Math.max(m, n.start + n.duration), 0));
  if (duration > 1200) throw new Error('Please use a MIDI file shorter than 20 minutes.');
  if (sysex) warnings.add('Device-specific SysEx effects are replaced by Lifestream’s synthesis and space.');
  const parts = [];
  for (let ch = 0; ch < 16; ch++) {
    const ns = notes.filter(n => n.channel === ch); if (!ns.length) continue;
    parts.push({ channel: ch, name: tracks[ns[0].track].name, family: ns[0].family, programs: [...new Set(ns.map(n => n.program))], count: ns.length });
  }
  return { filename, format, duration, notes, parts, automation: channels.map(c => c.automation), tempos, bpm: tempos[0]?.bpm || 120, warnings: [...warnings] };
}
