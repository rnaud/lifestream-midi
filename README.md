# Lifestream

A local MIDI listening room with a fully procedural sound engine. The first prototype is tailored to the user's Final Fantasy VII MIDI collection, and also imports other Standard MIDI Files.

## GitHub Pages

The [hosted player](https://rnaud.github.io/lifestream-midi/) includes **384 playable Final Fantasy VII MIDI files** across GM, AWE, XG, and YGM variants, **171 Ocarina of Time MIDI arrangements and remixes** from [Zelda Dungeon](https://www.zeldadungeon.net/wiki/Ocarina_of_Time_Midis), plus **First light**, a short original demo. It opens on the GM version of Prelude. Use the Collection selector to switch soundtracks, then pick a track and press Play. Zelda opens on Title Theme 1; its variant selector filters Arrangements or Remixes. FFVII retains its GM/AWE/XG/YGM editions. You can also use **Import your MIDI**; imported files remain in browser memory and are not uploaded to GitHub or another service.

Every push to `main` recompiles and verifies the checked-in WebAssembly module, runs tests, builds an allowlisted static bundle, and deploys it using `.github/workflows/pages.yml`. The repository's Pages source must be **GitHub Actions**. `npm run build` writes `dist/`, containing the app, indexed playable soundtrack files, and the original demo. The ZIP archive and rendered recordings remain excluded from both Git and deployment.

## Run

Requires Node.js 20 or later. The shipped player has no runtime npm dependencies or external sound assets. The precompiled WebAssembly module is included, so ordinary development and static builds need only Node.js. Recompiling it requires the pinned development compiler (`npm ci`).

```sh
npm run dev
```

Open the address printed in the terminal. To use another port:

```sh
PORT=5179 npm run dev
```

The extracted soundtrack is included in `public/library/`. To regenerate it from the supplied archive:

```sh
python3 scripts/import-library.py data/ff7-ost.zip
```

The ZIP archive is ignored by Git; the extracted MIDI files and index are tracked. You can also use **Import your MIDI**, or drag `.mid`/`.midi` files onto the window. Imported files are held in browser memory for the current page session. No upload or analytics service is used.

## Listening

- Pick a piece and press Play. Rendering happens in a worker and automatically starts playback when complete. The same button cancels a render.
- Prelude and Aerith’s Theme (GM), plus Gerudo Valley 1, Lost Woods 1, and Fairy Fountain 1, open with authored instrument choices, balance, and atmosphere. **Restore track sound** returns to that arrangement after edits. Other versions and imported files use the ordinary palette defaults. Changing palettes releases authored instrument choices but keeps instruments you explicitly selected.
- Choose Crystal, Industrial, or Nocturne. Each changes instruments, articulation, percussion, balance, and effects. Adjust brilliance, space, expression, and shared resonance, then press Play to render changes.
- Use the waveform to seek, the loop button to repeat, or Space to play/pause when not focused in a control.
- Mute, solo, or adjust individual MIDI channels. Override their inferred musical roles or select any of the 19 instruments. Smart balance follows melody, bass, arpeggios, harmony, and texture. Changes require a new render.
- Switch between the interactive landscape and piano roll. Click a voice or note to isolate its channel, use Hear the ensemble to clear solos, and click an estimated musical section to seek. The piano roll shows note pitch, duration, and phrase spans.
- Export the rendered stereo mix as a 16-bit WAV at 32 kHz or 44.1 kHz.

## Engine

`src/midi.js` parses format 0/1 SMF files, running status, tempo maps, SMPTE timing, programs, sustain, channel volume/expression/pan, modulation, pitch bends, and RPN bend range. Notes on channel 10 use percussion. Unsupported or damaged files produce visible errors.

`src/instruments.js` defines 19 voices: Glass harp, Silver wire, Cedar strings, Felt & copper, Amber tines, Crystal bells, Rosewood marimba, Bowed bronze, Silk ensemble, Breathing choir, Reed & air, Amber brass, Hollow reed, Velvet organ, Roundwood bass, Iron bass, Pulse filament, Frost halo, and Ember cloud. Three procedural drum treatments provide glass, machine, and brushed percussion, including open/closed hi-hat choking.

`src/synth.js` combines modal resonators, fractional-delay plucked strings, FM, band-limited harmonic synthesis, formants, filtered noise, and evolving envelopes. Notes feed shared nonlinear wood and metal resonators, followed by a damped eight-line feedback room and palette-specific echo. Glass harp, plucked strings, and felt keys have register-sensitive decay and velocity-sensitive tone. Reed & air has a softer breath component, and Roundwood bass has a restrained attack. Plucked strings remove DC from their excitation and compensate the loop filter’s delay for tuning. Connected sustained lines use short expressive glides, without gliding across MIDI program changes. No samples, SoundFonts, or impulse-response files are loaded.

`src/arrangement.js` estimates changing roles and phrases from register, density, duration, and overlap. Each channel/program keeps a stable instrument identity across changing inferred roles; explicit MIDI program changes remain effective. Smooth adaptive balance makes room for melody and centers bass. Manual role and instrument choices take precedence. Source MIDI notes and rhythm remain intact.

**The expression controller is a trained 872-parameter neural network**, with 18 inputs, 32 hidden units, and eight outputs controlling brightness, excitation, attack, release, vibrato, swell, decay, and legato. It was trained on 4,096 synthetic examples from a designed articulation teacher, with 768 held-out examples. It has not learned from recordings or human preferences; validation measures reproduction of the teacher, not perceived musical quality. See the [model card](models/README.md) and [validation report](models/expression-report.json).

`assembly/voice.ts` compiles to the approximately 2.4 KB `src/voice.wasm` module. It accelerates the sample loops for all 19 pitched instruments. JavaScript prepares MIDI automation and learned articulation controls every 64 samples; each note crosses into WebAssembly once. Percussion, arrangement analysis, shared resonance, and room effects remain JavaScript. Synthesis uses double precision state and float32 audio buffers to preserve the reference sound.

`src/render-worker.js` keeps the interface responsive during full offline rendering. It loads WebAssembly automatically, falls back to JavaScript if loading, compilation, memory allocation, or execution fails, and reports the selected engine and render time. Its memory arena is reused within a render, bounded at 512 MiB, and released with the worker. Stereo output is copied once into transferable buffers; memory use still scales with song length. No shared memory, additional hosting headers, or model server is needed. Deployment revisions cover the entire JS/worker/WASM dependency graph to prevent stale browser assets mixing releases. Playback uses a stereo Web Audio buffer, preserving note tails and effect state when seeking. A peak-based master gain keeps output below 0.88 full scale. Sound edits require a new render; there is no streaming render cache or listening-lab feature.

## Scope and limitations

- General MIDI programs map to synthesized families; this does not reproduce the original FFVII sound banks.
- XG/AWE/YGM bank variations and manufacturer SysEx effects are approximated. Polyphonic aftertouch, channel pressure, fine tuning, and some controllers are not yet implemented. Format 2 files require conversion.
- Rendering stores the full stereo waveform in memory. An 18-million-frame ceiling bounds memory use (about 9.4 minutes at 32 kHz or 6.8 minutes at 44.1 kHz, including tails). MIDI input is limited to 20 MB and 20 minutes.
- The supplied archive has 385 files, including 94 GM tracks. 384 contain playable MIDI; `YGM - Bonus - Ygm079.mid` contains no playable notes and is omitted from the hosted library.
- Musical roles, phrases, and section labels are heuristic estimates and may need manual correction.
- The controls and animations are browser-tested; audio quality still needs a subjective listening comparison. Numerical checks establish valid audio, not listener preference.

## Verification

```sh
npm test
npm run inspect
npm run benchmark
```

The 31 tests cover MIDI parsing and the full archive, role changes, connected phrases, piano-roll geometry, trained model validation, all 19 distinct voices, shared-body coupling, percussion choking, determinism, mute/solo, peak limits, WAV encoding, complete static deployment dependencies, WebAssembly parity across instruments/palettes/sample rates, buffer reuse/transfer, JavaScript fallback after failures, stable instrument identity, authored defaults and overrides, full renders of the five featured arrangements, and plucked-string tuning at both playback rates.

Full-song benchmark results are recorded in [assembly/BENCHMARK.md](assembly/BENCHMARK.md). These are Node measurements, not device guarantees. Generated WAVs and measurements go into ignored `artifacts/`.

To reproduce training without external packages:

```sh
npm run train:expression
npm test
```

Training regenerates the shipped weights and validation report with a fixed seed. The useful next research step is to gather listening feedback and improve the teacher or training targets; a low prediction error alone cannot establish better sound.

The supplied archive credits Nobuo Uematsu, various MIDI sequencers, and Mirsoft. The soundtrack is included in the repository and hosted player at the project owner's request. See [collection attribution](public/library/README.md).

## WebAssembly development

```sh
npm ci
npm run build:wasm
npm test
npm run benchmark:wasm
```

AssemblyScript is pinned in the lockfile and used only during development/CI. The `.wasm` binary is committed; CI recompiles it and checks for drift. The benchmark alternates JavaScript and WASM render order over three full-song trials for six FFVII/Zelda tracks at 32 kHz, compares every output sample, and records medians and raw timings in `artifacts/wasm-benchmark.json`. Timings include arena allocation and output copies; network latency is excluded. See [benchmark measurements](assembly/BENCHMARK.md).
