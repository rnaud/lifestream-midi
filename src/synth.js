const TAU = Math.PI * 2;
const TABLE_SIZE = 16384;
const SINE = Float32Array.from({ length: TABLE_SIZE + 1 }, (_, i) => Math.sin(i / TABLE_SIZE * TAU));
function sin(phase) { const p = (phase - Math.floor(phase)) * TABLE_SIZE, i = p | 0; return SINE[i] + (SINE[i + 1] - SINE[i]) * (p - i); }
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
export const palettes = {
  lifestream: { name: 'Lifestream', brightness: 0.68, motion: 0.35, release: 1, description: 'Glass, warm strings & luminous air' },
  velvet: { name: 'Velvet dusk', brightness: 0.32, motion: 0.2, release: 1.3, description: 'Soft edges & deeper resonance' },
  prism: { name: 'Prism', brightness: 0.95, motion: 0.6, release: 0.8, description: 'Brilliant attacks & electric color' }
};

function voiceFor(program, channel, pitch) {
  if (channel === 9) return { kind: 'drum', attack: 0.001, release: 0.06, decay: 0.2, level: 0.65 };
  const group = program >> 3;
  return [
    { kind: 'keys', attack: 0.004, decay: 1.8, release: 0.5, level: 0.65 },
    { kind: 'bell', attack: 0.002, decay: 1.4, release: 0.8, level: 0.6 },
    { kind: 'organ', attack: 0.012, decay: 20, release: 0.14, level: 0.4 },
    { kind: 'pluck', attack: 0.002, decay: 0.75, release: 0.2, level: 0.65 },
    { kind: 'bass', attack: 0.006, decay: 1.2, release: 0.14, level: 0.8 },
    { kind: program === 46 ? 'pluck' : 'strings', attack: program === 45 ? 0.008 : 0.08, decay: 12, release: 0.55, level: 0.42 },
    { kind: program >= 52 && program <= 54 ? 'choir' : 'strings', attack: 0.13, decay: 15, release: 0.7, level: 0.42 },
    { kind: 'brass', attack: 0.028, decay: 8, release: 0.2, level: 0.45 },
    { kind: 'reed', attack: 0.02, decay: 9, release: 0.16, level: 0.42 },
    { kind: 'air', attack: 0.03, decay: 12, release: 0.27, level: 0.55 },
    { kind: 'lead', attack: 0.008, decay: 8, release: 0.2, level: 0.4 },
    { kind: 'pad', attack: 0.22, decay: 20, release: 1.05, level: 0.38 },
    { kind: 'bell', attack: 0.02, decay: 2.5, release: 1, level: 0.5 },
    { kind: 'pluck', attack: 0.003, decay: 0.6, release: 0.3, level: 0.6 },
    { kind: 'mallet', attack: 0.002, decay: 0.5, release: 0.25, level: 0.65 },
    { kind: 'air', attack: 0.08, decay: 2, release: 0.4, level: 0.35 }
  ][group];
}

// Deterministic, sample-free rendering; the model experiment can replace voice controls here.
export function renderAudio(song, options = {}, onProgress = () => {}) {
  const sampleRate = options.sampleRate || 32000;
  const maxDuration = options.maxDuration ?? song.duration;
  const duration = Math.min(song.duration, maxDuration) + 3;
  if (duration * sampleRate > 24000000) throw new Error('This render is too long for the selected quality. Try a shorter MIDI file.');
  const length = Math.ceil(duration * sampleRate);
  const left = new Float32Array(length), right = new Float32Array(length);
  const palette = palettes[options.palette] || palettes.lifestream;
  const brightness = clamp(options.brightness ?? palette.brightness, 0, 1);
  const space = clamp(options.space ?? 0.35, 0, 1);
  const mix = options.mix || {};
  const hasSolo = Object.values(mix).some(v => v.solo);
  let randomState = 0x12345678;
  const noise = () => { randomState ^= randomState << 13; randomState ^= randomState >>> 17; randomState ^= randomState << 5; return (randomState >>> 0) / 2147483648 - 1; };
  let renderedNotes = 0;
  for (let ni = 0; ni < song.notes.length; ni++) {
    const note = song.notes[ni];
    if (note.start >= maxDuration) break;
    const setting = mix[note.channel] || {};
    if (setting.mute || (hasSolo && !setting.solo)) continue;
    const voice = voiceFor(note.program, note.channel, note.pitch);
    let hold = Math.min(note.duration, maxDuration - note.start), tail = voice.release * palette.release;
    if (voice.kind === 'drum') { hold = drumDuration(note.pitch); tail = 0.02; }
    const start = Math.floor(note.start * sampleRate), count = Math.min(length - start, Math.ceil((hold + tail) * sampleRate));
    const hz = 440 * Math.pow(2, (note.pitch - 69) / 12);
    const velocity = Math.pow(note.velocity, 1.35);
    const gain = velocity * voice.level * (setting.gain ?? 1) * 0.17;
    const auto = song.automation[note.channel];
    let ai = 0;
    while (ai + 1 < auto.length && auto[ai + 1].time <= note.start) ai++;
    let state = auto[ai], phase = 0, phase2 = (note.pitch * 0.618) % 1;
    let control = 0, panL = 0, panR = 0, increment = hz / sampleRate, lowNoise = 0;
    let smoothedVolume = state.volume * state.expression;
    const decayFactor = Math.exp(-1 / (sampleRate * voice.decay)); let decay = 1;
    const releaseFactor = Math.exp(-7 / Math.max(1, tail * sampleRate)); let release = 1;
    const modDecayFactor = Math.exp(-1 / (sampleRate * (0.06 + voice.decay * 0.18))); let modDecay = 1;
    const highLimit = sampleRate * 0.43;
    const maxHarmonic = Math.max(1, Math.min(8, Math.floor(highLimit / hz)));
    for (let j = 0; j < count; j++) {
      const t = j / sampleRate;
      if ((j & 63) === 0) {
        const at = note.start + t;
        while (ai + 1 < auto.length && auto[ai + 1].time <= at) state = auto[++ai];
        const vibrato = (voice.kind === 'strings' || voice.kind === 'air' || voice.kind === 'reed' || voice.kind === 'choir' ? 0.07 : 0.01) + state.modulation * 0.3;
        increment = hz * Math.pow(2, (state.bend + sin(t * 5.1) * vibrato * Math.min(1, t * 3)) / 12) / sampleRate;
        panL = Math.cos(state.pan * Math.PI / 2); panR = Math.sin(state.pan * Math.PI / 2);
        control = state.volume * state.expression;
      }
      smoothedVolume += (control - smoothedVolume) * 0.002;
      const attack = Math.min(1, t / voice.attack);
      if (t > hold) release *= releaseFactor;
      decay *= decayFactor; modDecay *= modDecayFactor;
      let env = attack * release, sample = 0;
      const b = brightness * (0.35 + note.velocity * 0.65);
      if (voice.kind === 'drum') {
        sample = drumSample(note.pitch, t, sampleRate, noise, phase);
      } else if (voice.kind === 'keys' || voice.kind === 'bell' || voice.kind === 'mallet') {
        const bell = voice.kind === 'bell', ratio = bell ? 2.756 : voice.kind === 'mallet' ? 3.99 : 2;
        const index = Math.min(b * modDecay * (bell ? 0.65 : 0.32), Math.max(0, (highLimit / hz - 1) / (ratio * 12)));
        sample = sin(phase + index * sin(phase * ratio)) * decay;
        if (maxHarmonic > 2) sample += 0.15 * b * sin(phase * 3) * modDecay;
      } else if (voice.kind === 'bass') {
        sample = sin(phase) * (0.55 + 0.45 * decay);
        if (maxHarmonic > 1) sample += sin(phase * 2) * 0.28 * b * (0.2 + modDecay);
        if (maxHarmonic > 2) sample += sin(phase * 3) * 0.1 * b * modDecay;
      } else if (voice.kind === 'pluck') {
        for (let h = 1; h <= Math.min(6, maxHarmonic); h++) sample += sin(phase * h) * Math.pow(b * 0.7 + 0.2, h - 1) / h * Math.pow(decay, h * 0.7);
      } else if (voice.kind === 'strings' || voice.kind === 'pad' || voice.kind === 'choir') {
        const choir = voice.kind === 'choir';
        for (let h = 1; h <= Math.min(6, maxHarmonic); h++) {
          const weight = Math.pow(0.3 + b * 0.5, h - 1) / h;
          sample += (sin(phase * h) + sin(phase2 * h)) * weight * 0.48;
          if (choir && h === 3) sample += sin(phase * h) * 0.15;
        }
        sample *= 0.85 + 0.15 * sin(t * 0.7 + note.pitch * 0.1);
      } else if (voice.kind === 'air') {
        lowNoise += (noise() - lowNoise) * 0.09;
        sample = sin(phase) * 0.9 + lowNoise * 0.12 * b;
        if (maxHarmonic > 1) sample += sin(phase * 2) * 0.12 * b;
      } else {
        const odd = voice.kind === 'reed' || voice.kind === 'lead';
        for (let h = 1; h <= Math.min(7, maxHarmonic); h++) {
          if (odd && h % 2 === 0) continue;
          sample += sin(phase * h) * Math.pow(0.3 + b * 0.55, h - 1) / (voice.kind === 'organ' ? Math.sqrt(h) : h);
        }
        sample *= 0.8 + 0.2 * decay;
      }
      phase += increment; phase2 += increment * (1 + 0.002 * palette.motion);
      if (phase > 1000) phase -= 1000;
      if (phase2 > 1000) phase2 -= 1000;
      const value = sample * env * gain * smoothedVolume;
      left[start + j] += value * panL; right[start + j] += value * panR;
    }
    renderedNotes++;
    if (ni % 40 === 0) onProgress({ progress: ni / song.notes.length * 0.85, stage: 'Shaping instruments' });
  }
  onProgress({ progress: 0.87, stage: 'Creating space' });
  // Four damped feedback delay lines. No impulse recordings or external sound assets.
  const delays = [0.0371, 0.0437, 0.0531, 0.0617].map(s => new Float32Array(Math.floor(s * sampleRate)));
  const positions = [0, 0, 0, 0], damp = [0, 0, 0, 0];
  let peak = 0, energy = 0, dcL = 0, dcR = 0;
  for (let i = 0; i < length; i++) {
    const input = (left[i] + right[i]) * 0.5;
    let wetL = 0, wetR = 0;
    for (let d = 0; d < 4; d++) {
      const echo = delays[d][positions[d]];
      damp[d] += (echo - damp[d]) * (0.18 + brightness * 0.2);
      delays[d][positions[d]] = input + damp[d] * (0.65 + space * 0.16);
      positions[d] = (positions[d] + 1) % delays[d].length;
      if (d & 1) wetR += echo; else wetL += echo;
    }
    let l = left[i] + wetL * space * 0.27, r = right[i] + wetR * space * 0.27;
    dcL += (l - dcL) * 0.0008; dcR += (r - dcR) * 0.0008;
    l -= dcL; r -= dcR;
    left[i] = l; right[i] = r;
    peak = Math.max(peak, Math.abs(l), Math.abs(r)); energy += l * l + r * r;
  }
  onProgress({ progress: 0.96, stage: 'Balancing the master' });
  const rms = Math.sqrt(energy / (length * 2));
  const masterGain = peak ? Math.min(3, 0.88 / peak) : 1;
  for (let i = 0; i < length; i++) {
    const fade = Math.min(1, (length - 1 - i) / (sampleRate * 0.08));
    left[i] *= masterGain * fade; right[i] *= masterGain * fade;
  }
  onProgress({ progress: 1, stage: 'Ready to play' });
  return { left, right, sampleRate, duration, stats: { peak: peak * masterGain, rms: rms * masterGain, renderedNotes } };
}

function drumDuration(p) {
  if ([49, 51, 52, 55, 57, 59].includes(p)) return 1.8;
  if (p === 46) return 0.42;
  if ([42, 44].includes(p)) return 0.09;
  if ([35, 36].includes(p)) return 0.36;
  return 0.28;
}
function drumSample(p, t, sr, noise, phase) {
  if (p === 35 || p === 36) return sin(48 * t + 1.5 * (1 - Math.exp(-t * 35))) * Math.exp(-t * 13) + noise() * Math.exp(-t * 180) * 0.12;
  if ([38, 40, 39, 37].includes(p)) return noise() * Math.exp(-t * (p === 37 ? 65 : 24)) * 0.65 + sin(t * 175) * Math.exp(-t * 32) * 0.4;
  if ([42, 44, 46, 49, 51, 52, 55, 57, 59].includes(p)) {
    const decay = [42, 44].includes(p) ? 65 : p === 46 ? 12 : 4;
    return (noise() * 0.65 + sin(t * 6137) * sin(t * 4021) * 0.25) * Math.exp(-t * decay) * 0.7;
  }
  const hz = 440 * Math.pow(2, (p - 64) / 12);
  return (sin(t * hz + 0.35 * (1 - Math.exp(-t * 30))) * 0.8 + noise() * 0.13) * Math.exp(-t * 19);
}

export function encodeWav({ left, right, sampleRate }) {
  const out = new ArrayBuffer(44 + left.length * 4), view = new DataView(out);
  const text = (at, str) => { for (let i = 0; i < str.length; i++) view.setUint8(at + i, str.charCodeAt(i)); };
  text(0, 'RIFF'); view.setUint32(4, out.byteLength - 8, true); text(8, 'WAVE'); text(12, 'fmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 2, true);
  view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 4, true);
  view.setUint16(32, 4, true); view.setUint16(34, 16, true); text(36, 'data'); view.setUint32(40, left.length * 4, true);
  for (let i = 0; i < left.length; i++) {
    view.setInt16(44 + i * 4, clamp(left[i], -1, 1) * 32767, true);
    view.setInt16(46 + i * 4, clamp(right[i], -1, 1) * 32767, true);
  }
  return out;
}
