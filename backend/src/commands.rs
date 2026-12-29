use crate::error::AppResult;
use crate::models::{ClickNodeResult, GraphFilters, GraphPreset, GraphSnapshot, SelectionState};
use crate::state::AppState;
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::mpsc;
use std::sync::Mutex;
use tauri::State;
use tauri::WebviewWindow;

type SharedState = Mutex<AppState>;

fn with_state<F, T>(state: &State<SharedState>, f: F) -> Result<T, String>
where
    F: FnOnce(&mut AppState) -> AppResult<T>,
{
    let mut guard = state
        .lock()
        .map_err(|_| "state lock poisoned".to_string())?;
    f(&mut guard).map_err(|e| e.0)
}

#[tauri::command]
pub fn get_graph_snapshot(state: State<SharedState>) -> Result<GraphSnapshot, String> {
    with_state(&state, |app| app.rebuild_snapshot())
}

#[tauri::command]
pub fn set_filters(
    state: State<SharedState>,
    filters: GraphFilters,
) -> Result<GraphSnapshot, String> {
    with_state(&state, |app| {
        app.apply_view_patch(None, Some(filters), None, None);
        app.rebuild_snapshot()
    })
}

#[tauri::command]
pub fn set_color_by(state: State<SharedState>, color_by: String) -> Result<GraphSnapshot, String> {
    with_state(&state, |app| {
        app.apply_view_patch(Some(color_by), None, None, None);
        app.rebuild_snapshot()
    })
}

#[tauri::command]
pub fn set_active_edges(
    state: State<SharedState>,
    active_edges: HashMap<String, bool>,
) -> Result<GraphSnapshot, String> {
    with_state(&state, |app| {
        app.apply_view_patch(None, None, None, Some(active_edges));
        app.rebuild_snapshot()
    })
}

#[tauri::command]
pub fn set_layout_mode(
    state: State<SharedState>,
    layout_mode: String,
) -> Result<GraphSnapshot, String> {
    with_state(&state, |app| {
        app.apply_view_patch(None, None, Some(layout_mode), None);
        app.rebuild_snapshot()
    })
}

#[tauri::command]
pub fn click_node(state: State<SharedState>, id: i64) -> Result<ClickNodeResult, String> {
    with_state(&state, |app| {
        let was_playing = crate::audio::playing_id() == Some(id);
        if was_playing {
            crate::audio::stop();
            app.selection.selected_id = None;
            app.selection.selected_ids.clear();
            app.similar_neighbors.clear();
            app.play_error = None;
            let snapshot = app.rebuild_snapshot()?;
            return Ok(ClickNodeResult {
                snapshot,
                action: "stop".into(),
            });
        }

        crate::audio::stop();
        app.selection.selected_id = Some(id);
        app.selection.selected_ids = vec![id];
        app.similar_neighbors.clear();
        let sample = app
            .db
            .get_sample_by_id(id)?
            .ok_or_else(|| crate::error::AppError("sample not found".into()))?;
        match crate::audio::play_file(id, PathBuf::from(&sample.local_path).as_path()) {
            Ok(()) => app.play_error = None,
            Err(e) => app.play_error = Some(e.0),
        }
        let similar = app.db.find_similar(id, 5)?;
        app.similar_neighbors = similar
            .into_iter()
            .map(|(sid, score)| crate::models::SimilarNeighbor { id: sid, score })
            .collect();

        let snapshot = app.rebuild_snapshot()?;
        Ok(ClickNodeResult {
            snapshot,
            action: "play".into(),
        })
    })
}

#[tauri::command]
pub fn click_background(state: State<SharedState>) -> Result<GraphSnapshot, String> {
    with_state(&state, |app| {
        if crate::audio::playing_id().is_none() && app.selection.selected_id.is_none() {
            return app.rebuild_snapshot();
        }
        crate::audio::stop();
        app.selection = SelectionState::default();
        app.similar_neighbors.clear();
        app.play_error = None;
        app.rebuild_snapshot()
    })
}

/// Hover is handled entirely in the frontend now.  This command is kept for
/// backward compatibility but does nothing expensive.
#[tauri::command]
pub fn hover_node(state: State<SharedState>, id: Option<i64>) -> Result<(), String> {
    with_state(&state, |app| {
        app.selection.hovered_id = id;
        Ok(())
    })
}

#[tauri::command]
pub fn shift_click_node(state: State<SharedState>, id: i64) -> Result<GraphSnapshot, String> {
    with_state(&state, |app| {
        let mut ids: Vec<i64> = app.selection.selected_ids.clone();
        if let Some(pos) = ids.iter().position(|x| *x == id) {
            ids.remove(pos);
        } else {
            ids.push(id);
        }
        app.selection.selected_ids = ids.clone();
        app.selection.selected_id = if ids.len() == 1 {
            Some(ids[0])
        } else {
            Some(id)
        };
        app.rebuild_snapshot()
    })
}

#[tauri::command]
pub fn stop_playback(state: State<SharedState>) -> Result<GraphSnapshot, String> {
    with_state(&state, |app| {
        crate::audio::stop();
        app.rebuild_snapshot()
    })
}

#[tauri::command]
pub fn get_presets(state: State<SharedState>) -> Result<Vec<GraphPreset>, String> {
    with_state(&state, |app| {
        let rows = app.db.list_presets()?;
        Ok(rows
            .into_iter()
            .map(|(id, name, config, is_default)| {
                let config_json: serde_json::Value =
                    serde_json::from_str(&config).unwrap_or(serde_json::json!({}));
                GraphPreset {
                    id,
                    name,
                    config: config_json,
                    is_default,
                }
            })
            .collect())
    })
}

#[tauri::command]
pub fn save_preset(
    state: State<SharedState>,
    name: String,
    config: serde_json::Value,
    is_default: bool,
) -> Result<Vec<GraphPreset>, String> {
    with_state(&state, |app| {
        let config_str =
            serde_json::to_string(&config).map_err(|e| crate::error::AppError(e.to_string()))?;
        app.db.save_preset(&name, &config_str, is_default)?;
        let rows = app.db.list_presets()?;
        Ok(rows
            .into_iter()
            .map(|(id, name, config, is_default)| GraphPreset {
                id,
                name,
                config: serde_json::from_str(&config).unwrap_or(serde_json::json!({})),
                is_default,
            })
            .collect())
    })
}

#[tauri::command]
pub fn apply_preset(
    state: State<SharedState>,
    config: serde_json::Value,
) -> Result<GraphSnapshot, String> {
    with_state(&state, |app| {
        if let Some(cb) = config.get("colorBy").and_then(|x| x.as_str()) {
            app.view.color_by = cb.to_string();
        }
        if let Some(edges) = config.get("activeEdges").and_then(|x| x.as_object()) {
            for (k, val) in edges {
                app.view
                    .active_edges
                    .insert(k.clone(), val.as_bool().unwrap_or(false));
            }
        }
        if let Some(f) = config.get("filters") {
            if let Ok(filters) = serde_json::from_value::<GraphFilters>(f.clone()) {
                app.view.filters = filters;
            }
        }
        app.similar_neighbors.clear();
        app.invalidate_graph();
        app.rebuild_snapshot()
    })
}

#[tauri::command]
pub fn delete_preset(state: State<SharedState>, id: i64) -> Result<Vec<GraphPreset>, String> {
    with_state(&state, |app| {
        app.db.delete_preset(id)?;
        let rows = app.db.list_presets()?;
        Ok(rows
            .into_iter()
            .map(|(id, name, config, is_default)| GraphPreset {
                id,
                name,
                config: serde_json::from_str(&config).unwrap_or(serde_json::json!({})),
                is_default,
            })
            .collect())
    })
}

#[tauri::command]
pub fn update_sample_tags(
    state: State<SharedState>,
    sample_id: i64,
    tags: Vec<String>,
) -> Result<GraphSnapshot, String> {
    with_state(&state, |app| {
        app.db.update_sample_tags(sample_id, &tags)?;
        app.invalidate_graph();
        app.rebuild_snapshot()
    })
}

#[tauri::command]
pub fn update_sample_fields(
    state: State<SharedState>,
    sample_id: i64,
    audio_key: Option<String>,
    bpm: Option<i64>,
) -> Result<GraphSnapshot, String> {
    with_state(&state, |app| {
        app.db
            .update_sample_fields(sample_id, audio_key.as_deref(), bpm)?;
        app.invalidate_graph();
        app.rebuild_snapshot()
    })
}

#[tauri::command]
pub fn tag_autocomplete(
    state: State<SharedState>,
    q: String,
    limit: i64,
) -> Result<Vec<String>, String> {
    with_state(&state, |app| app.db.autocomplete_tags(&q, limit))
}

#[tauri::command]
pub fn get_drag_paths(state: State<SharedState>, anchor_id: i64) -> Result<Vec<String>, String> {
    with_state(&state, |app| {
        let ids: Vec<i64> = if app.selection.selected_ids.len() > 1
            && app.selection.selected_ids.contains(&anchor_id)
        {
            app.selection.selected_ids.clone()
        } else {
            vec![anchor_id]
        };
        let mut paths = vec![];
        for id in ids {
            if let Some(s) = app.db.get_sample_by_id(id)? {
                paths.push(s.local_path);
            }
        }
        Ok(paths)
    })
}

#[tauri::command]
pub fn record_drag_to_session(
    state: State<SharedState>,
    sample_ids: Vec<i64>,
) -> Result<(), String> {
    with_state(&state, |app| {
        if app.session_id.is_none() {
            let id = app.db.create_session("Session")?;
            app.session_id = Some(id);
        }
        if let Some(sid) = app.session_id {
            app.db.add_session_samples(sid, &sample_ids)?;
        }
        Ok(())
    })
}

#[tauri::command]
pub fn start_file_drag(window: WebviewWindow, paths: Vec<String>) -> Result<(), String> {
    if paths.is_empty() {
        return Err("no file paths for drag".into());
    }
    #[cfg(target_os = "linux")]
    {
        let _ = window;
        let _ = paths;
        return Err("file drag is not supported on Linux yet".into());
    }
    #[cfg(not(target_os = "linux"))]
    {
        let files: Vec<PathBuf> = paths
            .into_iter()
            .map(|p| std::fs::canonicalize(&p).map_err(|e| format!("{p}: {e}")))
            .collect::<Result<_, _>>()?;
        let (tx, rx) = mpsc::channel();
        let win = window.clone();
        window
            .run_on_main_thread(move || {
                let item = drag::DragItem::Files(files);
                let preview =
                    drag::Image::Raw(include_bytes!("../icons/32x32.png").to_vec());
                let result = drag::start_drag(
                    &win,
                    item,
                    preview,
                    |_, _| {},
                    drag::Options::default(),
                )
                .map_err(|e| e.to_string());
                let _ = tx.send(result);
            })
            .map_err(|e| e.to_string())?;
        rx.recv().map_err(|e| e.to_string())?
    }
}

#[tauri::command]
pub fn read_audio_file(path: String) -> Result<Vec<u8>, String> {
    std::fs::read(&path).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn undo_edit(state: State<SharedState>, sample_id: i64) -> Result<GraphSnapshot, String> {
    with_state(&state, |app| {
        app.db.undo_last_edit(sample_id)?;
        app.invalidate_graph();
        app.rebuild_snapshot()
    })
}

#[tauri::command]
pub fn save_screenshot(bytes: Vec<u8>, filename: Option<String>) -> Result<String, String> {
    let dir = crate::config::data_dir().join("screenshots");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let path = if let Some(name) = filename {
        dir.join(name)
    } else {
        let ts = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map_err(|e| e.to_string())?
            .as_secs();
        dir.join(format!("graph-{ts}.png"))
    };
    std::fs::write(&path, bytes).map_err(|e| e.to_string())?;
    Ok(path.to_string_lossy().into_owned())
}
