use crate::config::db_path;
use crate::db::Database;
use crate::error::AppResult;
use crate::ingest;
use crate::models::{SelectionState, SimilarNeighbor, ViewConfig};
use crate::snapshot::{load_default_view, GraphCache};
use std::collections::HashMap;
use std::path::Path;
use std::sync::{Arc, Mutex as StdMutex};

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum IngestStage {
    Idle,
    Reading,
    Embedding,
    Classifying,
    Integrating,
    Done,
    Error,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IngestProgress {
    pub stage: IngestStage,
    pub files_total: usize,
    pub files_done: usize,
    pub stage_detail: String,
}

impl Default for IngestProgress {
    fn default() -> Self {
        Self {
            stage: IngestStage::Idle,
            files_total: 0,
            files_done: 0,
            stage_detail: String::new(),
        }
    }
}

pub struct AppState {
    pub db: Database,
    pub selection: SelectionState,
    pub view: ViewConfig,
    pub similar_neighbors: Vec<SimilarNeighbor>,
    pub play_error: Option<String>,
    pub session_id: Option<i64>,
    pub graph_cache: Option<GraphCache>,
    /// Monotonic counter incremented each time graph structure is rebuilt.
    pub graph_generation: u64,
    pub waveform_cache: HashMap<i64, Vec<f32>>,
    pub lufs_cache: HashMap<i64, f64>,
    pub ingest_progress: Arc<StdMutex<IngestProgress>>,
}

impl AppState {
    pub fn new() -> AppResult<Self> {
        let path = db_path();
        let db = Database::open(&path)?;
        if let Err(e) = crate::splice::backfill_key_quality_from_splice(&db) {
            log::warn!("Splice key-quality backfill skipped: {}", e.0);
        }
        if db.count_samples()? == 0 {
            log::info!("SampleGraph database is empty; run ML/ingest tooling to populate data");
        } else if let Ok(fp) = std::env::var("SAMPLEGRAPH_SPLICE_FINGERPRINT") {
            if ingest::needs_sync(&db, &fp)? {
                log::warn!("Splice catalog fingerprint changed; re-sync recommended");
            }
        }
        let view = load_default_view(&db)?;
        Ok(Self {
            db,
            selection: SelectionState::default(),
            view,
            similar_neighbors: vec![],
            play_error: None,
            session_id: None,
            graph_cache: None,
            graph_generation: 0,
            waveform_cache: HashMap::new(),
            lufs_cache: HashMap::new(),
            ingest_progress: Arc::new(StdMutex::new(IngestProgress::default())),
        })
    }

    pub fn play_sample(&mut self, id: i64, path: &Path) -> AppResult<()> {
        let target = crate::audio::ensure_target_lufs(&self.db)?;
        crate::audio::play_file(id, path, target, &mut self.lufs_cache)
    }
}
