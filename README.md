# Lifestream

A local MIDI listening room with a fully procedural sound engine. The first prototype is tailored to the user's Final Fantasy VII MIDI collection, and also imports other Standard MIDI Files.

## GitHub Pages

The [hosted player](https://rnaud.github.io/lifestream-midi/) includes **384 playable Final Fantasy VII MIDI files** across GM, AWE, XG, and YGM variants, plus **First light**, a short original demo. It opens on the GM version of Prelude. Pick a track and press Play, or use the variant selector to browse another edition. You can also use **Import your MIDI**; imported files remain in browser memory and are not uploaded to GitHub or another service.

Every push to `main` runs tests, builds an allowlisted static bundle, and deploys it using `.github/workflows/pages.yml`. The repository's Pages source must be **GitHub Actions**. `npm run build` writes `dist/`, containing the app, indexed playable soundtrack files, and the original demo. The ZIP archive and rendered recordings remain excluded from both Git and deployment.

## Run

Requires Node.js 20 or later. No npm packages or external sound assets are required.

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
- Choose Lifestream, Velvet dusk, or Prism; adjust brilliance and space. Press Play again to render changes.
- Use the waveform to seek, the loop button to repeat, or Space to play/pause when not focused in a control.
- Mute, solo, or adjust individual MIDI channels. Changes require a new render.
- Export the rendered stereo mix as a 16-bit WAV at 32 kHz or 44.1 kHz.

## Engine

`src/midi.js` parses format 0/1 SMF files, running status, tempo maps, SMPTE timing, programs, sustain, channel volume/expression/pan, modulation, pitch bends, and RPN bend range. Notes on channel 10 use percussion. Unsupported or damaged files produce visible errors.

`src/synth.js` creates audio using additive oscillators, FM, filtered noise, envelopes, and damped feedback delays. Voice families include keys, bells, organ, plucks/harp, bass, strings, choir, brass, reeds, air, lead, pads, mallets, and percussion. Three palettes modify brightness, motion, and release. Deterministic synthesis supports reproducible comparisons. Band-limited harmonic counts reduce aliasing, though this is not an oversampled production synthesizer.

`src/render-worker.js` keeps the interface responsive while rendering. Playback uses a stereo Web Audio buffer; seeking therefore preserves note tails and effect state. A peak-based master gain keeps the output below 0.88 full scale.

**This version contains no trained neural network.** It is the procedural baseline needed to evaluate whether a learned controller improves the sound. The architecture deliberately separates MIDI parsing, voice controls, rendering, and playback.

## Scope and limitations

- General MIDI programs map to synthesized families; this does not reproduce the original FFVII sound banks.
- XG/AWE/YGM bank variations and manufacturer SysEx effects are approximated. Polyphonic aftertouch, channel pressure, fine tuning, and some controllers are not yet implemented. Format 2 files require conversion.
- Rendering stores the full stereo waveform in memory. A 24-million-frame ceiling bounds memory use (about 12.5 minutes at 32 kHz or 9 minutes at 44.1 kHz, including tails). MIDI input is limited to 20 MB and 20 minutes.
- The supplied archive has 385 files, including 94 GM tracks. 384 contain playable MIDI; `YGM - Bonus - Ygm079.mid` contains no playable notes and is omitted from the hosted library.
- The controls and animations are browser-tested; audio quality still needs a subjective listening comparison. Numerical checks establish valid audio, not listener preference.

## Verification

```sh
npm test
npm run inspect
npm run benchmark
```

Tests cover tempo changes, running status, overlapping notes, sustain, programs, RPN bends, SMPTE, malformed input, percussion, the full archive, deterministic synthesis, peak limits, mute/solo, and WAV encoding. The benchmark writes three full rendered WAVs and measurements into `artifacts/`.

On this machine, the initial full-song 32 kHz benchmark rendered Prelude in 5.0 seconds, Tifa's Theme in 1.2 seconds, and Opening / Bombing Mission in 3.3 seconds. Those are Node measurements, not guarantees for other devices. Desktop browser checks verified rendering, playback, pause, seeking, search, palette selection, and the export action. The WAV encoder is unit-tested; the in-app browser's final download delivery could not be confirmed. The layout was also inspected at a 390-pixel phone width.

## Next model experiment

Start with one plucked/bell-like instrument. Build a richer procedural teacher with better transient and resonance controls, then train a small controller to reproduce time-varying harmonic amplitudes, excitation, and decay. Keep pitch and event timing explicit. Evaluate on held-out pitches, velocities, repeated notes, and chords, then conduct blind comparisons against this baseline on short passages from Prelude, Tifa's Theme, and a dense battle arrangement. A model should ship only if it earns its size through sound quality, expressiveness, or compression; training on MIDI alone cannot teach timbre.

The supplied archive credits Nobuo Uematsu, various MIDI sequencers, and Mirsoft. The soundtrack is included in the repository and hosted player at the project owner's request. See [collection attribution](public/library/README.md).
