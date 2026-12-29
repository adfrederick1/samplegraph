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
            serde_json::to_value(map_app(click_background(app))?).map_err(|e| e.to_string())?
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
        other => return Err(format!("unknown command: {other}")),
    };
    Ok(result)
}

fn rebuild(app: &mut AppState) -> AppResult<GraphSnapshot> {
    app.rebuild_snapshot()
}

fn click_node(app: &mut AppState, id: i64) -> AppResult<ClickNodeResult> {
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
}

fn click_background(app: &mut AppState) -> AppResult<GraphSnapshot> {
    if crate::audio::playing_id().is_none() && app.selection.selected_id.is_none() {
        return app.rebuild_snapshot();
    }
    crate::audio::stop();
    app.selection = SelectionState::default();
    app.similar_neighbors.clear();
    app.play_error = None;
    app.rebuild_snapshot()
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
