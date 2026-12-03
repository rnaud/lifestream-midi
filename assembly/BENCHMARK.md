# WebAssembly rendering benchmark

Measured on the development machine with Node v24.22.2, darwin/arm64, 32 kHz stereo. Three full-song trials per backend, alternating execution order after a short warmup. Medians include WebAssembly instantiation, arena allocation, synthesis, effects, mastering, and transferable output copies. MIDI parsing and network fetch latency are excluded. These engine comparisons use the default Crystal palette, without the five authored track presets. The development machine was shared with browser verification; timings fluctuate with other work. This measures this device/runtime, not a speed guarantee for phones or other browsers.

| Piece | JavaScript | WebAssembly | Speedup |
| --- | ---: | ---: | ---: |
| Prelude | 2.524 s | 1.420 s | 1.78× |
| Tifa's Theme | 4.163 s | 1.058 s | 3.93× |
| Opening ~ Bombing Mission | 5.542 s | 1.651 s | 3.36× |
| Title Theme 1 | 1.426 s | 0.413 s | 3.46× |
| Gerudo Valley 1 | 4.770 s | 1.367 s | 3.49× |
| Lost Woods 2 | 11.830 s | 4.713 s | 2.51× |

The module is 2411 bytes; local module compilation took 0.154 ms (network excluded). All six full-song comparisons had zero sample difference in both stereo channels. Automated tests additionally cover every instrument, controller changes, all palettes, standard/high sample rates, deterministic memory reuse, transferability, and fallback after failures. Other runtimes may differ slightly in floating-point math; tests permit RMS error below 1e-6 and peak error below 2e-5.

Run `npm run benchmark:wasm` to reproduce. Raw trials are preserved in [benchmark.json](benchmark.json).

The kernel source is [voice.ts](voice.ts), compiled by [AssemblyScript](https://www.assemblyscript.org/compiler.html). JavaScript remains the reference and compatibility fallback. Percussion and effects remain JavaScript; there is no SIMD or multithreading in this version.
