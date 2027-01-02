pub mod audio;
mod clusters;
pub(crate) mod commands;
pub mod config;
mod db;
pub mod dev_api;
mod error;
mod filter;
mod graph_build;
pub mod inference;
mod ingest;
mod key_parser;
mod layout;
mod models;
mod palette;
mod snapshot;
pub mod splice;
pub mod state;

use state::AppState;
use std::sync::Mutex;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn app_state_default_builds() {
        std::env::set_var("SAMPLEGRAPH_DATA_DIR", tempfile::tempdir().unwrap().path());
        let app = AppState::new();
        assert!(app.is_ok());
    }

    #[test]
    fn snapshot_returns_nodes_from_real_db() {
        let data_dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .unwrap()
            .join("data");
        if !data_dir.join("samplegraph.db").exists() {
            eprintln!("skipping: real db not present at {:?}", data_dir);
            return;
        }
        std::env::set_var("SAMPLEGRAPH_DATA_DIR", &data_dir);
        let mut app = AppState::new().expect("AppState::new failed");
        let snap = app.rebuild_snapshot().expect("rebuild_snapshot failed");
        assert!(
            snap.nodes.len() > 100,
            "expected >100 nodes, got {}",
            snap.nodes.len()
        );
        assert!(
            snap.links.len() > 10,
            "expected >10 links, got {}",
            snap.links.len()
        );
        // Generation should be 1 after first build
        assert_eq!(snap.graph_generation, 1);

        // Color change should NOT bump generation
        let gen1 = snap.graph_generation;
        app.apply_view_patch(Some("key".into()), None, None, None);
        let snap2 = app.rebuild_snapshot().expect("rebuild_snapshot 2 failed");
        assert_eq!(
            snap2.graph_generation, gen1,
            "color change should not bump generation"
        );
        // But filter change should bump it
        let mut new_filters = app.view.filters.clone();
        new_filters.types = vec!["loop".into()];
        app.apply_view_patch(None, Some(new_filters), None, None);
        let snap3 = app.rebuild_snapshot().expect("rebuild_snapshot 3 failed");
        assert!(
            snap3.graph_generation > gen1,
            "filter change should bump generation"
        );
    }

    #[test]
    fn click_node_keeps_playback_when_selecting_auditioned_sample() {
        let data_dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .unwrap()
            .join("data");
        if !data_dir.join("samplegraph.db").exists() {
            eprintln!("skipping: real db not present at {:?}", data_dir);
            return;
        }
        std::env::set_var("SAMPLEGRAPH_DATA_DIR", &data_dir);
        let mut app = AppState::new().expect("AppState::new failed");
        let snap = app.rebuild_snapshot().expect("rebuild_snapshot failed");
        let origin_id = snap.nodes[0].id;
        let first = commands::click_node_on_state(&mut app, origin_id).expect("click origin");
        if first.playing_id != Some(origin_id) {
            eprintln!(
                "skipping: audio output unavailable ({:?})",
                first.play_error
            );
            return;
        }

        app.ensure_graph_cache().expect("graph cache");
        let similar = app.db.find_similar(origin_id, 5).expect("similar");
        let neighbor_id = similar
            .iter()
            .map(|(id, _)| *id)
            .find(|id| snap.nodes.iter().any(|n| n.id == *id))
            .expect("graph neighbor");

        let audition =
            commands::audition_sample_on_state(&mut app, neighbor_id).expect("audition neighbor");
        assert_eq!(audition.playing_id, Some(neighbor_id));
        assert_eq!(audition.selection.selected_id, Some(origin_id));

        let selected =
            commands::click_node_on_state(&mut app, neighbor_id).expect("select auditioned");
        assert_eq!(selected.action, "play");
        assert_eq!(selected.playing_id, Some(neighbor_id));
        assert_eq!(selected.selection.selected_id, Some(neighbor_id));
        assert!(!selected.paused);
        crate::audio::stop();
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app_state = match AppState::new() {
        Ok(s) => s,
        Err(e) => {
            eprintln!("SampleGraph failed to start: {}", e.0);
            eprintln!("Data directory: {}", crate::config::data_dir().display());
            std::process::exit(1);
        }
    };

    tauri::Builder::default()
        .plugin(tauri_plugin_fs::init())
        .plugin(
            tauri_plugin_log::Builder::default()
                .level(if cfg!(debug_assertions) {
                    log::LevelFilter::Info
                } else {
                    log::LevelFilter::Warn
                })
                .build(),
        )
        .setup(|app| {
            log::warn!(
                "SampleGraph data dir: {}",
                crate::config::data_dir().display()
            );
            let _ = app;
            Ok(())
        })
        .manage(Mutex::new(app_state))
        .invoke_handler(tauri::generate_handler![
            commands::get_graph_snapshot,
            commands::set_filters,
            commands::set_color_by,
            commands::set_active_edges,
            commands::set_layout_mode,
            commands::click_node,
            commands::audition_sample,
            commands::click_background,
            commands::hover_node,
            commands::shift_click_node,
            commands::pause_playback,
            commands::resume_playback,
            commands::stop_playback,
            commands::get_presets,
            commands::save_preset,
            commands::apply_preset,
            commands::delete_preset,
            commands::update_sample_tags,
            commands::update_sample_fields,
            commands::tag_autocomplete,
            commands::get_drag_paths,
            commands::start_file_drag,
            commands::record_drag_to_session,
            commands::read_audio_file,
            commands::get_waveform,
            commands::get_similar,
            commands::get_playback_pos,
            commands::undo_edit,
            commands::save_screenshot,
            commands::expand_audio_paths,
            commands::ingest_samples,
            commands::ingest_progress,
            commands::get_app_status,
            commands::discover_splice_db,
            commands::import_splice_catalog,
            commands::mark_onboarding_complete,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
