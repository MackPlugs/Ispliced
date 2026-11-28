# Ispliced 2.3.1

## Performance

- Sample rows no longer re-render when volume, playback state or the current
  track changes; only the affected row and the player bar update.
- Waveform progress now updates inside the waveform itself, so a playing row no
  longer re-renders its tags, buttons and metadata at 60 fps.
- Decoded waveforms are cached and reused when rows re-render or scroll back into
  view.
- The library table is paginated at 200 rows per page, and its rows are memoized.
- Sample rows, pack cards, tag pills and filter controls are memoized with stable
  callbacks, so selection, download progress and search loading updates skip
  unchanged UI.
- Library scans and similarity scoring now use all available CPU cores.
- The MP3 decoder, Library view and Loop Match view are loaded on demand. Initial
  JavaScript is about 12% smaller.
- Pack artwork loads lazily with explicit dimensions; the first visible covers
  load eagerly for a faster first paint.

## Notes

- The portable exe needs the Microsoft Edge WebView2 runtime. The installer sets
  it up automatically.
- No audio or download behaviour changed in this release.
