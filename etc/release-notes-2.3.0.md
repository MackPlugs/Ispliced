# Ispliced 2.3.0

## Audio export overhaul

- **Deterministic decoding:** saved previews are decoded with a bundled MP3
  decoder instead of the platform webview, so exports are identical on Windows,
  macOS and Linux.
- **Safer MP3 delay trimming:** the fixed encoder delay is only removed when the
  first window is genuinely padding. Previews that already carry gapless metadata
  are left alone, so attacks and pre-echo are not cut.
- **Duration and level checks:** exports warn when the preview is shorter than
  its catalogue duration, when decoding reports errors, or when samples exceed
  full scale.
- **DAW-ready WAVs:** loops now carry a WAV loop marker, and every export includes
  name, pack, key and BPM metadata in a standard INFO chunk.
- **16-bit option:** 24-bit PCM remains the default, with a new setting for
  smaller 16-bit WAV files.
- **Faster, lighter writes:** large exports travel to the backend as raw bytes
  instead of JSON number arrays, cutting save time and memory use.
- **Atomic saves:** row, pack and batch downloads write to a temporary file and
  replace the destination only when complete. Drag placeholders still stream
  directly into the file your DAW opened.
- **Preview reuse:** saving a sample reuses the preview already decoded for
  playback instead of downloading it again.

## Fixes

- Sample writes cannot escape the configured sample folder.
- Failed exports no longer leave truncated `.wav` files behind.
- The browser `Buffer` polyfill and the runtime `node-wav` dependency were
  removed.

## Notes

- The portable exe needs the Microsoft Edge WebView2 runtime. The installer sets
  it up automatically.
- Exports still use the Splice preview audio, not the original source masters.
