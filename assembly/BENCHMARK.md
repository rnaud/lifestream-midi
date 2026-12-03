# WebAssembly rendering benchmark

Measured on the development machine with Node v24.22.2, darwin/arm64, 32 kHz stereo. Three full-song trials per backend, alternating execution order after a short warmup. Medians include WebAssembly instantiation, arena allocation, synthesis, effects, mastering, and transferable output copies. MIDI parsing and network fetch latency are excluded. This measures this device/runtime, not a speed guarantee for phones or other browsers.

| Piece | JavaScript | WebAssembly | Speedup |
| --- | ---: | ---: | ---: |
| Prelude | 2.619 s | 1.412 s | 1.86× |
| Tifa's Theme | 1.956 s | 0.951 s | 2.06× |
| Opening ~ Bombing Mission | 2.965 s | 1.590 s | 1.86× |
| Title Theme 1 | 0.702 s | 0.395 s | 1.78× |
| Gerudo Valley 1 | 2.240 s | 1.383 s | 1.62× |
| Lost Woods 2 | 12.408 s | 4.618 s | 2.69× |

The module is 5042 bytes; local module compilation took 0.142 ms (network excluded). All six full-song comparisons had zero sample difference in both stereo channels. Automated tests additionally cover every instrument, controller changes, all palettes, standard/high sample rates, deterministic memory reuse, transferability, and fallback after failures. Other runtimes may differ slightly in floating-point math; tests permit RMS error below 1e-6 and peak error below 2e-5.

Run `npm run benchmark:wasm` to reproduce. Raw trials are preserved in [benchmark.json](benchmark.json).

The kernel source is [voice.ts](voice.ts), compiled by [AssemblyScript](https://www.assemblyscript.org/compiler.html). JavaScript remains the reference and compatibility fallback. Percussion and effects remain JavaScript; there is no SIMD or multithreading in this version.
