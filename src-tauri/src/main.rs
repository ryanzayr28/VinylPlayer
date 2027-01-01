#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
//! Spotify (via Windows media sessions) -> lyrics (GlassLyrics core) -> the room.
//! The track-change and lookup rules are ported from GlassLyrics' playback.rs and lyrics.rs.

mod audio;

use base64::Engine as _;
use glasslyrics_core::cache::{Cache, CacheEntry};
use glasslyrics_core::engine::{Candidate, FindOutcome, LyricsEngine};
use glasslyrics_core::model::{Lyrics, TrackQuery};
use glasslyrics_core::provider::LyricsProvider;
use glasslyrics_core::providers::{lastwave::Lastwave, lrclib::Lrclib};
use glasslyrics_sysmedia::{MediaSnapshot, SysMedia};
use serde::Serialize;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Instant;
use tauri::{AppHandle, Emitter, Manager, State};

const HOMEPAGE: &str = "https://github.com/ryanzayr28/VinylPlayer";

#[derive(Serialize, Clone, Default)]
struct LyricsUpdate {
    /// "idle" | "searching" | "found" | "choose" | "none" | "error"
    status: String,
    lyrics: Option<Lyrics>,
    candidates: Vec<Candidate>,
    message: Option<String>,
}

impl LyricsUpdate {
    fn status(s: &str) -> Self {
        Self { status: s.into(), ..Default::default() }
    }
    fn found(l: Lyrics) -> Self {
        Self { status: "found".into(), lyrics: Some(l), ..Default::default() }
    }
}

#[derive(Serialize, Clone)]
struct PlayerState {
    loaded: bool,
    playing: bool,
    position_ms: u64,
    duration_ms: Option<u64>,
}

#[derive(Serialize)]
struct Snapshot {
    artwork: Option<String>,
    lyrics: LyricsUpdate,
}

struct App {
    engine: LyricsEngine,
    cache: Cache,
    sys: SysMedia,
    query: Mutex<Option<TrackQuery>>,
    artwork: Mutex<Option<String>>,
    lyrics: Mutex<LyricsUpdate>,
    /// Versions found for the current song by the "wrong lyrics" button: (song, versions).
    versions: Mutex<Option<(String, Vec<Lyrics>)>>,
    /// Bumped on every track change so a late answer for an old song is dropped.
    generation: AtomicU64,
}

fn data_url(mime: &str, bytes: &[u8]) -> Option<String> {
    let mime = if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        "image/jpeg"
    } else if bytes.starts_with(&[0x89, b'P', b'N', b'G']) {
        "image/png"
    } else if matches!(mime, "image/jpeg" | "image/png" | "image/webp" | "image/bmp") {
        mime
    } else {
        return None;
    };
    Some(format!("data:{mime};base64,{}", base64::engine::general_purpose::STANDARD.encode(bytes)))
}

fn set_lyrics(app: &AppHandle, update: LyricsUpdate) {
    *app.state::<App>().lyrics.lock().unwrap() = update.clone();
    let _ = app.emit("lyrics-update", update);
}

fn set_artwork(app: &AppHandle, art: Option<String>) {
    *app.state::<App>().artwork.lock().unwrap() = art.clone();
    let _ = app.emit("artwork", art);
}

fn state_of(snap: Option<&MediaSnapshot>) -> PlayerState {
    match snap {
        Some(s) => PlayerState { loaded: true, playing: s.playing, position_ms: s.position_at(Instant::now()), duration_ms: s.duration_ms },
        None => PlayerState { loaded: false, playing: false, position_ms: 0, duration_ms: None },
    }
}

fn start_lookup(app: &AppHandle, q: TrackQuery) {
    let st = app.state::<App>();
    *st.query.lock().unwrap() = Some(q.clone());
    let generation = st.generation.fetch_add(1, Ordering::SeqCst) + 1;
    let app = app.clone();
    tauri::async_runtime::spawn(async move { lookup(app, q, generation).await });
}

async fn lookup(app: AppHandle, q: TrackQuery, generation: u64) {
    let st = app.state::<App>();
    match st.cache.get(&q) {
        Some(CacheEntry::Hit(l)) => return set_lyrics(&app, LyricsUpdate::found(*l)),
        Some(CacheEntry::Miss) => {
            return set_lyrics(&app, LyricsUpdate { message: Some("No lyrics found.".into()), ..LyricsUpdate::status("none") })
        }
        None => {}
    }
    set_lyrics(&app, LyricsUpdate::status("searching"));
    let result = st.engine.find(&q).await;
    if st.generation.load(Ordering::SeqCst) != generation {
        return;
    }
    let update = match result.outcome {
        FindOutcome::Auto(c) => {
            st.cache.put_hit(&q, &c.lyrics);
            LyricsUpdate::found(c.lyrics)
        }
        FindOutcome::NeedsChoice(candidates) => {
            LyricsUpdate { candidates, message: Some("Which version is this?".into()), ..LyricsUpdate::status("choose") }
        }
        FindOutcome::NotFound if result.errors.is_empty() => {
            st.cache.put_miss(&q);
            LyricsUpdate { message: Some("No lyrics found.".into()), ..LyricsUpdate::status("none") }
        }
        FindOutcome::NotFound => {
            LyricsUpdate { message: Some("Lyrics providers could not be reached.".into()), ..LyricsUpdate::status("error") }
        }
    };
    set_lyrics(&app, update);
}

/// Called by the media thread when the song, play state, position or cover changes.
fn media_changed(app: &AppHandle, snap: Option<MediaSnapshot>, track_changed: bool) {
    let Some(st) = app.try_state::<App>() else { return };
    let art = snap.as_ref().and_then(|s| s.artwork.as_ref()).and_then(|a| data_url(&a.mime, &a.bytes));
    let duration = snap.as_ref().and_then(|s| s.duration_ms).map(|d| d as f64 / 1000.0);
    if track_changed {
        set_artwork(app, art);
        match &snap {
            Some(s) => start_lookup(
                app,
                TrackQuery {
                    title: s.title.clone(),
                    artist: s.artist.clone(),
                    album: Some(s.album.clone()).filter(|a| !a.is_empty()),
                    duration_secs: duration,
                    isrc: None,
                },
            ),
            None => {
                *st.query.lock().unwrap() = None;
                st.generation.fetch_add(1, Ordering::SeqCst);
                set_lyrics(app, LyricsUpdate::status("idle"));
            }
        }
    } else {
        if art.is_some() && st.artwork.lock().unwrap().is_none() {
            set_artwork(app, art);
        }
        // Windows can publish the length after the title; search again if that changes what we would find.
        let again = st.query.lock().unwrap().clone().and_then(|mut q| {
            let d = duration?;
            let stale = q.duration_secs.map(|old| (old - d).abs() > 1.5).unwrap_or(true);
            let u = st.lyrics.lock().unwrap();
            let fits = u.lyrics.as_ref().and_then(|l| l.meta.duration_secs).map(|l| (l - d).abs() <= 5.0).unwrap_or(u.status == "found");
            q.duration_secs = Some(d);
            (stale && !fits).then_some(q)
        });
        if let Some(q) = again {
            start_lookup(app, q);
        }
    }
    let _ = app.emit("player-state", state_of(snap.as_ref()));
}

#[tauri::command]
fn player_state(st: State<'_, App>) -> PlayerState {
    state_of(st.sys.latest().as_ref())
}

#[tauri::command]
fn snapshot(st: State<'_, App>) -> Snapshot {
    Snapshot { artwork: st.artwork.lock().unwrap().clone(), lyrics: st.lyrics.lock().unwrap().clone() }
}

/// The lyric font, weight, style and glow chosen in GlassLyrics, if it is installed on this PC (read only).
#[tauri::command]
fn glasslyrics_look(app: AppHandle) -> Option<serde_json::Value> {
    let path = app.path().data_dir().ok()?.join("dev.ryanzayr28.glasslyrics").join("settings.json");
    let all: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(path).ok()?).ok()?;
    let a = all.get("appearance")?;
    let weight = a.pointer("/modes/lyrics/font_weight").or_else(|| a.get("font_weight"));
    Some(serde_json::json!({
        "font_family": a.get("font_family"), "font_weight": weight, "lyric_style": a.get("lyric_style"),
        "highlight": a.get("highlight"), "accent": a.get("accent"),
        "word_by_word": all.pointer("/lyrics/word_by_word"), "estimate_words": all.pointer("/lyrics/estimate_words"),
    }))
}

#[tauri::command]
fn choose_lyrics(app: AppHandle, index: usize) {
    let st = app.state::<App>();
    let chosen = st.lyrics.lock().unwrap().candidates.get(index).map(|c| c.lyrics.clone());
    let query = st.query.lock().unwrap().clone();
    if let (Some(l), Some(q)) = (chosen, query) {
        st.cache.put_hit(&q, &l);
        set_lyrics(&app, LyricsUpdate::found(l));
    }
}

fn same_version(a: &Lyrics, b: &Lyrics) -> bool {
    if a.source_url.is_some() && a.source_url == b.source_url {
        return true;
    }
    a.provider == b.provider && a.lines.len() == b.lines.len() && a.lines.first().map(|l| &l.text) == b.lines.first().map(|l| &l.text)
}

/// "Wrong lyrics": show the next version the providers returned for this song (wraps around) and remember it.
/// Ported from GlassLyrics' lyrics.rs. Returns a short message.
#[tauri::command]
async fn lyrics_next_version(app: AppHandle) -> Result<String, String> {
    let st = app.state::<App>();
    let generation = st.generation.load(Ordering::SeqCst);
    let q = st.query.lock().unwrap().clone().ok_or("Play something in Spotify first.")?;
    let key = format!("{}|{}|{:?}", q.title, q.artist, q.duration_secs);
    let cached = st.versions.lock().unwrap().as_ref().filter(|(k, _)| *k == key).map(|(_, v)| v.clone());
    let versions = match cached {
        Some(v) => v,
        None => {
            let (candidates, errors) = st.engine.search_all(&q).await;
            let mut v: Vec<Lyrics> = Vec::new();
            for c in candidates {
                if !v.iter().any(|x| same_version(x, &c.lyrics)) {
                    v.push(c.lyrics);
                }
            }
            if v.is_empty() {
                return Err(if errors.is_empty() { "No other version found.".into() } else { "Lyrics providers could not be reached.".into() });
            }
            *st.versions.lock().unwrap() = Some((key, v.clone()));
            v
        }
    };
    if st.generation.load(Ordering::SeqCst) != generation {
        return Err("The song changed.".into());
    }
    let current = st.lyrics.lock().unwrap().lyrics.clone();
    let shown = current.as_ref().and_then(|c| versions.iter().position(|v| same_version(v, c)));
    if versions.len() == 1 && shown == Some(0) {
        return Err("No other version found.".into());
    }
    let next = shown.map_or(0, |i| (i + 1) % versions.len());
    let chosen = versions[next].clone();
    st.cache.put_hit(&q, &chosen);
    set_lyrics(&app, LyricsUpdate::found(chosen));
    Ok(format!("Version {} of {}", next + 1, versions.len()))
}

fn main() {
    tauri::Builder::default()
        .manage(audio::Audio::default())
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }))
        // Remembers window size and position between starts.
        .plugin(tauri_plugin_window_state::Builder::new().build())
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            let cache = Cache::open(&dir.join("cache.sqlite")).map_err(|e| format!("cache: {e}"))?;
            cache.purge_expired();
            let version = env!("CARGO_PKG_VERSION");
            let lrclib: Arc<dyn LyricsProvider> = Arc::new(Lrclib::new(version, HOMEPAGE).map_err(|e| e.to_string())?);
            let lastwave: Arc<dyn LyricsProvider> = Arc::new(Lastwave::new(version, HOMEPAGE).map_err(|e| e.to_string())?);
            let handle = app.handle().clone();
            let sys = SysMedia::spawn(move |snap, changed| media_changed(&handle, snap, changed));
            app.manage(App {
                engine: LyricsEngine::new(vec![lrclib, lastwave]),
                cache,
                sys: sys.clone(),
                query: Mutex::new(None),
                artwork: Mutex::new(None),
                lyrics: Mutex::new(LyricsUpdate::status("idle")),
                versions: Mutex::new(None),
                generation: AtomicU64::new(0),
            });
            sys.set_enabled(true); // only after the state exists, so the first song is not missed
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![player_state, snapshot, choose_lyrics, lyrics_next_version, glasslyrics_look, audio::audio_listen])
        .run(tauri::generate_context!())
        .expect("error while running VinylPlayer");
}
