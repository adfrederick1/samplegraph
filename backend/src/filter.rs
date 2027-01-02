use crate::key_parser::key_group_id;
use crate::models::{
    GraphFilters, HierarchyNodeRecord, MetadataFilter, SampleRow, SnapshotLink, SnapshotNode,
};
use std::collections::{HashMap, HashSet};
use std::path::Path;

pub fn filter_graph(
    nodes: Vec<SnapshotNode>,
    links: Vec<SnapshotLink>,
    samples: &[SampleRow],
    canonical: &HashMap<i64, Vec<String>>,
    filters: &GraphFilters,
    children_map: &HashMap<String, Vec<String>>,
    hierarchy: &[HierarchyNodeRecord],
) -> (Vec<SnapshotNode>, Vec<SnapshotLink>) {
    let sample_by_id: HashMap<i64, &SampleRow> = samples.iter().map(|s| (s.id, s)).collect();
    let id_to_dimension: HashMap<String, String> = hierarchy
        .iter()
        .map(|n| (n.id.clone(), n.dimension.clone()))
        .collect();
    let key_set: Option<HashSet<_>> = if filters.keys.is_empty() {
        None
    } else {
        Some(filters.keys.iter().cloned().collect())
    };
    let type_set: Option<HashSet<_>> = if filters.types.is_empty() {
        None
    } else {
        Some(filters.types.iter().cloned().collect())
    };

    let search = filters.search.trim().to_lowercase();
    let search_tokens: Vec<&str> = if search.is_empty() {
        vec![]
    } else {
        search.split_whitespace().collect()
    };
    let bpm_filter_active =
        filters.bpm_min > crate::config::bpm_min() || filters.bpm_max < crate::config::bpm_max();

    let mut visible: HashSet<i64> = HashSet::new();
    for node in &nodes {
        let sid = node.id;
        let sample = match sample_by_id.get(&sid) {
            Some(s) => *s,
            None => continue,
        };

        if !filters.hierarchy_tag_ids.is_empty() {
            let canon = canonical.get(&sid).map(|v| v.as_slice()).unwrap_or(&[]);
            if !passes_hierarchy_filter(
                canon,
                &filters.hierarchy_tag_ids,
                &filters.hierarchy_filter_modes,
                &id_to_dimension,
                children_map,
            ) {
                continue;
            }
        }

        if let Some(ref keys) = key_set {
            let group = key_group_id(sample);
            let pitch = sample.audio_key.as_deref().unwrap_or("");
            if !keys.contains(&group) && !keys.contains(pitch) {
                continue;
            }
        }
        if let Some(ref types) = type_set {
            if !types.contains(&sample.sample_type) {
                continue;
            }
        }

        if bpm_filter_active {
            let bpm = sample.bpm.unwrap_or(0);
            if bpm <= 0 || bpm < filters.bpm_min || bpm > filters.bpm_max {
                continue;
            }
        }

        if !search_tokens.is_empty() {
            let hay = node_search_haystack(node);
            if !search_tokens.iter().all(|t| hay.contains(t)) {
                continue;
            }
        }

        let mut custom_pass = true;
        for f in &filters.custom {
            if !matches_custom(sample, f) {
                custom_pass = false;
                break;
            }
        }
        if !custom_pass {
            continue;
        }

        visible.insert(sid);
    }

    let out_nodes: Vec<SnapshotNode> = nodes
        .into_iter()
        .filter(|n| visible.contains(&n.id))
        .collect();
    let out_links: Vec<SnapshotLink> = links
        .into_iter()
        .filter(|l| visible.contains(&l.source) && visible.contains(&l.target))
        .collect();
    (out_nodes, out_links)
}

fn node_search_haystack(node: &SnapshotNode) -> String {
    let path_name = Path::new(&node.path)
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("");
    [
        node.name.as_str(),
        path_name,
        node.pack.as_str(),
        node.genre.as_str(),
    ]
    .into_iter()
    .chain(node.tags.iter().map(String::as_str))
    .collect::<Vec<_>>()
    .join(" ")
    .to_lowercase()
}

fn hierarchy_mode_for(modes: &HashMap<String, String>, dimension: &str) -> String {
    modes
        .get(dimension)
        .cloned()
        .unwrap_or_else(|| "any".to_string())
}

fn passes_hierarchy_filter(
    canonical: &[String],
    selected_ids: &[String],
    modes: &HashMap<String, String>,
    id_to_dimension: &HashMap<String, String>,
    children_map: &HashMap<String, Vec<String>>,
) -> bool {
    let mut by_dimension: HashMap<String, Vec<String>> = HashMap::new();
    for id in selected_ids {
        if let Some(dim) = id_to_dimension.get(id) {
            by_dimension
                .entry(dim.clone())
                .or_default()
                .push(id.clone());
        }
    }
    if by_dimension.is_empty() {
        let expanded = expand_hierarchy_selection(selected_ids, children_map);
        return canonical.iter().any(|t| expanded.contains(t));
    }

    for (dim, dim_selected) in &by_dimension {
        let mode = hierarchy_mode_for(modes, dim);
        match mode.as_str() {
            "all" => {
                for id in dim_selected {
                    let expanded =
                        expand_hierarchy_selection(std::slice::from_ref(id), children_map);
                    if !canonical.iter().any(|t| expanded.contains(t)) {
                        return false;
                    }
                }
            }
            "none" => {
                let expanded = expand_hierarchy_selection(dim_selected, children_map);
                if canonical.iter().any(|t| expanded.contains(t)) {
                    return false;
                }
            }
            _ => {
                let expanded = expand_hierarchy_selection(dim_selected, children_map);
                if !canonical.iter().any(|t| expanded.contains(t)) {
                    return false;
                }
            }
        }
    }
    true
}

fn matches_custom(sample: &SampleRow, f: &MetadataFilter) -> bool {
    let matches = match f.field.as_str() {
        "genre" => sample.pack_genre.as_deref().unwrap_or("unknown") == f.value,
        "key" => sample.audio_key.as_deref().unwrap_or("") == f.value,
        "type" => sample.sample_type == f.value,
        "pack" => sample.pack_name.as_deref().unwrap_or("unknown") == f.value,
        "tag" => sample.tags.iter().any(|t| t == &f.value),
        _ => true,
    };
    if f.mode == "is" {
        matches
    } else {
        !matches
    }
}

fn expand_hierarchy_selection(
    selected: &[String],
    children_map: &HashMap<String, Vec<String>>,
) -> HashSet<String> {
    let mut out: HashSet<String> = selected.iter().cloned().collect();
    let mut stack: Vec<String> = selected.to_vec();
    while let Some(id) = stack.pop() {
        if let Some(children) = children_map.get(&id) {
            for c in children {
                if out.insert(c.clone()) {
                    stack.push(c.clone());
                }
            }
        }
    }
    out
}

pub fn children_map_from_hierarchy(nodes: &[HierarchyNodeRecord]) -> HashMap<String, Vec<String>> {
    let mut map: HashMap<String, Vec<String>> = HashMap::new();
    for n in nodes {
        if let Some(ref pid) = n.parent_id {
            map.entry(pid.clone()).or_default().push(n.id.clone());
        }
    }
    map
}

pub fn hierarchy_lookup(hierarchy: &[HierarchyNodeRecord]) -> HashMap<&str, &HierarchyNodeRecord> {
    hierarchy.iter().map(|n| (n.id.as_str(), n)).collect()
}

fn hierarchy_depth(id: &str, by_id: &HashMap<&str, &HierarchyNodeRecord>) -> usize {
    let mut depth = 0usize;
    let mut cur = id;
    let mut seen = HashSet::new();
    while let Some(node) = by_id.get(cur) {
        if !seen.insert(node.id.as_str()) {
            break;
        }
        if node.parent_id.is_none() {
            return depth;
        }
        depth += 1;
        cur = node.parent_id.as_deref().unwrap_or("");
        if cur.is_empty() {
            break;
        }
    }
    depth
}

/// Most specific (deepest) hierarchy node's label for a dimension among canonical tag ids.
pub fn deepest_label_for_dimension(
    tag_ids: &[String],
    dimension: &str,
    by_id: &HashMap<&str, &HierarchyNodeRecord>,
) -> Option<String> {
    let mut best: Option<(usize, String)> = None;
    for tid in tag_ids {
        let Some(node) = by_id.get(tid.as_str()) else {
            continue;
        };
        if node.dimension != dimension {
            continue;
        }
        let depth = hierarchy_depth(tid, by_id);
        match &best {
            Some((d, _)) if *d >= depth => {}
            _ => best = Some((depth, node.label.clone())),
        }
    }
    best.map(|(_, label)| label)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::SnapshotLink;

    fn sample_row(id: i64, sample_type: &str) -> SampleRow {
        SampleRow {
            id,
            local_path: format!("/tmp/s{id}.wav"),
            filename: None,
            audio_key: None,
            key_quality: None,
            bpm: None,
            duration_ms: None,
            sample_type: sample_type.to_string(),
            pack_name: None,
            pack_genre: None,
            genre_guess: None,
            tags: vec![],
        }
    }

    fn node(id: i64, name: &str, pack: &str) -> SnapshotNode {
        SnapshotNode {
            id,
            name: name.to_string(),
            key: String::new(),
            key_quality: None,
            bpm: 0,
            r#type: "one_shot".into(),
            genre: "unknown".into(),
            pack: pack.to_string(),
            tags: vec![],
            canonical_tags: None,
            genre_guess: None,
            path: format!("/path/{name}.wav"),
            color: String::new(),
            x: 0.0,
            y: 0.0,
            z: 0.0,
            fx: None,
            fy: None,
            fz: None,
            duration_ms: None,
        }
    }

    #[test]
    fn search_matches_tokens_across_name_and_pack() {
        let nodes = vec![
            node(1, "kick_01", "Cymatics - Diamonds"),
            node(2, "snare", "Other Pack"),
        ];
        let samples = vec![sample_row(1, "one_shot"), sample_row(2, "one_shot")];
        let filters = GraphFilters {
            search: "Cymatics kick".into(),
            ..GraphFilters::default()
        };
        let (out, _) = filter_graph(
            nodes,
            vec![],
            &samples,
            &HashMap::new(),
            &filters,
            &HashMap::new(),
            &[],
        );
        assert_eq!(out.len(), 1);
        assert_eq!(out[0].id, 1);
    }

    #[test]
    fn hierarchy_mode_all_requires_every_selected_tag() {
        let hierarchy = vec![
            HierarchyNodeRecord {
                id: "t1".into(),
                label: "Drums".into(),
                parent_id: None,
                dimension: "instrument".into(),
            },
            HierarchyNodeRecord {
                id: "t2".into(),
                label: "Kick".into(),
                parent_id: Some("t1".into()),
                dimension: "instrument".into(),
            },
        ];
        let mut children_map = HashMap::new();
        children_map.insert("t1".into(), vec!["t2".into()]);

        let mut canon_both = HashMap::new();
        canon_both.insert(1, vec!["t1".into(), "t2".into()]);
        let mut canon_one = HashMap::new();
        canon_one.insert(2, vec!["t1".into()]);

        let nodes = vec![node(1, "a", "p"), node(2, "b", "p")];
        let samples = vec![sample_row(1, "one_shot"), sample_row(2, "one_shot")];
        let mut modes = HashMap::new();
        modes.insert("instrument".into(), "all".into());
        let filters = GraphFilters {
            hierarchy_tag_ids: vec!["t1".into(), "t2".into()],
            hierarchy_filter_modes: modes,
            ..GraphFilters::default()
        };
        let (out, _) = filter_graph(
            nodes,
            vec![],
            &samples,
            &canon_both,
            &filters,
            &children_map,
            &hierarchy,
        );
        assert_eq!(out.len(), 1);
        assert_eq!(out[0].id, 1);

        let nodes = vec![node(1, "a", "p"), node(2, "b", "p")];
        let (out, _) = filter_graph(
            nodes,
            vec![],
            &samples,
            &canon_one,
            &filters,
            &children_map,
            &hierarchy,
        );
        assert!(out.is_empty());
    }

    #[test]
    fn hierarchy_mode_none_excludes_matching_samples() {
        let hierarchy = vec![HierarchyNodeRecord {
            id: "g1".into(),
            label: "EDM".into(),
            parent_id: None,
            dimension: "genre".into(),
        }];
        let mut canon = HashMap::new();
        canon.insert(1, vec!["g1".into()]);
        canon.insert(2, vec!["other".into()]);

        let nodes = vec![node(1, "a", "p"), node(2, "b", "p")];
        let samples = vec![sample_row(1, "one_shot"), sample_row(2, "one_shot")];
        let mut modes = HashMap::new();
        modes.insert("genre".into(), "none".into());
        let filters = GraphFilters {
            hierarchy_tag_ids: vec!["g1".into()],
            hierarchy_filter_modes: modes,
            ..GraphFilters::default()
        };
        let (out, _) = filter_graph(
            nodes,
            vec![SnapshotLink {
                source: 1,
                target: 2,
                reasons: vec![],
                strength: 1,
            }],
            &samples,
            &canon,
            &filters,
            &HashMap::new(),
            &hierarchy,
        );
        assert_eq!(out.len(), 1);
        assert_eq!(out[0].id, 2);
    }

    fn keyed_sample(id: i64, pitch: &str, quality: Option<&str>) -> SampleRow {
        let mut s = sample_row(id, "loop");
        s.audio_key = Some(pitch.into());
        s.key_quality = quality.map(|q| q.to_string());
        s
    }

    fn keyed_node(id: i64, pitch: &str) -> SnapshotNode {
        let mut n = node(id, &format!("s{id}"), "p");
        n.key = pitch.into();
        n
    }

    #[test]
    fn parent_pitch_filter_includes_all_qualities() {
        let nodes = vec![
            keyed_node(1, "b"),
            keyed_node(2, "b"),
            keyed_node(3, "b"),
            keyed_node(4, "c"),
        ];
        let samples = vec![
            keyed_sample(1, "b", None),
            keyed_sample(2, "b", Some("major")),
            keyed_sample(3, "b", Some("minor")),
            keyed_sample(4, "c", Some("major")),
        ];
        let filters = GraphFilters {
            keys: vec!["b".into()],
            ..GraphFilters::default()
        };
        let (out, _) = filter_graph(
            nodes,
            vec![],
            &samples,
            &HashMap::new(),
            &filters,
            &HashMap::new(),
            &[],
        );
        let mut ids: Vec<i64> = out.iter().map(|n| n.id).collect();
        ids.sort();
        assert_eq!(ids, vec![1, 2, 3]);
    }

    #[test]
    fn major_key_filter_excludes_minor_and_unspecified() {
        let nodes = vec![keyed_node(1, "b"), keyed_node(2, "b"), keyed_node(3, "b")];
        let samples = vec![
            keyed_sample(1, "b", None),
            keyed_sample(2, "b", Some("major")),
            keyed_sample(3, "b", Some("minor")),
        ];
        let filters = GraphFilters {
            keys: vec!["b|major".into()],
            ..GraphFilters::default()
        };
        let (out, _) = filter_graph(
            nodes,
            vec![],
            &samples,
            &HashMap::new(),
            &filters,
            &HashMap::new(),
            &[],
        );
        assert_eq!(out.len(), 1);
        assert_eq!(out[0].id, 2);
    }
}
