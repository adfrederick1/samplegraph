use crate::error::AppResult;
use crate::models::{
    AppStatus, ClickNodeResult, GraphFilters, GraphPreset, GraphSnapshot, IngestProgressResponse,
    IngestResult, SelectionState,
};
use crate::splice::{self, SpliceDbInfo};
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

fn click_node_result(app: &AppState, action: &str) -> ClickNodeResult {
    ClickNodeResult {
        action: action.into(),
        playing_id: crate::audio::playing_id(),
        paused: crate::audio::is_paused(),
        play_error: app.play_error.clone(),
        selection: app.selection.clone(),
    }
}

fn play_sample_id(app: &mut AppState, id: i64) -> AppResult<()> {
    crate::audio::stop();
    let sample = app
        .db
        .get_sample_by_id(id)?
        .ok_or_else(|| crate::error::AppError("sample not found".into()))?;
    match app.play_sample(id, PathBuf::from(&sample.local_path).as_path()) {
        Ok(()) => app.play_error = None,
        Err(e) => app.play_error = Some(e.0),
    }
    Ok(())
}

/// Select a sample and play it. If that sample is already loaded (playing or
/// paused), keep the current audio and only adopt the selection.
pub(crate) fn click_node_on_state(app: &mut AppState, id: i64) -> AppResult<ClickNodeResult> {
    app.selection.selected_id = Some(id);
    app.selection.selected_ids = vec![id];
    app.similar_neighbors.clear();

    if crate::audio::playing_id() == Some(id) {
        return Ok(click_node_result(app, "play"));
    }

    play_sample_id(app, id)?;
    Ok(click_node_result(app, "play"))
}

/// Play a sample without changing graph selection (similar-sample audition).
pub(crate) fn audition_sample_on_state(app: &mut AppState, id: i64) -> AppResult<ClickNodeResult> {
    if crate::audio::playing_id() == Some(id) {
        crate::audio::stop();
        app.play_error = None;
        return Ok(click_node_result(app, "stop"));
    }

    play_sample_id(app, id)?;
    Ok(click_node_result(app, "play"))
}

#[tauri::command]
pub fn click_node(state: State<SharedState>, id: i64) -> Result<ClickNodeResult, String> {
    with_state(&state, |app| click_node_on_state(app, id))
}

/// Play a sample without changing graph selection (similar-sample audition).
#[tauri::command]
pub fn audition_sample(state: State<SharedState>, id: i64) -> Result<ClickNodeResult, String> {
    with_state(&state, |app| audition_sample_on_state(app, id))
}

#[tauri::command]
pub fn click_background(state: State<SharedState>) -> Result<(), String> {
    with_state(&state, |app| {
        crate::audio::stop();
        app.selection = SelectionState::default();
        app.similar_neighbors.clear();
        app.play_error = None;
        Ok(())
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

fn playback_control_result() -> crate::models::PlaybackControlResult {
    crate::models::PlaybackControlResult {
        playing_id: crate::audio::playing_id(),
        paused: crate::audio::is_paused(),
    }
}

/// Pause current audio without changing graph selection.
#[tauri::command]
pub fn pause_playback() -> Result<crate::models::PlaybackControlResult, String> {
    crate::audio::pause();
    Ok(playback_control_result())
}

/// Resume paused audio without changing graph selection.
#[tauri::command]
pub fn resume_playback() -> Result<crate::models::PlaybackControlResult, String> {
    crate::audio::resume();
    Ok(playback_control_result())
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
                let preview = drag::Image::Raw(include_bytes!("../icons/32x32.png").to_vec());
                let result =
                    drag::start_drag(&win, item, preview, |_, _| {}, drag::Options::default())
                        .map_err(|e| e.to_string());
                let _ = tx.send(result);
            })
            .map_err(|e| e.to_string())?;
        rx.recv().map_err(|e| e.to_string())?
    }
}

#[tauri::command]
pub fn get_waveform(state: State<SharedState>, sample_id: i64) -> Result<Vec<f32>, String> {
    with_state(&state, |app| {
        if let Some(cached) = app.waveform_cache.get(&sample_id) {
            return Ok(cached.clone());
        }
        let sample = app
            .db
            .get_sample_by_id(sample_id)?
            .ok_or_else(|| crate::error::AppError("sample not found".into()))?;
        let peaks = crate::audio::compute_waveform_peaks(
            std::path::Path::new(&sample.local_path),
            crate::audio::WAVEFORM_BINS,
        )?;
        app.waveform_cache.insert(sample_id, peaks.clone());
        Ok(peaks)
    })
}

#[tauri::command]
pub fn get_similar(
    state: State<SharedState>,
    sample_id: i64,
) -> Result<Vec<crate::models::SimilarNeighbor>, String> {
    with_state(&state, |app| {
        app.ensure_graph_cache()?;
        let cache = app.graph_cache.as_ref().unwrap();
        let similar = app.db.find_similar(sample_id, 5)?;
        Ok(similar
            .into_iter()
            .filter_map(|(sid, score)| {
                cache
                    .nodes
                    .iter()
                    .find(|n| n.id == sid)
                    .map(|n| crate::snapshot::similar_neighbor_from_node(n, score))
            })
            .collect())
    })
}

#[tauri::command]
pub fn get_playback_pos() -> Result<crate::audio::PlaybackPosition, String> {
    Ok(crate::audio::playback_position())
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
pub async fn expand_audio_paths(paths: Vec<String>) -> Result<Vec<String>, String> {
    tauri::async_runtime::spawn_blocking(move || crate::ingest::collect_audio_files(&paths))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn ingest_samples(
    state: State<'_, SharedState>,
    paths: Vec<String>,
) -> Result<IngestResult, String> {
    let progress = {
        let guard = state
            .lock()
            .map_err(|_| "state lock poisoned".to_string())?;
        guard.ingest_progress.clone()
    };
    let output =
        tauri::async_runtime::spawn_blocking(move || crate::ingest::run_ingest(paths, progress))
            .await
            .map_err(|e| e.to_string())?
            .map_err(|e| e.0)?;
    with_state(&state, |app| {
        app.invalidate_graph();
        let snapshot = app.rebuild_snapshot()?;
        Ok(IngestResult {
            added_count: output.added_count,
            errors: output.errors,
            snapshot,
        })
    })
}

#[tauri::command]
pub fn ingest_progress(state: State<SharedState>) -> Result<IngestProgressResponse, String> {
    let guard = state
        .lock()
        .map_err(|_| "state lock poisoned".to_string())?;
    let p = guard
        .ingest_progress
        .lock()
        .map_err(|_| "ingest progress lock".to_string())?;
    let stage = match p.stage {
        crate::state::IngestStage::Idle => "idle",
        crate::state::IngestStage::Reading => "reading",
        crate::state::IngestStage::Embedding => "embedding",
        crate::state::IngestStage::Classifying => "classifying",
        crate::state::IngestStage::Integrating => "integrating",
        crate::state::IngestStage::Done => "done",
        crate::state::IngestStage::Error => "error",
    };
    Ok(IngestProgressResponse {
        stage: stage.into(),
        files_total: p.files_total,
        files_done: p.files_done,
        stage_detail: p.stage_detail.clone(),
    })
}

#[tauri::command]
pub fn get_app_status(state: State<SharedState>) -> Result<AppStatus, String> {
    with_state(&state, |app| {
        Ok(AppStatus {
            sample_count: app.db.count_samples()?,
            is_first_run: splice::is_first_run(&app.db)?,
        })
    })
}

#[tauri::command]
pub fn discover_splice_db() -> Result<Option<SpliceDbInfo>, String> {
    splice::discover_splice_sounds_db().map_err(|e| e.0)
}

#[tauri::command]
pub async fn import_splice_catalog(
    state: State<'_, SharedState>,
    path: String,
) -> Result<IngestResult, String> {
    let progress = {
        let guard = state
            .lock()
            .map_err(|_| "state lock poisoned".to_string())?;
        guard.ingest_progress.clone()
    };
    let splice_path = PathBuf::from(path);
    let output = tauri::async_runtime::spawn_blocking(move || {
        splice::import_splice_catalog(&splice_path, Some(progress))
    })
    .await
    .map_err(|e| e.to_string())?
    .map_err(|e| e.0)?;
    with_state(&state, |app| {
        app.invalidate_graph();
        let snapshot = app.rebuild_snapshot()?;
        Ok(IngestResult {
            added_count: output.added_count,
            errors: output.errors,
            snapshot,
        })
    })
}

#[tauri::command]
pub fn mark_onboarding_complete(state: State<SharedState>) -> Result<(), String> {
    with_state(&state, |app| {
        app.db
            .set_app_metadata(splice::ONBOARDING_COMPLETE_KEY, "1")?;
        Ok(())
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
