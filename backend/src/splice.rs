use crate::audio::decode_file;
use crate::config::{default_model_id, splice_db_override_path};
use crate::db::Database;
use crate::error::AppResult;
use crate::inference::{onnx_models_dir, project_sample, refit_pca, should_refit, InferenceEngine};
use crate::ingest::{bootstrap_transform_from_embeddings, mark_synced, CLAP_MODEL_NAME};
use crate::key_parser::{normalize_key_quality, parse_key_from_filename};
use crate::models::PcaTransform;
use crate::state::{IngestProgress, IngestStage};
use rusqlite::{types::Value, Connection, OpenFlags, Row};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering::Relaxed};
use std::sync::{mpsc, Arc, Mutex};
use std::time::UNIX_EPOCH;

pub const ONBOARDING_COMPLETE_KEY: &str = "onboarding_complete";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SpliceDbInfo {
    pub path: String,
    pub sample_count: i64,
}

#[derive(Debug)]
pub struct SpliceImportOutput {
    pub added_count: usize,
    pub updated_count: usize,
    pub skipped_count: usize,
    pub errors: Vec<String>,
}

fn splice_candidate_paths() -> Vec<PathBuf> {
    let mut candidates = Vec::new();
    if let Some(home) = dirs::home_dir() {
        let mac_default = home.join("Library/Application Support/com.splice.Splice/users/default");
        if mac_default.is_dir() {
            if let Ok(entries) = std::fs::read_dir(&mac_default) {
                for entry in entries.flatten() {
                    let db = entry.path().join("sounds.db");
                    if db.is_file() {
                        candidates.push(db);
                    }
                }
            }
        }
    }
    if let Ok(local_app) = std::env::var("LOCALAPPDATA") {
        let win_default = PathBuf::from(local_app).join("SpliceSettings/users/default");
        if win_default.is_dir() {
            if let Ok(entries) = std::fs::read_dir(&win_default) {
                for entry in entries.flatten() {
                    let db = entry.path().join("sounds.db");
                    if db.is_file() {
                        candidates.push(db);
                    }
                }
            }
        }
    }
    candidates
}

fn count_splice_samples(path: &Path) -> AppResult<i64> {
    let conn = open_splice_readonly(path)?;
    let count: i64 = conn.query_row("SELECT COUNT(*) FROM samples", [], |r| r.get(0))?;
    Ok(count)
}

fn open_splice_readonly(path: &Path) -> AppResult<Connection> {
    let conn = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY)?;
    conn.execute_batch("PRAGMA query_only = ON;")?;
    Ok(conn)
}

/// Locate the Splice `sounds.db` with the largest `samples` table (env override wins).
pub fn discover_splice_sounds_db() -> AppResult<Option<SpliceDbInfo>> {
    if let Some(override_path) = splice_db_override_path() {
        if !override_path.is_file() {
            return Ok(None);
        }
        let sample_count = count_splice_samples(&override_path)?;
        return Ok(Some(SpliceDbInfo {
            path: override_path.display().to_string(),
            sample_count,
        }));
    }

    let mut best: Option<(PathBuf, i64)> = None;
    for path in splice_candidate_paths() {
        match count_splice_samples(&path) {
            Ok(count) if best.as_ref().map(|(_, c)| count > *c).unwrap_or(true) => {
                best = Some((path, count));
            }
            Err(e) => {
                log::warn!("Skipping Splice DB {}: {}", path.display(), e.0);
            }
            _ => {}
        }
    }
    Ok(best.map(|(path, sample_count)| SpliceDbInfo {
        path: path.display().to_string(),
        sample_count,
    }))
}

pub fn splice_db_fingerprint(path: &Path) -> AppResult<String> {
    let meta = std::fs::metadata(path)?;
    let modified = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_secs())
        .unwrap_or(0);
    Ok(format!("{}:{modified}", meta.len()))
}

fn splice_table_has_column(conn: &Connection, table: &str, column: &str) -> AppResult<bool> {
    let mut stmt = conn.prepare(&format!("PRAGMA table_info({table})"))?;
    let cols: Vec<String> = stmt
        .query_map([], |r| r.get::<_, String>(1))?
        .collect::<Result<_, _>>()?;
    Ok(cols.iter().any(|c| c == column))
}

fn resolve_splice_key_quality(chord_type: Option<&str>, filename: Option<&str>) -> Option<String> {
    if let Some(quality) = normalize_key_quality(chord_type) {
        return Some(quality);
    }
    filename
        .and_then(parse_key_from_filename)
        .and_then(|parsed| parsed.quality)
}

/// Copy Splice `chord_type` onto SampleGraph rows that still have empty quality.
pub fn backfill_key_quality_from_splice(db: &Database) -> AppResult<usize> {
    let Some(info) = discover_splice_sounds_db()? else {
        return Ok(0);
    };
    let splice = open_splice_readonly(Path::new(&info.path))?;
    if !splice_table_has_column(&splice, "samples", "chord_type")? {
        return Ok(0);
    }
    let mut stmt = splice.prepare(
        "SELECT file_hash, chord_type FROM samples WHERE file_hash IS NOT NULL AND file_hash != ''",
    )?;
    let rows = stmt.query_map([], |row| {
        Ok((
            row.get::<_, Option<String>>(0)?,
            optional_sql_value_string(row, 1)?,
        ))
    })?;
    let mut filled = 0usize;
    for row in rows {
        let (hash, chord_type) = row?;
        let Some(hash) = hash.filter(|h| !h.is_empty()) else {
            continue;
        };
        let Some(quality) = normalize_key_quality(chord_type.as_deref()) else {
            continue;
        };
        db.fill_empty_key_quality_for_hash(&hash, &quality)?;
        filled += 1;
    }
    Ok(filled)
}

fn parse_splice_tags(raw: Option<String>) -> Vec<String> {
    raw.unwrap_or_default()
        .split(',')
        .map(|t| t.trim().to_lowercase())
        .filter(|t| !t.is_empty())
        .collect()
}

fn optional_sql_value_string(row: &Row, idx: usize) -> rusqlite::Result<Option<String>> {
    let value: Value = row.get(idx)?;
    Ok(match value {
        Value::Null => None,
        Value::Text(s) => Some(s),
        Value::Integer(n) => Some(n.to_string()),
        Value::Real(f) => Some(f.to_string()),
        Value::Blob(_) => None,
    })
}

fn map_splice_sample_type(text: Option<&str>, integer: Option<i64>) -> String {
    if let Some(s) = text {
        let lower = s.to_lowercase();
        if lower.contains("loop") {
            return "loop".into();
        }
        if lower.contains("shot") || lower.contains("one") {
            return "one_shot".into();
        }
    }
    match integer {
        Some(1) => "loop".into(),
        Some(0) => "one_shot".into(),
        _ => "unknown".into(),
    }
}

pub fn import_splice_catalog(
    splice_path: &Path,
    progress: Option<Arc<Mutex<IngestProgress>>>,
) -> AppResult<SpliceImportOutput> {
    let splice = open_splice_readonly(splice_path)?;
    let db = Database::open(&crate::config::db_path())?;

    let chord_select = if splice_table_has_column(&splice, "samples", "chord_type")? {
        "s.chord_type"
    } else {
        "NULL"
    };
    let mut stmt = splice.prepare(&format!(
        "SELECT s.local_path, s.filename, s.audio_key, {chord_select}, s.bpm, s.duration, s.file_hash,
                s.sample_type, s.tags, s.provider_name, p.name AS pack_name, p.genre AS pack_genre
         FROM samples s
         LEFT JOIN packs p ON s.pack_uuid = p.uuid"
    ))?;

    let rows = stmt.query_map([], |row| {
        let sample_type_text = optional_sql_value_string(row, 7)?;
        let sample_type_int = sample_type_text
            .as_deref()
            .and_then(|s| s.parse::<i64>().ok());
        Ok((
            row.get::<_, Option<String>>(0)?,
            row.get::<_, Option<String>>(1)?,
            row.get::<_, Option<String>>(2)?,
            optional_sql_value_string(row, 3)?,
            row.get::<_, Option<i64>>(4)?,
            row.get::<_, Option<i64>>(5)?,
            row.get::<_, Option<String>>(6)?,
            sample_type_text,
            sample_type_int,
            row.get::<_, Option<String>>(8)?,
            row.get::<_, Option<String>>(9)?,
            row.get::<_, Option<String>>(10)?,
            row.get::<_, Option<String>>(11)?,
        ))
    })?;

    let mut collected: Vec<(
        String,
        Option<String>,
        Option<String>,
        Option<String>,
        Option<i64>,
        Option<i64>,
        String,
        String,
        Vec<String>,
        Option<String>,
        Option<String>,
        Option<String>,
    )> = Vec::new();

    for row in rows {
        let row = row?;
        let (
            local_path,
            filename,
            audio_key,
            chord_type,
            bpm,
            duration,
            file_hash,
            sample_type_text,
            sample_type_int,
            tags_raw,
            provider_name,
            pack_name,
            pack_genre,
        ) = row;
        let Some(path_str) = local_path.filter(|p| !p.is_empty()) else {
            continue;
        };
        let Some(hash) = file_hash.filter(|h| !h.is_empty()) else {
            continue;
        };
        let path = PathBuf::from(&path_str);
        if !path.is_file() {
            continue;
        }
        let fname = filename.unwrap_or_else(|| {
            path.file_name()
                .map(|s| s.to_string_lossy().to_string())
                .unwrap_or_else(|| hash.clone())
        });
        let sample_type = map_splice_sample_type(sample_type_text.as_deref(), sample_type_int);
        let tags = parse_splice_tags(tags_raw);
        let key_quality = resolve_splice_key_quality(chord_type.as_deref(), Some(&fname));
        collected.push((
            path_str,
            Some(fname),
            audio_key,
            key_quality,
            bpm,
            duration,
            hash,
            sample_type,
            tags,
            provider_name,
            pack_name,
            pack_genre,
        ));
    }
    drop(stmt);

    let total = collected.len();
    if let Some(ref progress) = progress {
        if let Ok(mut g) = progress.lock() {
            g.stage = crate::state::IngestStage::Reading;
            g.files_total = total;
            g.files_done = 0;
            g.stage_detail = "Importing Splice catalog...".into();
        }
    }

    let mut added_count = 0usize;
    let mut updated_count = 0usize;
    let mut skipped_count = 0usize;
    let mut errors = Vec::new();
    let mut imported: Vec<(i64, String)> = Vec::new();

    for (idx, row) in collected.into_iter().enumerate() {
        if let Some(ref progress) = progress {
            if let Ok(mut g) = progress.lock() {
                g.files_done = idx;
            }
        }
        let (
            local_path,
            filename,
            audio_key,
            key_quality,
            bpm,
            duration_ms,
            file_hash,
            sample_type,
            tags,
            provider_name,
            pack_name,
            pack_genre,
        ) = row;
        match db.upsert_splice_sample(
            &file_hash,
            &local_path,
            filename.as_deref(),
            audio_key.as_deref(),
            key_quality.as_deref(),
            bpm,
            duration_ms,
            &sample_type,
            pack_name.as_deref(),
            pack_genre.as_deref(),
            provider_name.as_deref(),
            &tags,
        ) {
            Ok((id, inserted)) => {
                if inserted {
                    added_count += 1;
                } else {
                    updated_count += 1;
                }
                imported.push((id, local_path));
            }
            Err(e) => {
                errors.push(format!("{local_path}: {}", e.0));
                skipped_count += 1;
            }
        }
    }

    // Includes existing rows, so re-importing finishes an interrupted import.
    let placed = db.placed_sample_ids(default_model_id())?;
    imported.retain(|(id, _)| !placed.contains(id));
    errors.extend(embed_and_project(&db, &imported, &progress)?);

    let fp = splice_db_fingerprint(splice_path)?;
    mark_synced(&db, &fp)?;

    if let Some(ref progress) = progress {
        if let Ok(mut g) = progress.lock() {
            g.stage = IngestStage::Done;
            g.files_done = total;
            g.stage_detail = format!("Imported {added_count} new samples from Splice");
        }
    }

    Ok(SpliceImportOutput {
        added_count,
        updated_count,
        skipped_count,
        errors,
    })
}

/// Embed `samples`, then store PCA coordinates for them.
///
/// Rayon workers decode audio and build mel features; this thread runs inference
/// and writes to the DB. Unreadable files are returned as messages. A failed DB
/// write aborts the import so it can never look like a success.
fn embed_and_project(
    db: &Database,
    samples: &[(i64, String)],
    progress: &Option<Arc<Mutex<IngestProgress>>>,
) -> AppResult<Vec<String>> {
    if samples.is_empty() {
        return Ok(Vec::new());
    }

    let model_id = default_model_id();
    // sample_embeddings.model_id is a foreign key, so this row must exist first.
    db.ensure_model_registered(model_id, CLAP_MODEL_NAME, 512)?;

    update_progress(progress, |p| {
        p.stage = IngestStage::Embedding;
        p.files_done = 0;
        p.files_total = samples.len();
        p.stage_detail = "Analyzing audio for sonic similarity...".into();
    });

    let mut embeddings: Vec<(i64, Vec<f32>)> = Vec::with_capacity(samples.len());
    let mut errors = Vec::new();

    let models_dir = onnx_models_dir();
    let workers = import_worker_count().min(samples.len());
    let next = AtomicUsize::new(0);
    log::info!(
        "Splice embedding: {} samples, {workers} workers",
        samples.len()
    );

    // Each worker owns an engine and takes one file at a time from decode to tags. The
    // engines are dropped with their threads, so the memory is not held after the import.
    std::thread::scope(|scope| -> AppResult<()> {
        let (tx, rx) = mpsc::sync_channel(workers * 2);
        for _ in 0..workers {
            let (tx, next, models_dir) = (tx.clone(), &next, &models_dir);
            scope.spawn(move || {
                let engine = match InferenceEngine::load_single_threaded(models_dir) {
                    Ok(engine) => engine,
                    Err(e) => {
                        let _ = tx.send(Err(e));
                        return;
                    }
                };
                while let Some((sample_id, path)) = samples.get(next.fetch_add(1, Relaxed)) {
                    let result =
                        decode_file(Path::new(path)).and_then(|pcm| engine.process_sample(&pcm));
                    // A send error means the import stopped early.
                    if tx.send(Ok((*sample_id, path, result))).is_err() {
                        return;
                    }
                }
            });
        }
        drop(tx);

        for (idx, message) in rx.into_iter().enumerate() {
            let (sample_id, path, result) = message?;
            match result {
                Ok(result) => {
                    db.store_embedding_blob(sample_id, model_id, &result.embedding)?;
                    let genre_guess = result.genre_best_guess.clone();
                    let tag_ids: Vec<String> =
                        result.tags_by_dimension.into_values().flatten().collect();
                    db.insert_inferred_tags(sample_id, &tag_ids)?;
                    db.set_genre_guess(sample_id, genre_guess.as_deref())?;
                    embeddings.push((sample_id, result.embedding));
                }
                Err(e) => errors.push(format!("{path}: {}", e.0)),
            }
            update_progress(progress, |p| p.files_done = idx + 1);
        }
        Ok(())
    })?;

    if !errors.is_empty() {
        log::warn!(
            "Splice embedding skipped {} of {} files; first: {}",
            errors.len(),
            samples.len(),
            errors[0]
        );
    }
    if embeddings.is_empty() {
        return Ok(errors);
    }

    update_progress(progress, |p| {
        p.stage = IngestStage::Integrating;
        p.files_done = 0;
        p.files_total = embeddings.len();
        p.stage_detail = "Placing samples in graph...".into();
    });

    let transform: PcaTransform = match db.get_pca_transform()? {
        Some(t) => t,
        None => {
            let seeded = bootstrap_transform_from_embeddings(db, model_id)?;
            db.store_pca_transform(&seeded)?;
            seeded
        }
    };
    for (idx, (sample_id, embedding)) in embeddings.iter().enumerate() {
        let [x, y, z] = project_sample(&transform, embedding);
        db.store_pca_position(*sample_id, model_id, x, y, z)?;
        update_progress(progress, |p| p.files_done = idx + 1);
    }
    if should_refit(&transform, db.count_embeddings(model_id)?) {
        refit_pca(db, model_id)?;
    }

    log::info!("Splice embedding stored {} samples", embeddings.len());
    Ok(errors)
}

const MAX_IMPORT_WORKERS: u64 = 8;
/// Measured at about 235 MB per loaded engine.
const WORKER_MEMORY_BYTES: u64 = 256 * 1024 * 1024;

fn import_worker_count() -> usize {
    let cores = std::thread::available_parallelism().map_or(4, |n| n.get() as u64);
    worker_count_for(cores, total_memory_bytes())
}

/// Leaves one core free for the UI and spends at most an eighth of memory on engines.
fn worker_count_for(cores: u64, memory_bytes: Option<u64>) -> usize {
    let memory = memory_bytes.unwrap_or(8 << 30);
    cores
        .saturating_sub(1)
        .min(memory / 8 / WORKER_MEMORY_BYTES)
        .clamp(1, MAX_IMPORT_WORKERS) as usize
}

/// `None` where `sysctl hw.memsize` is unavailable (anything but macOS).
fn total_memory_bytes() -> Option<u64> {
    let output = std::process::Command::new("/usr/sbin/sysctl")
        .args(["-n", "hw.memsize"])
        .output()
        .ok()?;
    String::from_utf8(output.stdout).ok()?.trim().parse().ok()
}

fn update_progress(
    progress: &Option<Arc<Mutex<IngestProgress>>>,
    update: impl FnOnce(&mut IngestProgress),
) {
    if let Some(progress) = progress {
        if let Ok(mut guard) = progress.lock() {
            update(&mut guard);
        }
    }
}

pub fn is_first_run(db: &Database) -> AppResult<bool> {
    if db.count_samples()? > 0 {
        return Ok(false);
    }
    let done = db.get_app_metadata(ONBOARDING_COMPLETE_KEY)?;
    Ok(done.as_deref() != Some("1"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn worker_count_respects_cores_and_memory() {
        let gb = 1u64 << 30;
        assert_eq!(worker_count_for(16, Some(64 * gb)), 8);
        assert_eq!(worker_count_for(8, Some(16 * gb)), 7);
        assert_eq!(worker_count_for(8, Some(8 * gb)), 4);
        assert_eq!(worker_count_for(8, None), 4);
        assert_eq!(worker_count_for(1, Some(gb)), 1);
    }
    use rusqlite::Connection;
    use std::fs;
    use tempfile::tempdir;

    fn write_minimal_splice_db(path: &Path, rows: &[(&str, &str)]) {
        let conn = Connection::open(path).unwrap();
        conn.execute_batch(
            "CREATE TABLE packs (uuid TEXT UNIQUE, name TEXT, genre TEXT);
             CREATE TABLE samples (
                local_path TEXT, filename TEXT, audio_key TEXT, bpm INTEGER, duration INTEGER,
                file_hash TEXT, sample_type INTEGER, tags TEXT, provider_name TEXT, pack_uuid TEXT
             );",
        )
        .unwrap();
        conn.execute(
            "INSERT INTO packs (uuid, name, genre) VALUES ('p1', 'Pack A', 'trap')",
            [],
        )
        .unwrap();
        for (hash, local) in rows {
            conn.execute(
                "INSERT INTO samples (local_path, filename, file_hash, sample_type, tags, pack_uuid, bpm)
                 VALUES (?, 'a.wav', ?, 'oneshot', 'drums,kick', 'p1', 120)",
                rusqlite::params![local, hash],
            )
            .unwrap();
        }
    }

    #[test]
    fn discover_prefers_larger_db() {
        let dir = tempdir().unwrap();
        let small = dir.path().join("small.db");
        let big = dir.path().join("big.db");
        let touch = tempdir().unwrap();
        let audio1 = touch.path().join("1.wav");
        let audio2 = touch.path().join("2.wav");
        fs::write(&audio1, b"x").unwrap();
        fs::write(&audio2, b"xy").unwrap();
        write_minimal_splice_db(&small, &[("h1", audio1.to_str().unwrap())]);
        write_minimal_splice_db(
            &big,
            &[
                ("h1", audio1.to_str().unwrap()),
                ("h2", audio2.to_str().unwrap()),
            ],
        );
        assert!(count_splice_samples(&small).unwrap() < count_splice_samples(&big).unwrap());
    }

    #[test]
    fn first_run_until_onboarding_complete() {
        let dir = tempdir().unwrap();
        std::env::set_var("SAMPLEGRAPH_DATA_DIR", dir.path());
        let db = Database::open(&dir.path().join("samplegraph.db")).unwrap();
        assert!(is_first_run(&db).unwrap());
        db.set_app_metadata(ONBOARDING_COMPLETE_KEY, "1").unwrap();
        assert!(!is_first_run(&db).unwrap());
        std::env::remove_var("SAMPLEGRAPH_DATA_DIR");
    }

    #[test]
    #[ignore = "requires local Splice sounds.db"]
    fn import_live_splice_and_rebuild_app_state() {
        let splice_path =
            std::env::var("SPLICE_IMPORT_TEST_DB").expect("set SPLICE_IMPORT_TEST_DB");
        let dir = tempdir().unwrap();
        std::env::set_var("SAMPLEGRAPH_DATA_DIR", dir.path());
        let out = import_splice_catalog(Path::new(&splice_path), None).unwrap();
        assert!(out.added_count > 0, "expected imports, {:?}", out);
        let mut app = crate::state::AppState::new().unwrap();
        app.rebuild_snapshot().unwrap();
        std::env::remove_var("SAMPLEGRAPH_DATA_DIR");
    }

    #[test]
    fn import_inserts_existing_files() {
        let dir = tempdir().unwrap();
        let splice_path = dir.path().join("sounds.db");
        let audio = dir.path().join("kick.wav");
        fs::write(&audio, b"wav").unwrap();
        write_minimal_splice_db(&splice_path, &[("hash1", audio.to_str().unwrap())]);

        std::env::set_var("SAMPLEGRAPH_DATA_DIR", dir.path());
        let out = import_splice_catalog(&splice_path, None).unwrap();
        assert_eq!(out.added_count, 1);
        let db = Database::open(&dir.path().join("samplegraph.db")).unwrap();
        assert_eq!(db.count_samples().unwrap(), 1);
        std::env::remove_var("SAMPLEGRAPH_DATA_DIR");
    }

    fn write_tone_wav(path: &Path, freq: f32) {
        let rate = 48_000u32;
        let data: Vec<u8> = (0..rate / 2)
            .flat_map(|i| {
                let t = i as f32 / rate as f32;
                let v = (t * freq * std::f32::consts::TAU).sin() * 12_000.0;
                (v as i16).to_le_bytes()
            })
            .collect();
        let mut wav = Vec::new();
        wav.extend_from_slice(b"RIFF");
        wav.extend_from_slice(&(36 + data.len() as u32).to_le_bytes());
        wav.extend_from_slice(b"WAVEfmt ");
        wav.extend_from_slice(&16u32.to_le_bytes());
        wav.extend_from_slice(&1u16.to_le_bytes());
        wav.extend_from_slice(&1u16.to_le_bytes());
        wav.extend_from_slice(&rate.to_le_bytes());
        wav.extend_from_slice(&(rate * 2).to_le_bytes());
        wav.extend_from_slice(&2u16.to_le_bytes());
        wav.extend_from_slice(&16u16.to_le_bytes());
        wav.extend_from_slice(b"data");
        wav.extend_from_slice(&(data.len() as u32).to_le_bytes());
        wav.extend_from_slice(&data);
        fs::write(path, wav).unwrap();
    }

    /// Fresh DB: vectors, coordinates and neighbors must all be stored.
    #[test]
    fn fresh_db_gets_embeddings_positions_and_neighbors() {
        if !onnx_models_dir().join("clap_audio.onnx").is_file() {
            eprintln!("skip: onnx models missing");
            return;
        }
        let dir = tempdir().unwrap();
        let db = Database::open(&dir.path().join("t.db")).unwrap();
        let mut samples = Vec::new();
        for (i, freq) in [110.0, 440.0, 1760.0, 7040.0].into_iter().enumerate() {
            let path = dir.path().join(format!("{i}.wav"));
            write_tone_wav(&path, freq);
            let path = path.to_str().unwrap().to_string();
            let id = db
                .insert_sample(&path, "tone.wav", "one_shot", None, None, None, Some(500))
                .unwrap();
            samples.push((id, path));
        }
        let good = samples.len();
        let bad = dir.path().join("bad.wav");
        fs::write(&bad, b"not audio").unwrap();
        let bad = bad.to_str().unwrap().to_string();
        let bad_id = db
            .insert_sample(&bad, "bad.wav", "one_shot", None, None, None, None)
            .unwrap();
        samples.push((bad_id, bad));

        let errors = embed_and_project(&db, &samples, &None).unwrap();

        assert_eq!(errors.len(), 1, "{errors:?}");
        let model_id = default_model_id();
        assert_eq!(db.count_embeddings(model_id).unwrap(), good);
        assert_eq!(db.placed_sample_ids(model_id).unwrap().len(), good);
        assert_eq!(db.find_similar(samples[0].0, 5).unwrap().len(), good - 1);
    }
}
