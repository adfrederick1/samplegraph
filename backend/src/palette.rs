use crate::models::{HierarchyNodeRecord, SampleRow, SnapshotNode};
use serde::Deserialize;
use std::collections::HashMap;
use std::sync::OnceLock;

#[derive(Debug, Deserialize)]
struct PaletteShared {
    pastel: Vec<String>,
    #[serde(rename = "instrumentTags")]
    instrument_tags: Vec<String>,
}

fn palette_shared() -> &'static PaletteShared {
    static P: OnceLock<PaletteShared> = OnceLock::new();
    P.get_or_init(|| {
        serde_json::from_str(include_str!("../../shared/palette.json"))
            .expect("parse shared/palette.json")
    })
}

fn color_for_key(key: &str) -> String {
    let pastel = &palette_shared().pastel;
    let mut hash: u32 = 0;
    for c in key.chars() {
        hash = hash.wrapping_mul(31).wrapping_add(c as u32);
    }
    pastel[hash as usize % pastel.len()].clone()
}

fn get_instrument(sample: &SampleRow) -> String {
    let tags = &palette_shared().instrument_tags;
    for t in &sample.tags {
        if tags.iter().any(|it| it == t) {
            return t.clone();
        }
    }
    "other".to_string()
}

fn label_for_node(
    sample: &SampleRow,
    color_by: &str,
    hierarchy: &[HierarchyNodeRecord],
    selected_genre_ids: &[String],
) -> String {
    if color_by == "genre" && !hierarchy.is_empty() {
        let level_map = build_genre_level_map(hierarchy, selected_genre_ids);
        let raw = sample
            .pack_genre
            .as_deref()
            .unwrap_or("unknown")
            .to_lowercase();
        return level_map.get(&raw).cloned().unwrap_or(raw);
    }
    match color_by {
        "genre" => sample
            .pack_genre
            .clone()
            .unwrap_or_else(|| "unknown".into()),
        "key" => {
            let pitch = sample.audio_key.as_deref().unwrap_or("none");
            let quality = sample
                .key_quality
                .as_deref()
                .or(if pitch != "none" { Some("major") } else { None });
            crate::key_parser::format_key_label(pitch, quality)
        }
        "type" => sample.sample_type.clone(),
        "pack" => sample.pack_name.clone().unwrap_or_else(|| "unknown".into()),
        "instrument" => get_instrument(sample),
        _ => "unknown".into(),
    }
}

fn build_genre_level_map(
    hierarchy: &[HierarchyNodeRecord],
    selected_genre_ids: &[String],
) -> HashMap<String, String> {
    let genre_nodes: Vec<_> = hierarchy
        .iter()
        .filter(|n| n.dimension == "genre")
        .collect();
    let by_id: HashMap<_, _> = genre_nodes.iter().map(|n| (n.id.as_str(), *n)).collect();
    let has_genre_filter = selected_genre_ids
        .iter()
        .any(|id| by_id.contains_key(id.as_str()));
    let depth = if has_genre_filter { 1 } else { 0 };

    let mut result = HashMap::new();
    for gn in genre_nodes {
        let mut chain = vec![];
        let mut cur: Option<&HierarchyNodeRecord> = Some(gn);
        let mut seen = std::collections::HashSet::new();
        while let Some(node) = cur {
            if seen.contains(&node.id) {
                break;
            }
            seen.insert(node.id.clone());
            chain.push(node);
            cur = node
                .parent_id
                .as_deref()
                .and_then(|pid| by_id.get(pid).copied());
        }
        let idx = chain.len().saturating_sub(1 + depth);
        let label = chain.get(idx).map(|n| n.label.clone()).unwrap_or_default();
        result.insert(gn.label.to_lowercase(), label);
    }
    result
}

pub fn apply_node_colors(
    nodes: &mut [SnapshotNode],
    samples_by_id: &HashMap<i64, SampleRow>,
    color_by: &str,
    hierarchy: &[HierarchyNodeRecord],
    selected_genre_ids: &[String],
) {
    for node in nodes.iter_mut() {
        if let Some(s) = samples_by_id.get(&node.id) {
            let label = label_for_node(s, color_by, hierarchy, selected_genre_ids);
            node.color = color_for_key(&label);
        }
    }
}

pub fn build_legend(
    nodes: &[SnapshotNode],
    color_by: &str,
    samples_by_id: &HashMap<i64, SampleRow>,
    hierarchy: &[HierarchyNodeRecord],
    selected_genre_ids: &[String],
) -> Vec<crate::models::LegendEntry> {
    let mut seen: HashMap<String, String> = HashMap::new();
    for node in nodes {
        if let Some(s) = samples_by_id.get(&node.id) {
            let label = label_for_node(s, color_by, hierarchy, selected_genre_ids);
            seen.entry(label).or_insert_with(|| node.color.clone());
        }
    }
    let mut entries: Vec<_> = seen
        .into_iter()
        .map(|(label, color)| crate::models::LegendEntry { label, color })
        .collect();
    entries.sort_by(|a, b| a.label.cmp(&b.label));
    entries
}