//! Beat events for the disco room. Listens only while the page asks for it.

use std::sync::Mutex;
use tauri::{AppHandle, State};

#[cfg(windows)]
#[derive(Default)]
pub struct Audio(Mutex<Option<beat::Listener>>);
#[cfg(not(windows))]
#[derive(Default)]
pub struct Audio(Mutex<()>);

/// Returns whether real sound is being listened to (false: the page keeps its own time).
#[cfg(windows)]
#[tauri::command]
pub async fn audio_listen(app: AppHandle, audio: State<'_, Audio>, on: bool) -> Result<bool, String> {
    use tauri::Emitter;
    let mut slot = audio.0.lock().map_err(|_| "audio unavailable")?;
    if !on {
        *slot = None;
    } else if slot.is_none() {
        let (mut quiet, mut loudest) = (0u8, 0.0f32);
        *slot = Some(beat::Listener::start(move |frame| {
            quiet += 1;
            loudest = loudest.max(frame.level);
            // A beat goes out at once; otherwise the level about twenty times a second.
            if frame.beat > 0.0 || quiet >= 5 {
                let _ = app.emit("audio-beat", serde_json::json!({ "level": loudest, "beat": frame.beat }));
                (quiet, loudest) = (0, 0.0);
            }
        })?);
    }
    Ok(slot.is_some())
}

#[cfg(not(windows))]
#[tauri::command]
pub async fn audio_listen(_app: AppHandle, _audio: State<'_, Audio>, _on: bool) -> Result<bool, String> {
    Ok(false)
}
