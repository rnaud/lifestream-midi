// A short original composition, generated here so no third-party music is deployed.
export function createDemo() {
  const vlq = value => { const result = [value & 127]; while ((value >>= 7)) result.unshift((value & 127) | 128); return result; };
  const events = [];
  const add = (tick, ...data) => events.push({ tick, data });
  const note = (channel, pitch, tick, duration, velocity) => {
    add(tick, 0x90 | channel, pitch, velocity);
    add(tick + duration, 0x80 | channel, pitch, 0);
  };
  const label = Buffer.from('First light - an original Lifestream demo');
  add(0, 255, 3, label.length, ...label);
  add(0, 255, 81, 3, 0x08, 0xb8, 0x24); // 105 BPM
  for (const [channel, program, volume, pan] of [[0, 10, 100, 70], [1, 46, 90, 40], [2, 89, 68, 86], [3, 33, 100, 64]]) {
    add(0, 0xc0 | channel, program); add(0, 0xb0 | channel, 7, volume); add(0, 0xb0 | channel, 10, pan);
  }
  const chords = [[50,57,62,66], [47,54,59,62], [43,50,57,62], [45,52,59,64]];
  const melody = [[78,74,73,69,71,74], [78,81,78,74,73,71], [74,78,81,83,81,78], [76,73,71,69,73,76]];
  for (let bar = 0; bar < 16; bar++) {
    const start = bar * 1920, chord = chords[bar % 4];
    note(3, chord[0] - 12, start, 1650, 88);
    for (const pitch of chord.slice(1)) note(2, pitch, start, 1880, 54);
    for (let i = 0; i < 8; i++) note(1, chord[[0,1,2,3,2,1,3,2][i]] + 12, start + i * 240, 360, 66 + ((bar + i) % 3) * 7);
    if (bar >= 4) melody[bar % 4].forEach((pitch, i) => note(0, pitch + (bar >= 12 ? -12 : 0), start + [0,360,720,960,1320,1560][i], i === 5 ? 330 : 290, 77 + i % 3 * 5));
  }
  events.sort((a, b) => a.tick - b.tick);
  let previous = 0;
  const body = [];
  for (const event of events) { body.push(...vlq(event.tick - previous), ...event.data); previous = event.tick; }
  body.push(0, 255, 47, 0);
  const header = Buffer.from([77,84,104,100,0,0,0,6,0,0,0,1,1,224]);
  const chunk = Buffer.alloc(8); chunk.write('MTrk'); chunk.writeUInt32BE(body.length, 4);
  return Buffer.concat([header, chunk, Buffer.from(body)]);
}
