use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GraphSnapshot {
    pub nodes: Vec<SnapshotNode>,
    pub links: Vec<SnapshotLink>,
    pub cluster_labels: Vec<ClusterLabel>,
    pub legend: Vec<LegendEntry>,
    pub selection: SelectionState,
    pub playing_id: Option<i64>,
    pub layout_mode: String,
    pub color_by: String,
    pub active_edges: HashMap<String, bool>,
    pub filters: GraphFilters,
    pub density_note: String,
    pub similar_neighbors: Vec<SimilarNeighbor>,
    pub info_node: Option<SnapshotNode>,
    pub hierarchy_nodes: Vec<HierarchyNodeRecord>,
    pub play_error: Option<String>,
    /// Monotonic counter that increments when graph structure changes.
    /// Color/selection changes reuse the same generation.
    pub graph_generation: u64,
    /// All key filter IDs from the full (unfiltered) sample set.
    pub available_keys: Vec<String>,
    /// All sample types from the full (unfiltered) sample set.
    pub available_types: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SnapshotNode {
    pub id: i64,
    pub name: String,
    pub key: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub key_quality: Option<String>,
    pub bpm: i64,
    pub r#type: String,
    pub genre: String,
    pub pack: String,
    pub tags: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub canonical_tags: Option<Vec<String>>,
    /// Classifier's best-guess genre tag id regardless of confidence threshold
    /// (see ADR 20). Only used as a last-resort color/edge fallback; never a
    /// filterable tag.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub genre_guess: Option<String>,
    pub path: String,
    pub color: String,
    pub x: f64,
    pub y: f64,
    pub z: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub fx: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub fy: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub fz: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub duration_ms: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SnapshotLink {
    pub source: i64,
    pub target: i64,
    pub reasons: Vec<String>,
    pub strength: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClusterLabel {
    pub id: i64,
    pub label: String,
    pub node_ids: Vec<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LegendEntry {
    pub label: String,
    pub color: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SelectionState {
    pub selected_id: Option<i64>,
    pub selected_ids: Vec<i64>,
    pub hovered_id: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SimilarNeighbor {
    pub id: i64,
    pub score: f64,
    pub name: String,
    pub genre: String,
    pub key: String,
    #[serde(rename = "type")]
    pub sample_type: String,
    pub bpm: i64,
    pub pack: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HierarchyNodeRecord {
    pub id: String,
    pub label: String,
    pub parent_id: Option<String>,
    pub dimension: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MetadataFilter {
    pub field: String,
    pub mode: String,
    pub value: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GraphFilters {
    pub search: String,
    pub keys: Vec<String>,
    pub types: Vec<String>,
    pub bpm_min: i64,
    pub bpm_max: i64,
    pub custom: Vec<MetadataFilter>,
    pub hierarchy_tag_ids: Vec<String>,
    /// Per-dimension hierarchy match mode: "any" (OR), "all" (AND), "none" (NOT). Omitted dimensions default to "any".
    #[serde(default)]
    pub hierarchy_filter_modes: std::collections::HashMap<String, String>,
    pub session_id: Option<i64>,
}

impl Default for GraphFilters {
    fn default() -> Self {
        Self {
            search: String::new(),
            keys: vec![],
            types: vec![],
            bpm_min: crate::config::bpm_min(),
            bpm_max: crate::config::bpm_max(),
            custom: vec![],
            hierarchy_tag_ids: vec![],
            hierarchy_filter_modes: std::collections::HashMap::new(),
            session_id: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClickNodeResult {
    pub action: String,
    pub playing_id: Option<i64>,
    pub paused: bool,
    pub play_error: Option<String>,
    pub selection: SelectionState,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaybackControlResult {
    pub playing_id: Option<i64>,
    pub paused: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GraphPreset {
    pub id: i64,
    pub name: String,
    pub config: serde_json::Value,
    pub is_default: bool,
}

#[derive(Debug, Clone)]
pub struct SampleRow {
    pub id: i64,
    pub local_path: String,
    pub filename: Option<String>,
    pub audio_key: Option<String>,
    pub key_quality: Option<String>,
    pub bpm: Option<i64>,
    pub duration_ms: Option<i64>,
    pub sample_type: String,
    pub pack_name: Option<String>,
    pub pack_genre: Option<String>,
    /// Classifier's best-guess genre tag id regardless of confidence threshold
    /// (see ADR 20). Only a fallback input for color/edge grouping.
    pub genre_guess: Option<String>,
    pub tags: Vec<String>,
}

#[derive(Debug, Clone, Default)]
pub struct ViewConfig {
    pub color_by: String,
    pub active_edges: HashMap<String, bool>,
    pub layout_mode: String,
    pub filters: GraphFilters,
}

impl ViewConfig {
    pub fn default_edges() -> HashMap<String, bool> {
        let mut m = HashMap::new();
        m.insert("genre".into(), true);
        m.insert("key".into(), true);
        m.insert("bpm".into(), false);
        m.insert("pack".into(), false);
        m.insert("tag".into(), false);
        m
    }
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq)]
pub struct PcaTransform {
    pub components: Vec<Vec<f64>>,
    pub mean: Vec<f64>,
    pub sample_count_at_fit: usize,
    pub scene_scale: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IngestResult {
    pub added_count: usize,
    pub errors: Vec<String>,
    pub snapshot: GraphSnapshot,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppStatus {
    pub sample_count: i64,
    pub is_first_run: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IngestProgressResponse {
    pub stage: String,
    pub files_total: usize,
    pub files_done: usize,
    pub stage_detail: String,
}

#[allow(dead_code)]
pub fn selection_set(ids: &[i64]) -> HashSet<i64> {
    ids.iter().copied().collect()
}
