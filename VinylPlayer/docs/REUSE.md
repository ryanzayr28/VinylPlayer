# Phase 1: what VinylPlayer reuses from GlassLyrics (0.9.8, commit 51c8b04)

| Need | GlassLyrics source | How |
|---|---|---|
| Providers (LRCLIB, Lastwave), fallback, status | core: provider, providers, engine | Rust git dependency |
| Match confidence (auto accept >= 0.85) | core: matching | Rust git dependency |
| LRC / enhanced LRC / TTML parsing, sync | core: lrc, ttml, sync | Rust git dependency |
| Lyrics cache, settings pattern | core: cache, settings | cache as is; settings as a pattern |
| Spotify title, artist, album, position, length, cover | sysmedia (Windows media session) | Rust git dependency, `winrt` feature |
| Track change and re-lookup glue | src-tauri/src/playback.rs, lyrics.rs | port in Phase 5 (app code, not a library) |
| Word highlighting, lyric styles, clock | ui/js/lyricsview.js, common.js, glass.css | copied unchanged (CSS: lyric rules only) |

## Things to handle in Phase 5
- LRCLIB gives line timing. Real word timing needs Lastwave or TTML; GlassLyrics can also *estimate* word timing.
- `sysmedia` follows whatever Windows calls the current session, so a browser video can take over. Add a Spotify-only filter.
- The cover is whatever size Spotify gives Windows, which may look soft on a large sleeve.
- The engine can answer "choose a version"; VinylPlayer needs a small picker for that.
