use crate::audio::decode_file;
use crate::config::{db_path, default_model_id};
use crate::db::Database;
use crate::error::{AppError, AppResult};
use crate::inference::{self, project_sample, refit_pca, should_refit};
use crate::key_parser::parse_key_from_filename;
use crate::models::PcaTransform;
use crate::state::{IngestProgress, IngestStage};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

pub(crate) const CLAP_MODEL_NAME: &str = "laion/clap-htsat-unfused";

fn set_progress(progress: &Arc<Mutex<IngestProgress>>, update: impl FnOnce(&mut IngestProgress)) {
    if let Ok(mut g) = progress.lock() {
        update(&mut g);
    }
}

pub struct IngestOutput {
    pub added_count: usize,
    pub errors: Vec<String>,
}

pub fn run_ingest(
    paths: Vec<String>,
    progress: Arc<Mutex<IngestProgress>>,
) -> AppResult<IngestOutput> {
    let db = Database::open(&db_path())?;
    let model_id = default_model_id();
    db.ensure_model_registered(model_id, CLAP_MODEL_NAME, 512)?;

    let total = paths.len();
    set_progress(&progress, |p| {
        p.stage = IngestStage::Reading;
        p.files_total = total;
        p.files_done = 0;
        p.stage_detail = "Reading audio files...".into();
    });

    let mut decoded: Vec<(PathBuf, i64, crate::audio::DecodedPcm)> = Vec::new();
    let mut errors = Vec::new();

    for (idx, path_str) in paths.iter().enumerate() {
        let path = PathBuf::from(path_str);
        let filename = path
            .file_name()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_else(|| path_str.clone());
        set_progress(&progress, |p| {
            p.files_done = idx;
            p.stage_detail = filename.clone();
        });
        let pcm = match decode_file(&path) {
            Ok(p) => p,
            Err(e) => {
                errors.push(format!("{filename}: {e}"));
                continue;
            }
        };
        let duration_ms = (pcm.duration_secs() * 1000.0).round() as i64;
        let parsed_key = parse_key_from_filename(&filename);
        let audio_key = parsed_key.as_ref().map(|p| p.pitch.as_str());
        let key_quality = parsed_key.as_ref().and_then(|p| p.quality.as_deref());
        let sample_type = if pcm.duration_secs() > 3.0 {
            "loop"
        } else {
            "one_shot"
        };
        let sample_id = db.insert_sample(
            path_str,
            &filename,
            sample_type,
            audio_key,
            key_quality,
            None,
            Some(duration_ms),
        )?;
        decoded.push((path, sample_id, pcm));
    }

    set_progress(&progress, |p| {
        p.stage = IngestStage::Embedding;
        p.files_done = 0;
        p.stage_detail = "Analyzing audio content...".into();
    });

    let engine_guard = inference::engine()?;
    let engine = engine_guard
        .as_ref()
        .ok_or_else(|| AppError("inference engine not loaded".into()))?;

    let mut embeddings: Vec<(i64, Vec<f32>)> = Vec::new();
    let mut infer_results: Vec<(i64, crate::inference::InferenceResult)> = Vec::new();
    for (idx, (_path, sample_id, pcm)) in decoded.iter().enumerate() {
        set_progress(&progress, |p| {
            p.files_done = idx;
        });
        let result = engine.process_sample(pcm)?;
        db.store_embedding_blob(*sample_id, model_id, &result.embedding)?;
        embeddings.push((*sample_id, result.embedding.clone()));
        infer_results.push((*sample_id, result));
    }

    set_progress(&progress, |p| {
        p.stage = IngestStage::Classifying;
        p.files_done = 0;
        p.stage_detail = "Generating genre, instrument, key labels...".into();
    });
    for (idx, (sample_id, result)) in infer_results.iter().enumerate() {
        set_progress(&progress, |p| {
            p.files_done = idx;
        });
        let mut tag_ids: Vec<String> = Vec::new();
        for tags in result.tags_by_dimension.values() {
            tag_ids.extend(tags.clone());
        }
        db.insert_inferred_tags(*sample_id, &tag_ids)?;
        db.set_genre_guess(*sample_id, result.genre_best_guess.as_deref())?;
    }

    set_progress(&progress, |p| {
        p.stage = IngestStage::Integrating;
        p.files_done = 0;
        p.stage_detail = "Placing samples in graph...".into();
    });

    let transform = db.get_pca_transform()?;
    let transform = if let Some(t) = transform {
        t
    } else {
        let seeded = bootstrap_transform_from_embeddings(&db, model_id)?;
        db.store_pca_transform(&seeded)?;
        seeded
    };

    for (sid, emb) in &embeddings {
        let coords = project_sample(&transform, emb);
        db.store_pca_position(*sid, model_id, coords[0], coords[1], coords[2])?;
    }

    let count = db.count_embeddings(model_id)?;
    if should_refit(&transform, count) {
        let _new_t = refit_pca(&db, model_id)?;
    }

    set_progress(&progress, |p| {
        p.stage = IngestStage::Done;
        p.files_done = total;
        p.stage_detail = format!("Added {} samples", embeddings.len());
    });

    Ok(IngestOutput {
        added_count: embeddings.len(),
        errors,
    })
}

pub(crate) fn bootstrap_transform_from_embeddings(
    db: &Database,
    model_id: &str,
) -> AppResult<PcaTransform> {
    let all = db.get_all_embedding_vectors(model_id)?;
    if all.len() < 3 {
        return Ok(PcaTransform {
            components: vec![vec![0.0; 512], vec![0.0; 512], vec![0.0; 512]],
            mean: vec![0.0; 512],
            sample_count_at_fit: all.len(),
            scene_scale: inference::PCA_SCENE_SCALE,
        });
    }
    refit_pca(db, model_id)
}

pub fn infer_test_file(path: &Path) -> AppResult<()> {
    let pcm = decode_file(path)?;
    let guard = inference::engine()?;
    let engine = guard.as_ref().ok_or_else(|| AppError("no engine".into()))?;
    let out = engine.process_sample(&pcm)?;
    let norm: f32 = out.embedding.iter().map(|x| x * x).sum::<f32>().sqrt();
    println!("embedding norm={norm:.4}");
    for (dim, tags) in &out.tags_by_dimension {
        println!("{dim}: {tags:?}");
    }
    Ok(())
}

const FINGERPRINT_KEY: &str = "splice_db_fingerprint";

/// True when the SampleGraph DB should be re-synced from the Splice catalog.
pub fn needs_sync(db: &Database, splice_fingerprint: &str) -> AppResult<bool> {
    let stored = db.get_app_metadata(FINGERPRINT_KEY)?;
    Ok(stored.as_deref() != Some(splice_fingerprint))
}

/// Record a successful sync fingerprint (full Splice ingest is run offline via Python ML tooling).
pub fn mark_synced(db: &Database, splice_fingerprint: &str) -> AppResult<()> {
    db.set_app_metadata(FINGERPRINT_KEY, splice_fingerprint)
}

pub(crate) const SUPPORTED_AUDIO_EXTENSIONS: &[&str] =
    &[".wav", ".mp3", ".flac", ".aiff", ".aif", ".ogg"];

fn is_junk_name(path: &Path) -> bool {
    let name = path.file_name().and_then(|s| s.to_str()).unwrap_or("");
    name.eq_ignore_ascii_case(".ds_store") || name.starts_with("._")
}

fn is_audio_file(path: &Path) -> bool {
    if !path.is_file() {
        return false;
    }
    let lower = path.to_string_lossy().to_lowercase();
    SUPPORTED_AUDIO_EXTENSIONS
        .iter()
        .any(|ext| lower.ends_with(ext))
}

fn walk_dir_for_audio(root: &Path, out: &mut std::collections::HashSet<String>) {
    let Ok(entries) = std::fs::read_dir(root) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            let hidden = path
                .file_name()
                .and_then(|s| s.to_str())
                .is_some_and(|n| n.starts_with('.'));
            if !hidden {
                walk_dir_for_audio(&path, out);
            }
            continue;
        }
        if is_junk_name(&path) {
            continue;
        }
        if is_audio_file(&path) {
            out.insert(path.to_string_lossy().into_owned());
        }
    }
}

/// Expand dropped paths (files and/or directories) into a sorted, deduped list of audio file paths.
pub(crate) fn collect_audio_files(paths: &[String]) -> Vec<String> {
    let mut seen = std::collections::HashSet::new();
    for path_str in paths {
        let path = PathBuf::from(path_str);
        if path.is_dir() {
            walk_dir_for_audio(&path, &mut seen);
        } else if is_junk_name(&path) {
            continue;
        } else if is_audio_file(&path) {
            seen.insert(path.to_string_lossy().into_owned());
        }
    }
    let mut out: Vec<String> = seen.into_iter().collect();
    out.sort();
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn needs_sync_false_after_mark() {
        let dir = tempdir().unwrap();
        let db = Database::open(&dir.path().join("t.db")).unwrap();
        assert!(needs_sync(&db, "fp1").unwrap());
        mark_synced(&db, "fp1").unwrap();
        assert!(!needs_sync(&db, "fp1").unwrap());
        assert!(needs_sync(&db, "fp2").unwrap());
    }

    fn collect_audio_paths_under(root: &Path) -> Vec<String> {
        collect_audio_files(&[root.to_string_lossy().into_owned()])
    }

    #[test]
    fn collect_audio_files_nested_dirs() {
        let dir = tempdir().unwrap();
        let root = dir.path().join("pack");
        std::fs::create_dir_all(root.join("nested")).unwrap();
        std::fs::write(root.join("kick.wav"), b"x").unwrap();
        std::fs::write(root.join("nested/snare.wav"), b"x").unwrap();
        std::fs::write(root.join("readme.txt"), b"x").unwrap();
        std::fs::create_dir_all(root.join(".hidden")).unwrap();
        std::fs::write(root.join(".hidden/kick.wav"), b"x").unwrap();
        std::fs::write(root.join(".DS_Store"), b"x").unwrap();
        std::fs::write(root.join("._kick.wav"), b"x").unwrap();

        let paths = collect_audio_files(&[root.to_string_lossy().into_owned()]);
        assert_eq!(paths.len(), 2);
        assert!(paths.iter().any(|p| p.ends_with("kick.wav")));
        assert!(paths.iter().any(|p| p.ends_with("snare.wav")));
    }

    #[test]
    fn collect_audio_files_file_and_dir() {
        let dir = tempdir().unwrap();
        let solo = dir.path().join("solo.flac");
        std::fs::write(&solo, b"x").unwrap();
        let folder = dir.path().join("folder");
        std::fs::create_dir_all(&folder).unwrap();
        std::fs::write(folder.join("inside.mp3"), b"x").unwrap();

        let paths = collect_audio_files(&[
            solo.to_string_lossy().into_owned(),
            folder.to_string_lossy().into_owned(),
        ]);
        assert_eq!(paths.len(), 2);
    }

    #[test]
    #[ignore = "requires repo nonsplice_samples_test fixtures"]
    fn nonsplice_fixture_ingest_succeeds() {
        let root = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .unwrap()
            .join("nonsplice_samples_test");
        if !root.is_dir() {
            eprintln!("skip: {:?}", root);
            return;
        }
        let dir = tempdir().unwrap();
        std::env::set_var("SAMPLEGRAPH_DATA_DIR", dir.path());
        let paths = collect_audio_paths_under(&root);
        assert!(!paths.is_empty(), "expected audio under {:?}", root);
        let progress = Arc::new(Mutex::new(IngestProgress::default()));
        let output = run_ingest(paths.clone(), progress).expect("run_ingest should not fail");
        eprintln!("added={} errors={:?}", output.added_count, output.errors);
        assert!(
            output.errors.is_empty(),
            "unexpected ingest errors: {:?}",
            output.errors
        );
        assert_eq!(output.added_count, paths.len());
        std::env::remove_var("SAMPLEGRAPH_DATA_DIR");
    }

    #[test]
    fn insert_sample_round_trip() {
        let dir = tempdir().unwrap();
        let db = Database::open(&dir.path().join("t.db")).unwrap();
        let id = db
            .insert_sample(
                "/tmp/a.wav",
                "a.wav",
                "one_shot",
                None,
                None,
                None,
                Some(100),
            )
            .unwrap();
        let row = db.get_sample_by_id(id).unwrap().unwrap();
        assert_eq!(row.filename.as_deref(), Some("a.wav"));
    }
}
