use crate::config::default_model_id;
use crate::error::{AppError, AppResult};
use crate::key_parser::parse_key_from_filename;
use crate::models::{HierarchyNodeRecord, SampleRow};
use rusqlite::{params, Connection, OptionalExtension};
use std::collections::HashMap;
use std::path::{Path, PathBuf};

const SCHEMA: &str = include_str!("../../ml/samplegraph/db/schema.sql");

pub struct Database {
    path: PathBuf,
}

impl Database {
    pub fn open(path: &Path) -> AppResult<Self> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let db = Self {
            path: path.to_path_buf(),
        };
        db.ensure_schema()?;
        Ok(db)
    }

    fn connect(&self) -> AppResult<Connection> {
        let conn = Connection::open(&self.path)?;
        conn.execute_batch("PRAGMA foreign_keys = ON;")?;
        Ok(conn)
    }

    pub fn ensure_schema(&self) -> AppResult<()> {
        let conn = self.connect()?;
        conn.execute_batch(SCHEMA)?;
        Self::migrate_key_quality(&conn)?;
        Self::migrate_genre_guess(&conn)?;
        Self::seed_tag_hierarchy_if_empty(&conn)?;
        Ok(())
    }

    /// Adds the `genre_guess` column for DBs created before ADR 20.
    fn migrate_genre_guess(conn: &Connection) -> AppResult<()> {
        let mut stmt = conn.prepare("PRAGMA table_info(samples)")?;
        let cols: Vec<String> = stmt
            .query_map([], |r| r.get::<_, String>(1))?
            .collect::<Result<_, _>>()?;
        if !cols.iter().any(|c| c == "genre_guess") {
            conn.execute("ALTER TABLE samples ADD COLUMN genre_guess TEXT", [])?;
        }
        Ok(())
    }

    fn seed_tag_hierarchy_if_empty(conn: &Connection) -> AppResult<()> {
        let count: i64 = conn.query_row("SELECT COUNT(*) FROM tag_hierarchy", [], |r| r.get(0))?;
        if count > 0 {
            return Ok(());
        }
        #[derive(serde::Deserialize)]
        struct SeedNode {
            id: String,
            label: String,
            parent_id: Option<String>,
            dimension: String,
        }
        let nodes: Vec<SeedNode> =
            serde_json::from_str(include_str!("../../shared/tag_hierarchy_seed.json"))
                .map_err(|e| AppError(format!("parse tag hierarchy seed: {e}")))?;
        for node in nodes {
            conn.execute(
                "INSERT INTO tag_hierarchy (id, label, parent_id, dimension) VALUES (?, ?, ?, ?)",
                params![node.id, node.label, node.parent_id, node.dimension],
            )?;
        }
        Ok(())
    }

    fn migrate_key_quality(conn: &Connection) -> AppResult<()> {
        let mut stmt = conn.prepare("PRAGMA table_info(samples)")?;
        let cols: Vec<String> = stmt
            .query_map([], |r| r.get::<_, String>(1))?
            .collect::<Result<_, _>>()?;
        if !cols.iter().any(|c| c == "key_quality") {
            conn.execute("ALTER TABLE samples ADD COLUMN key_quality TEXT", [])?;
        }

        // Re-parse filenames whenever quality is still empty so libraries that
        // already ran the v1 backfill still pick up Bm / AMin / chord-less keys.
        let mut ids = conn.prepare("SELECT id, filename, audio_key, key_quality FROM samples")?;
        let rows: Vec<(i64, Option<String>, Option<String>, Option<String>)> = ids
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))?
            .collect::<Result<_, _>>()?;

        for (id, filename, audio_key, key_quality) in rows {
            let quality_empty = key_quality.as_deref().unwrap_or("").is_empty();
            let pitch_empty = audio_key.as_deref().unwrap_or("").is_empty();
            if !quality_empty && !pitch_empty {
                continue;
            }
            let Some(fname) = filename else { continue };
            let Some(parsed) = parse_key_from_filename(&fname) else {
                continue;
            };
            if pitch_empty {
                conn.execute(
                    "UPDATE samples SET audio_key = ? WHERE id = ?",
                    params![parsed.pitch, id],
                )?;
            }
            if quality_empty {
                if let Some(quality) = parsed.quality {
                    conn.execute(
                        "UPDATE samples SET key_quality = ? WHERE id = ? AND (key_quality IS NULL OR key_quality = '')",
                        params![quality, id],
                    )?;
                }
            }
        }

        conn.execute(
            "INSERT INTO app_metadata (key, value) VALUES (?, ?)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params!["key_quality_backfill_v2", "1"],
        )?;
        Ok(())
    }

    pub fn count_samples(&self) -> AppResult<i64> {
        let conn = self.connect()?;
        let c: i64 = conn.query_row("SELECT COUNT(*) FROM samples", [], |r| r.get(0))?;
        Ok(c)
    }

    pub fn get_app_metadata(&self, key: &str) -> AppResult<Option<String>> {
        let conn = self.connect()?;
        conn.query_row("SELECT value FROM app_metadata WHERE key = ?", [key], |r| {
            r.get(0)
        })
        .optional()
        .map_err(AppError::from)
    }

    pub fn set_app_metadata(&self, key: &str, value: &str) -> AppResult<()> {
        let conn = self.connect()?;
        conn.execute(
            "INSERT INTO app_metadata (key, value) VALUES (?, ?)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![key, value],
        )?;
        Ok(())
    }

    pub fn get_all_samples(&self) -> AppResult<Vec<SampleRow>> {
        let conn = self.connect()?;
        let mut stmt = conn.prepare("SELECT * FROM samples ORDER BY id")?;
        let rows = stmt.query_map([], |row| {
            Ok(SampleRow {
                id: row.get("id")?,
                local_path: row.get("local_path")?,
                filename: row.get("filename")?,
                audio_key: row.get("audio_key")?,
                key_quality: row.get("key_quality").unwrap_or(None),
                bpm: row.get("bpm")?,
                duration_ms: row.get("duration_ms").unwrap_or(None),
                sample_type: row.get("sample_type")?,
                pack_name: row.get("pack_name")?,
                pack_genre: row.get("pack_genre")?,
                genre_guess: row.get("genre_guess").unwrap_or(None),
                tags: vec![],
            })
        })?;
        let mut samples: Vec<SampleRow> = rows.collect::<Result<_, _>>()?;
        let mut tag_stmt =
            conn.prepare("SELECT sample_id, tag FROM sample_tags ORDER BY sample_id")?;
        let tags: HashMap<i64, Vec<String>> = tag_stmt
            .query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?)))?
            .fold(HashMap::new(), |mut acc, row| {
                if let Ok((id, tag)) = row {
                    acc.entry(id).or_default().push(tag);
                }
                acc
            });
        for s in &mut samples {
            s.tags = tags.get(&s.id).cloned().unwrap_or_default();
        }
        Ok(samples)
    }

    pub fn get_sample_by_id(&self, id: i64) -> AppResult<Option<SampleRow>> {
        let conn = self.connect()?;
        let row = conn
            .query_row("SELECT * FROM samples WHERE id = ?", [id], |row| {
                Ok(SampleRow {
                    id: row.get("id")?,
                    local_path: row.get("local_path")?,
                    filename: row.get("filename")?,
                    audio_key: row.get("audio_key")?,
                    key_quality: row.get("key_quality").unwrap_or(None),
                    bpm: row.get("bpm")?,
                    duration_ms: row.get("duration_ms").unwrap_or(None),
                    sample_type: row.get("sample_type")?,
                    pack_name: row.get("pack_name")?,
                    pack_genre: row.get("pack_genre")?,
                    genre_guess: row.get("genre_guess").unwrap_or(None),
                    tags: vec![],
                })
            })
            .optional()?;
        let mut sample = match row {
            Some(s) => s,
            None => return Ok(None),
        };
        let mut stmt =
            conn.prepare("SELECT tag FROM sample_tags WHERE sample_id = ? ORDER BY tag")?;
        sample.tags = stmt
            .query_map([id], |r| r.get(0))?
            .filter_map(|r| r.ok())
            .collect();
        Ok(Some(sample))
    }

    pub fn get_canonical_tags_by_sample(&self) -> AppResult<HashMap<i64, Vec<String>>> {
        let conn = self.connect()?;
        let mut stmt =
            conn.prepare("SELECT sample_id, hierarchy_tag_id FROM sample_canonical_tags")?;
        let mut out: HashMap<i64, Vec<String>> = HashMap::new();
        for row in stmt.query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?)))? {
            let (sid, tag) = row?;
            out.entry(sid).or_default().push(tag);
        }
        Ok(out)
    }

    pub fn list_hierarchy_nodes(&self) -> AppResult<Vec<HierarchyNodeRecord>> {
        let conn = self.connect()?;
        let mut stmt =
            conn.prepare("SELECT id, label, parent_id, dimension FROM tag_hierarchy ORDER BY id")?;
        let rows = stmt.query_map([], |row| {
            Ok(HierarchyNodeRecord {
                id: row.get(0)?,
                label: row.get(1)?,
                parent_id: row.get(2)?,
                dimension: row.get(3)?,
            })
        })?;
        Ok(rows.filter_map(|r| r.ok()).collect())
    }

    pub fn autocomplete_tags(&self, prefix: &str, limit: i64) -> AppResult<Vec<String>> {
        let conn = self.connect()?;
        let like = format!("{prefix}%");
        let mut stmt = conn.prepare(
            "SELECT DISTINCT tag FROM sample_tags WHERE tag LIKE ? ORDER BY tag LIMIT ?",
        )?;
        let rows = stmt.query_map(params![like, limit], |r| r.get(0))?;
        Ok(rows.filter_map(|r| r.ok()).collect())
    }

    pub fn update_sample_tags(&self, sample_id: i64, tags: &[String]) -> AppResult<()> {
        let conn = self.connect()?;
        conn.execute("DELETE FROM sample_tags WHERE sample_id = ?", [sample_id])?;
        for t in tags {
            conn.execute(
                "INSERT INTO sample_tags (sample_id, tag) VALUES (?, ?)",
                params![sample_id, t],
            )?;
        }
        Ok(())
    }

    pub fn update_sample_fields(
        &self,
        sample_id: i64,
        audio_key: Option<&str>,
        bpm: Option<i64>,
    ) -> AppResult<()> {
        let conn = self.connect()?;
        conn.execute(
            "UPDATE samples SET audio_key = COALESCE(?, audio_key), bpm = COALESCE(?, bpm) WHERE id = ?",
            params![audio_key, bpm, sample_id],
        )?;
        Ok(())
    }

    pub fn undo_last_edit(&self, sample_id: i64) -> AppResult<()> {
        let conn = self.connect()?;
        let row: Option<(i64, String, String)> = conn
            .query_row(
                "SELECT id, field, old_value FROM user_edits WHERE sample_id = ? ORDER BY id DESC LIMIT 1",
                [sample_id],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .optional()?;
        let Some((edit_id, field, old_value)) = row else {
            return Ok(());
        };
        match field.as_str() {
            "tags" => {
                let tags: Vec<String> = serde_json::from_str(&old_value).unwrap_or_default();
                conn.execute("DELETE FROM sample_tags WHERE sample_id = ?", [sample_id])?;
                for t in tags {
                    conn.execute(
                        "INSERT INTO sample_tags (sample_id, tag) VALUES (?, ?)",
                        params![sample_id, t],
                    )?;
                }
            }
            "audio_key" => {
                let key: Option<String> = if old_value.is_empty() {
                    None
                } else {
                    Some(old_value)
                };
                conn.execute(
                    "UPDATE samples SET audio_key = ? WHERE id = ?",
                    params![key, sample_id],
                )?;
            }
            "bpm" => {
                let bpm: Option<i64> = if old_value.is_empty() {
                    None
                } else {
                    old_value.parse().ok()
                };
                conn.execute(
                    "UPDATE samples SET bpm = ? WHERE id = ?",
                    params![bpm, sample_id],
                )?;
            }
            _ => {}
        }
        conn.execute("DELETE FROM user_edits WHERE id = ?", [edit_id])?;
        Ok(())
    }

    pub fn get_pca_positions(&self) -> AppResult<HashMap<i64, [f64; 3]>> {
        let conn = self.connect()?;
        let mut stmt = conn.prepare(
            "SELECT sample_id, pca_x, pca_y, pca_z FROM sample_embeddings
             WHERE model_id = ? AND pca_x IS NOT NULL",
        )?;
        let rows = stmt.query_map([default_model_id()], |r| {
            Ok((
                r.get::<_, i64>(0)?,
                [
                    r.get::<_, f64>(1)?,
                    r.get::<_, f64>(2)?,
                    r.get::<_, f64>(3)?,
                ],
            ))
        })?;
        Ok(rows.filter_map(|r| r.ok()).collect())
    }

    pub fn list_wav_paths_for_lufs_calibration(&self, limit: usize) -> AppResult<Vec<String>> {
        let conn = self.connect()?;
        let mut stmt = conn.prepare(
            "SELECT local_path FROM samples
             WHERE LOWER(local_path) LIKE '%.wav'
             ORDER BY RANDOM()
             LIMIT ?",
        )?;
        let rows = stmt.query_map([limit as i64], |r| r.get::<_, String>(0))?;
        Ok(rows.filter_map(|r| r.ok()).collect())
    }

    pub fn find_similar(&self, sample_id: i64, k: usize) -> AppResult<Vec<(i64, f64)>> {
        let conn = self.connect()?;
        let query_blob: Option<Vec<u8>> = conn
            .query_row(
                "SELECT vector FROM sample_embeddings WHERE sample_id = ? AND model_id = ?",
                params![sample_id, default_model_id()],
                |r| r.get(0),
            )
            .optional()?;
        let query_blob = match query_blob {
            Some(b) => b,
            None => return Ok(vec![]),
        };
        let dim = query_blob.len() / 4;
        let query = bytes_to_f32(&query_blob, dim);
        let q_norm = l2_norm(&query);
        if q_norm < 1e-12 {
            return Ok(vec![]);
        }

        let mut stmt = conn.prepare(
            "SELECT sample_id, vector FROM sample_embeddings WHERE model_id = ? AND sample_id != ?",
        )?;
        let mut scores: Vec<(i64, f64)> = vec![];
        for row in stmt.query_map(params![default_model_id(), sample_id], |r| {
            Ok((r.get::<_, i64>(0)?, r.get::<_, Vec<u8>>(1)?))
        })? {
            let (sid, blob) = row?;
            let vec = bytes_to_f32(&blob, dim);
            let n = l2_norm(&vec);
            if n < 1e-12 {
                continue;
            }
            let score = dot(&query, &vec) / (q_norm * n);
            scores.push((sid, score));
        }
        scores.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap_or(std::cmp::Ordering::Equal));
        scores.truncate(k);
        Ok(scores)
    }

    pub fn list_presets(&self) -> AppResult<Vec<(i64, String, String, bool)>> {
        let conn = self.connect()?;
        let mut stmt =
            conn.prepare("SELECT id, name, config, is_default FROM graph_presets ORDER BY name")?;
        let rows = stmt.query_map([], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get::<_, i64>(3)? != 0))
        })?;
        Ok(rows.filter_map(|r| r.ok()).collect())
    }

    pub fn get_default_preset_config(&self) -> AppResult<Option<String>> {
        let conn = self.connect()?;
        conn.query_row(
            "SELECT config FROM graph_presets WHERE is_default = 1 LIMIT 1",
            [],
            |r| r.get(0),
        )
        .optional()
        .map_err(AppError::from)
    }

    pub fn save_preset(&self, name: &str, config: &str, is_default: bool) -> AppResult<i64> {
        let conn = self.connect()?;
        if is_default {
            conn.execute("UPDATE graph_presets SET is_default = 0", [])?;
        }
        conn.execute(
            "INSERT INTO graph_presets (name, config, is_default) VALUES (?, ?, ?)
             ON CONFLICT(name) DO UPDATE SET config = excluded.config, is_default = excluded.is_default",
            params![name, config, is_default as i64],
        )?;
        Ok(conn.last_insert_rowid())
    }

    pub fn delete_preset(&self, id: i64) -> AppResult<()> {
        let conn = self.connect()?;
        conn.execute("DELETE FROM graph_presets WHERE id = ?", [id])?;
        Ok(())
    }

    pub fn create_session(&self, name: &str) -> AppResult<i64> {
        let conn = self.connect()?;
        conn.execute("INSERT INTO sessions (name) VALUES (?)", [name])?;
        Ok(conn.last_insert_rowid())
    }

    pub fn store_pca_transform(&self, transform: &crate::models::PcaTransform) -> AppResult<()> {
        let json = serde_json::to_string(transform).map_err(|e| AppError(e.to_string()))?;
        self.set_app_metadata("pca_transform", &json)
    }

    pub fn get_pca_transform(&self) -> AppResult<Option<crate::models::PcaTransform>> {
        let Some(json) = self.get_app_metadata("pca_transform")? else {
            return Ok(None);
        };
        let parsed: crate::models::PcaTransform =
            serde_json::from_str(&json).map_err(|e| AppError(e.to_string()))?;
        Ok(Some(parsed))
    }

    pub fn ensure_model_registered(
        &self,
        model_id: &str,
        model_name: &str,
        dim: i64,
    ) -> AppResult<()> {
        let conn = self.connect()?;
        conn.execute(
            "INSERT INTO embedding_models (id, model_name, embedding_dim)
             VALUES (?, ?, ?)
             ON CONFLICT(id) DO UPDATE SET model_name = excluded.model_name,
               embedding_dim = excluded.embedding_dim",
            params![model_id, model_name, dim],
        )?;
        Ok(())
    }

    /// Returns `(sample_id, inserted)` where `inserted` is true for a new row.
    pub fn upsert_splice_sample(
        &self,
        splice_file_hash: &str,
        local_path: &str,
        filename: Option<&str>,
        audio_key: Option<&str>,
        key_quality: Option<&str>,
        bpm: Option<i64>,
        duration_ms: Option<i64>,
        sample_type: &str,
        pack_name: Option<&str>,
        pack_genre: Option<&str>,
        provider_name: Option<&str>,
        tags: &[String],
    ) -> AppResult<(i64, bool)> {
        let conn = self.connect()?;
        let existing: Option<i64> = conn
            .query_row(
                "SELECT id FROM samples WHERE splice_file_hash = ?",
                [splice_file_hash],
                |r| r.get(0),
            )
            .optional()?;
        let inserted = existing.is_none();
        conn.execute(
            "INSERT INTO samples (
                splice_file_hash, local_path, filename, audio_key, key_quality, bpm, duration_ms,
                sample_type, pack_name, pack_genre, provider_name
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(splice_file_hash) DO UPDATE SET
                local_path = excluded.local_path,
                filename = excluded.filename,
                audio_key = excluded.audio_key,
                key_quality = excluded.key_quality,
                bpm = excluded.bpm,
                duration_ms = excluded.duration_ms,
                sample_type = excluded.sample_type,
                pack_name = excluded.pack_name,
                pack_genre = excluded.pack_genre,
                provider_name = excluded.provider_name",
            params![
                splice_file_hash,
                local_path,
                filename,
                audio_key,
                key_quality,
                bpm,
                duration_ms,
                sample_type,
                pack_name,
                pack_genre,
                provider_name
            ],
        )?;
        let sample_id = if let Some(id) = existing {
            id
        } else {
            conn.query_row(
                "SELECT id FROM samples WHERE splice_file_hash = ?",
                [splice_file_hash],
                |r| r.get(0),
            )?
        };
        conn.execute("DELETE FROM sample_tags WHERE sample_id = ?", [sample_id])?;
        for tag in tags {
            conn.execute(
                "INSERT INTO sample_tags (sample_id, tag) VALUES (?, ?)",
                params![sample_id, tag],
            )?;
        }
        Ok((sample_id, inserted))
    }

    pub fn insert_sample(
        &self,
        local_path: &str,
        filename: &str,
        sample_type: &str,
        audio_key: Option<&str>,
        key_quality: Option<&str>,
        bpm: Option<i64>,
        duration_ms: Option<i64>,
    ) -> AppResult<i64> {
        let conn = self.connect()?;
        conn.execute(
            "INSERT INTO samples (local_path, filename, sample_type, audio_key, key_quality, bpm, duration_ms)
             VALUES (?, ?, ?, ?, ?, ?, ?)",
            params![
                local_path,
                filename,
                sample_type,
                audio_key,
                key_quality,
                bpm,
                duration_ms
            ],
        )?;
        Ok(conn.last_insert_rowid())
    }

    /// Fill empty `key_quality` for a Splice hash. Does not overwrite a set value.
    pub fn fill_empty_key_quality_for_hash(
        &self,
        splice_file_hash: &str,
        key_quality: &str,
    ) -> AppResult<()> {
        let conn = self.connect()?;
        conn.execute(
            "UPDATE samples SET key_quality = ?
             WHERE splice_file_hash = ?
               AND (key_quality IS NULL OR key_quality = '')",
            params![key_quality, splice_file_hash],
        )?;
        Ok(())
    }

    pub fn store_embedding_blob(
        &self,
        sample_id: i64,
        model_id: &str,
        vector: &[f32],
    ) -> AppResult<()> {
        let mut blob = Vec::with_capacity(vector.len() * 4);
        for v in vector {
            blob.extend_from_slice(&v.to_le_bytes());
        }
        let conn = self.connect()?;
        conn.execute(
            "INSERT INTO sample_embeddings (sample_id, model_id, vector)
             VALUES (?, ?, ?)
             ON CONFLICT(sample_id, model_id) DO UPDATE SET vector = excluded.vector",
            params![sample_id, model_id, blob],
        )?;
        Ok(())
    }

    pub fn store_pca_position(
        &self,
        sample_id: i64,
        model_id: &str,
        x: f64,
        y: f64,
        z: f64,
    ) -> AppResult<()> {
        let conn = self.connect()?;
        conn.execute(
            "UPDATE sample_embeddings SET pca_x = ?, pca_y = ?, pca_z = ?
             WHERE sample_id = ? AND model_id = ?",
            params![x, y, z, sample_id, model_id],
        )?;
        Ok(())
    }

    pub fn insert_inferred_tags(&self, sample_id: i64, tag_ids: &[String]) -> AppResult<()> {
        let conn = self.connect()?;
        for tag in tag_ids {
            conn.execute(
                "INSERT OR IGNORE INTO sample_tags (sample_id, tag) VALUES (?, ?)",
                params![sample_id, tag],
            )?;
            let known: Option<i64> = conn
                .query_row("SELECT 1 FROM tag_hierarchy WHERE id = ?", [tag], |r| {
                    r.get(0)
                })
                .optional()?;
            if known.is_some() {
                conn.execute(
                    "INSERT OR IGNORE INTO sample_canonical_tags (sample_id, hierarchy_tag_id, source)
                     VALUES (?, ?, 'inferred')",
                    params![sample_id, tag],
                )?;
            }
        }
        Ok(())
    }

    /// Stores the classifier's best-guess genre tag id (regardless of confidence
    /// threshold) for use as a last-resort color/edge fallback (see ADR 20).
    /// Never written to `sample_tags` / `sample_canonical_tags`, so it cannot
    /// leak into filtering.
    pub fn set_genre_guess(&self, sample_id: i64, tag_id: Option<&str>) -> AppResult<()> {
        let conn = self.connect()?;
        conn.execute(
            "UPDATE samples SET genre_guess = ? WHERE id = ?",
            params![tag_id, sample_id],
        )?;
        Ok(())
    }

    /// Samples that already have both an embedding and PCA coordinates.
    pub fn placed_sample_ids(&self, model_id: &str) -> AppResult<std::collections::HashSet<i64>> {
        let conn = self.connect()?;
        let mut stmt = conn.prepare(
            "SELECT sample_id FROM sample_embeddings
             WHERE model_id = ? AND pca_x IS NOT NULL",
        )?;
        let ids = stmt
            .query_map([model_id], |r| r.get(0))?
            .collect::<Result<_, _>>()?;
        Ok(ids)
    }

    pub fn count_embeddings(&self, model_id: &str) -> AppResult<usize> {
        let conn = self.connect()?;
        let c: i64 = conn.query_row(
            "SELECT COUNT(*) FROM sample_embeddings WHERE model_id = ?",
            [model_id],
            |r| r.get(0),
        )?;
        Ok(c as usize)
    }

    pub fn get_all_embedding_vectors(&self, model_id: &str) -> AppResult<HashMap<i64, Vec<f32>>> {
        let conn = self.connect()?;
        let mut stmt =
            conn.prepare("SELECT sample_id, vector FROM sample_embeddings WHERE model_id = ?")?;
        let rows = stmt.query_map([model_id], |r| {
            Ok((r.get::<_, i64>(0)?, r.get::<_, Vec<u8>>(1)?))
        })?;
        let mut out = HashMap::new();
        for row in rows {
            let (sid, blob) = row?;
            let dim = blob.len() / 4;
            out.insert(sid, bytes_to_f32(&blob, dim));
        }
        Ok(out)
    }

    pub fn add_session_samples(&self, session_id: i64, sample_ids: &[i64]) -> AppResult<()> {
        let conn = self.connect()?;
        for sid in sample_ids {
            conn.execute(
                "INSERT OR IGNORE INTO session_samples (session_id, sample_id) VALUES (?, ?)",
                params![session_id, sid],
            )?;
        }
        conn.execute(
            "UPDATE sessions SET sample_count = (SELECT COUNT(*) FROM session_samples WHERE session_id = ?) WHERE id = ?",
            params![session_id, session_id],
        )?;
        Ok(())
    }
}

fn bytes_to_f32(blob: &[u8], dim: usize) -> Vec<f32> {
    blob.chunks_exact(4)
        .take(dim)
        .map(|c| f32::from_le_bytes([c[0], c[1], c[2], c[3]]))
        .collect()
}

fn l2_norm(v: &[f32]) -> f64 {
    (v.iter().map(|x| (*x as f64) * (*x as f64)).sum::<f64>()).sqrt()
}

fn dot(a: &[f32], b: &[f32]) -> f64 {
    a.iter()
        .zip(b.iter())
        .map(|(x, y)| (*x as f64) * (*y as f64))
        .sum()
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn open_creates_schema() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("test.db");
        let db = Database::open(&path).unwrap();
        assert_eq!(db.count_samples().unwrap(), 0);
    }

    #[test]
    fn seeds_tag_hierarchy_on_first_open() {
        let dir = tempdir().unwrap();
        let db = Database::open(&dir.path().join("test.db")).unwrap();
        let conn = db.connect().unwrap();
        let count: i64 = conn
            .query_row("SELECT COUNT(*) FROM tag_hierarchy", [], |r| r.get(0))
            .unwrap();
        assert!(count > 50, "expected seeded hierarchy, got {count}");
    }

    #[test]
    fn insert_inferred_tags_tolerates_unknown_hierarchy_ids() {
        let dir = tempdir().unwrap();
        let db = Database::open(&dir.path().join("test.db")).unwrap();
        let id = db
            .insert_sample("/tmp/a.wav", "a.wav", "one_shot", None, None, None, None)
            .unwrap();
        db.insert_inferred_tags(id, &["not.in.seed".into(), "instrument.kick".into()])
            .unwrap();
    }

    #[test]
    fn genre_guess_round_trips_and_does_not_create_tags() {
        let dir = tempdir().unwrap();
        let db = Database::open(&dir.path().join("test.db")).unwrap();
        let id = db
            .insert_sample("/tmp/a.wav", "a.wav", "one_shot", None, None, None, None)
            .unwrap();

        db.set_genre_guess(id, Some("genre.trap")).unwrap();
        let sample = db.get_sample_by_id(id).unwrap().unwrap();
        assert_eq!(sample.genre_guess.as_deref(), Some("genre.trap"));
        assert!(
            sample.tags.is_empty(),
            "genre_guess must not be written to sample_tags"
        );
        assert!(
            !db.get_canonical_tags_by_sample().unwrap().contains_key(&id),
            "genre_guess must not be written to sample_canonical_tags"
        );

        db.set_genre_guess(id, None).unwrap();
        let sample = db.get_sample_by_id(id).unwrap().unwrap();
        assert_eq!(sample.genre_guess, None);
    }

    #[test]
    fn filename_backfill_sets_bm_minor_on_reopen() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("test.db");
        {
            let db = Database::open(&path).unwrap();
            db.insert_sample(
                "/tmp/loop_Bm.wav",
                "loop_Bm.wav",
                "loop",
                Some("b"),
                None,
                None,
                None,
            )
            .unwrap();
        }
        let db = Database::open(&path).unwrap();
        let row = db.get_sample_by_id(1).unwrap().unwrap();
        assert_eq!(row.audio_key.as_deref(), Some("b"));
        assert_eq!(row.key_quality.as_deref(), Some("minor"));
    }

    #[test]
    fn upsert_splice_sample_stores_key_quality() {
        let dir = tempdir().unwrap();
        let db = Database::open(&dir.path().join("test.db")).unwrap();
        let (id, inserted) = db
            .upsert_splice_sample(
                "hash1",
                "/tmp/loop_Bmin.wav",
                Some("loop_Bmin.wav"),
                Some("b"),
                Some("minor"),
                Some(120),
                Some(1000),
                "loop",
                Some("Pack"),
                Some("trap"),
                None,
                &[],
            )
            .unwrap();
        assert!(inserted);
        let row = db.get_sample_by_id(id).unwrap().unwrap();
        assert_eq!(row.key_quality.as_deref(), Some("minor"));
    }
}
