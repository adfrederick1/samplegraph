use crate::error::AppResult;
use crate::models::{ClickNodeResult, GraphFilters, GraphSnapshot, SelectionState};
use crate::state::AppState;
use serde_json::Value;
use std::collections::HashMap;
use std::path::PathBuf;

fn map_app<T>(r: AppResult<T>) -> Result<T, String> {
    r.map_err(|e| e.0)
}

pub fn invoke(app: &mut AppState, cmd: &str, args: Value) -> Result<Value, String> {
    let result = match cmd {
        "get_graph_snapshot" => {
            serde_json::to_value(map_app(rebuild(app))?).map_err(|e| e.to_string())?
        }
        "set_filters" => {
            let filters: GraphFilters =
                serde_json::from_value(args.get("filters").cloned().ok_or("filters required")?)
                    .map_err(|e| e.to_string())?;
            app.apply_view_patch(None, Some(filters), None, None);
            serde_json::to_value(map_app(rebuild(app))?).map_err(|e| e.to_string())?
        }
        "set_color_by" => {
            let color_by = args
                .get("colorBy")
                .and_then(|v| v.as_str())
                .ok_or("colorBy required")?;
            app.apply_view_patch(Some(color_by.to_string()), None, None, None);
            serde_json::to_value(map_app(rebuild(app))?).map_err(|e| e.to_string())?
        }
        "set_active_edges" => {
            let edges: HashMap<String, bool> = serde_json::from_value(
                args.get("activeEdges")
                    .cloned()
                    .ok_or("activeEdges required")?,
            )
            .map_err(|e| e.to_string())?;
            app.apply_view_patch(None, None, None, Some(edges));
            serde_json::to_value(map_app(rebuild(app))?).map_err(|e| e.to_string())?
        }
        "set_layout_mode" => {
            let layout_mode = args
                .get("layoutMode")
                .and_then(|v| v.as_str())
                .ok_or("layoutMode required")?;
            app.apply_view_patch(None, None, Some(layout_mode.to_string()), None);
            serde_json::to_value(map_app(rebuild(app))?).map_err(|e| e.to_string())?
        }
        "click_node" => {
            let id = args
                .get("id")
                .and_then(|v| v.as_i64())
                .ok_or("id required")?;
            let click = map_app(click_node(app, id))?;
            serde_json::to_value(click).map_err(|e| e.to_string())?
        }
        "click_background" => {
            map_app(click_background(app))?;
            Value::Null
        }
        "shift_click_node" => {
            let id = args
                .get("id")
                .and_then(|v| v.as_i64())
                .ok_or("id required")?;
            serde_json::to_value(map_app(shift_click_node(app, id))?).map_err(|e| e.to_string())?
        }
        "get_presets" => {
            let rows = app.db.list_presets().map_err(|e| e.0)?;
            let presets: Vec<crate::models::GraphPreset> = rows
                .into_iter()
                .map(|(id, name, config, is_default)| {
                    let config_json: Value =
                        serde_json::from_str(&config).unwrap_or(serde_json::json!({}));
                    crate::models::GraphPreset {
                        id,
                        name,
                        config: config_json,
                        is_default,
                    }
                })
                .collect();
            serde_json::to_value(presets).map_err(|e| e.to_string())?
        }
        "apply_preset" => {
            let config = args.get("config").cloned().ok_or("config required")?;
            map_app(apply_preset(app, config))?;
            serde_json::to_value(map_app(rebuild(app))?).map_err(|e| e.to_string())?
        }
        "save_screenshot" => {
            let bytes: Vec<u8> =
                serde_json::from_value(args.get("bytes").cloned().ok_or("bytes required")?)
                    .map_err(|e| e.to_string())?;
            let filename = args
                .get("filename")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
            let path = save_screenshot_bytes(bytes, filename)?;
            serde_json::to_value(path).map_err(|e| e.to_string())?
        }
        "hover_node" => Value::Null,
        "get_waveform" => {
            let sample_id = args
                .get("sampleId")
                .and_then(|v| v.as_i64())
                .ok_or("sampleId required")?;
            let peaks = map_app(get_waveform_cached(app, sample_id))?;
            serde_json::to_value(peaks).map_err(|e| e.to_string())?
        }
        "get_similar" => {
            let sample_id = args
                .get("sampleId")
                .and_then(|v| v.as_i64())
                .ok_or("sampleId required")?;
            map_app(app.ensure_graph_cache())?;
            let cache = app.graph_cache.as_ref().unwrap();
            let similar = map_app(app.db.find_similar(sample_id, 5))?;
            let neighbors: Vec<crate::models::SimilarNeighbor> = similar
                .into_iter()
                .filter_map(|(sid, score)| {
                    cache
                        .nodes
                        .iter()
                        .find(|n| n.id == sid)
                        .map(|n| crate::snapshot::similar_neighbor_from_node(n, score))
                })
                .collect();
            serde_json::to_value(neighbors).map_err(|e| e.to_string())?
        }
        "get_playback_pos" => {
            serde_json::to_value(crate::audio::playback_position()).map_err(|e| e.to_string())?
        }
        "get_app_status" => serde_json::to_value(crate::models::AppStatus {
            sample_count: map_app(app.db.count_samples())?,
            is_first_run: map_app(crate::splice::is_first_run(&app.db))?,
        })
        .map_err(|e| e.to_string())?,
        "discover_splice_db" => {
            serde_json::to_value(map_app(crate::splice::discover_splice_sounds_db())?)
                .map_err(|e| e.to_string())?
        }
        "import_splice_catalog" => {
            let path = args
                .get("path")
                .and_then(|v| v.as_str())
                .ok_or("path required")?;
            let output = map_app(crate::splice::import_splice_catalog(
                std::path::Path::new(path),
                Some(app.ingest_progress.clone()),
            ))?;
            app.invalidate_graph();
            serde_json::to_value(crate::models::IngestResult {
                added_count: output.added_count,
                errors: output.errors,
                snapshot: map_app(rebuild(app))?,
            })
            .map_err(|e| e.to_string())?
        }
        "mark_onboarding_complete" => {
            map_app(
                app.db
                    .set_app_metadata(crate::splice::ONBOARDING_COMPLETE_KEY, "1"),
            )?;
            Value::Null
        }
        other => return Err(format!("unknown command: {other}")),
    };
    Ok(result)
}

fn rebuild(app: &mut AppState) -> AppResult<GraphSnapshot> {
    app.rebuild_snapshot()
}

fn get_waveform_cached(app: &mut AppState, sample_id: i64) -> AppResult<Vec<f32>> {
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
}

fn click_node(app: &mut AppState, id: i64) -> AppResult<ClickNodeResult> {
    let was_playing = crate::audio::playing_id() == Some(id);
    if was_playing {
        crate::audio::stop();
        app.selection.selected_id = None;
        app.selection.selected_ids.clear();
        app.similar_neighbors.clear();
        app.play_error = None;
        return Ok(ClickNodeResult {
            action: "stop".into(),
            playing_id: None,
            play_error: None,
            selection: app.selection.clone(),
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
    match app.play_sample(id, PathBuf::from(&sample.local_path).as_path()) {
        Ok(()) => app.play_error = None,
        Err(e) => app.play_error = Some(e.0),
    }

    Ok(ClickNodeResult {
        action: "play".into(),
        playing_id: crate::audio::playing_id(),
        play_error: app.play_error.clone(),
        selection: app.selection.clone(),
    })
}

fn click_background(app: &mut AppState) -> AppResult<()> {
    crate::audio::stop();
    app.selection = SelectionState::default();
    app.similar_neighbors.clear();
    app.play_error = None;
    Ok(())
}

fn shift_click_node(app: &mut AppState, id: i64) -> AppResult<GraphSnapshot> {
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
}

fn apply_preset(app: &mut AppState, config: Value) -> AppResult<()> {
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
    Ok(())
}

fn save_screenshot_bytes(bytes: Vec<u8>, filename: Option<String>) -> Result<String, String> {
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
