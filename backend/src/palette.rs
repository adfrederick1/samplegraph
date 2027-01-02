use crate::filter::{deepest_label_for_dimension, hierarchy_lookup};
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

fn get_instrument(
    sample: &SampleRow,
    canonical_tags: &[String],
    hierarchy: &[HierarchyNodeRecord],
) -> String {
    if !hierarchy.is_empty() {
        let by_id = hierarchy_lookup(hierarchy);
        if let Some(label) = deepest_label_for_dimension(canonical_tags, "instrument", &by_id) {
            return label;
        }
    }
    let tags = &palette_shared().instrument_tags;
    for t in &sample.tags {
        if tags.iter().any(|it| it == t) {
            return t.clone();
        }
    }
    "other".to_string()
}

fn genre_color_raw(
    sample: &SampleRow,
    canonical_tags: &[String],
    hierarchy: &[HierarchyNodeRecord],
) -> String {
    if let Some(pg) = sample.pack_genre.as_deref() {
        if !pg.is_empty() {
            return pg.to_lowercase();
        }
    }
    if !hierarchy.is_empty() {
        let by_id = hierarchy_lookup(hierarchy);
        if let Some(label) = deepest_label_for_dimension(canonical_tags, "genre", &by_id) {
            return label.to_lowercase();
        }
        // Last resort: the classifier's best guess, even below its confidence
        // threshold. Never stored as a filterable tag (see ADR 20).
        if let Some(guess_id) = sample.genre_guess.as_deref() {
            if let Some(node) = by_id.get(guess_id) {
                return node.label.to_lowercase();
            }
        }
    }
    "unknown".into()
}

fn label_for_node(
    sample: &SampleRow,
    canonical_tags: &[String],
    color_by: &str,
    hierarchy: &[HierarchyNodeRecord],
    selected_genre_ids: &[String],
) -> String {
    if color_by == "genre" {
        let raw = genre_color_raw(sample, canonical_tags, hierarchy);
        if !hierarchy.is_empty() {
            let level_map = build_genre_level_map(hierarchy, selected_genre_ids);
            return level_map.get(&raw).cloned().unwrap_or(raw);
        }
        return raw;
    }
    match color_by {
        "key" => {
            let pitch = sample.audio_key.as_deref().unwrap_or("none");
            let quality = sample.key_quality.as_deref().filter(|q| !q.is_empty());
            crate::key_parser::format_key_label(pitch, quality)
        }
        "type" => sample.sample_type.clone(),
        "pack" => sample.pack_name.clone().unwrap_or_else(|| "unknown".into()),
        "instrument" => get_instrument(sample, canonical_tags, hierarchy),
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
            let canon = node.canonical_tags.as_deref().unwrap_or(&[]);
            let label = label_for_node(s, canon, color_by, hierarchy, selected_genre_ids);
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
            let canon = node.canonical_tags.as_deref().unwrap_or(&[]);
            let label = label_for_node(s, canon, color_by, hierarchy, selected_genre_ids);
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

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::SampleRow;

    fn trap_hierarchy() -> Vec<HierarchyNodeRecord> {
        vec![
            HierarchyNodeRecord {
                id: "genre.hip_hop".into(),
                label: "Hip Hop".into(),
                parent_id: None,
                dimension: "genre".into(),
            },
            HierarchyNodeRecord {
                id: "genre.trap".into(),
                label: "Trap".into(),
                parent_id: Some("genre.hip_hop".into()),
                dimension: "genre".into(),
            },
            HierarchyNodeRecord {
                id: "instrument.drums".into(),
                label: "Drums / Percussion".into(),
                parent_id: None,
                dimension: "instrument".into(),
            },
            HierarchyNodeRecord {
                id: "instrument.kick".into(),
                label: "Kick".into(),
                parent_id: Some("instrument.drums".into()),
                dimension: "instrument".into(),
            },
        ]
    }

    fn sample_row(tags: Vec<String>, pack_genre: Option<&str>) -> SampleRow {
        SampleRow {
            id: 1,
            local_path: "/a.wav".into(),
            filename: Some("a.wav".into()),
            audio_key: None,
            key_quality: None,
            bpm: None,
            duration_ms: None,
            sample_type: "one_shot".into(),
            pack_name: None,
            pack_genre: pack_genre.map(|s| s.to_string()),
            genre_guess: None,
            tags,
        }
    }

    #[test]
    fn instrument_from_canonical_tag() {
        let h = trap_hierarchy();
        let s = sample_row(vec!["instrument.kick".into()], None);
        let canon = vec!["instrument.kick".into(), "instrument.drums".into()];
        assert_eq!(get_instrument(&s, &canon, &h), "Kick");
    }

    #[test]
    fn instrument_legacy_flat_word_fallback() {
        let s = sample_row(vec!["drums".into()], None);
        assert_eq!(get_instrument(&s, &[], &[]), "drums");
    }

    #[test]
    fn genre_from_canonical_when_no_pack_genre() {
        let h = trap_hierarchy();
        let s = sample_row(vec![], None);
        let canon = vec!["genre.trap".into()];
        let raw = genre_color_raw(&s, &canon, &h);
        assert_eq!(raw, "trap");
    }

    #[test]
    fn pack_genre_wins_over_canonical() {
        let h = trap_hierarchy();
        let s = sample_row(vec![], Some("house"));
        let canon = vec!["genre.trap".into()];
        assert_eq!(genre_color_raw(&s, &canon, &h), "house");
    }

    #[test]
    fn genre_guess_used_when_no_pack_genre_or_confident_tag() {
        let h = trap_hierarchy();
        let mut s = sample_row(vec![], None);
        s.genre_guess = Some("genre.trap".into());
        assert_eq!(genre_color_raw(&s, &[], &h), "trap");
    }

    #[test]
    fn confident_canonical_tag_wins_over_genre_guess() {
        let h = trap_hierarchy();
        let mut s = sample_row(vec![], None);
        s.genre_guess = Some("genre.hip_hop".into());
        let canon = vec!["genre.trap".into()];
        assert_eq!(genre_color_raw(&s, &canon, &h), "trap");
    }

    #[test]
    fn unknown_when_no_genre_signal_at_all() {
        let h = trap_hierarchy();
        let s = sample_row(vec![], None);
        assert_eq!(genre_color_raw(&s, &[], &h), "unknown");
    }
}
