use crate::key_parser::key_group_id;
use crate::models::{GraphFilters, MetadataFilter, SampleRow, SnapshotLink, SnapshotNode};
use std::collections::{HashMap, HashSet};

pub fn filter_graph(
    nodes: Vec<SnapshotNode>,
    links: Vec<SnapshotLink>,
    samples: &[SampleRow],
    canonical: &HashMap<i64, Vec<String>>,
    filters: &GraphFilters,
    children_map: &HashMap<String, Vec<String>>,
) -> (Vec<SnapshotNode>, Vec<SnapshotLink>) {
    let sample_by_id: HashMap<i64, &SampleRow> = samples.iter().map(|s| (s.id, s)).collect();
    let hierarchy_expanded = if !filters.hierarchy_tag_ids.is_empty() {
        expand_hierarchy_selection(&filters.hierarchy_tag_ids, children_map)
    } else {
        HashSet::new()
    };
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
    let bpm_filter_active =
        filters.bpm_min > crate::config::bpm_min() || filters.bpm_max < crate::config::bpm_max();

    let mut visible: HashSet<i64> = HashSet::new();
    for node in &nodes {
        let sid = node.id;
        let sample = match sample_by_id.get(&sid) {
            Some(s) => *s,
            None => continue,
        };

        if !hierarchy_expanded.is_empty() {
            let canon = canonical.get(&sid).map(|v| v.as_slice()).unwrap_or(&[]);
            if !canon.iter().any(|t| hierarchy_expanded.contains(t)) {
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

        if !search.is_empty() {
            let hay = [node.name.as_str(), node.pack.as_str(), node.genre.as_str()]
                .into_iter()
                .chain(node.tags.iter().map(String::as_str))
                .collect::<Vec<_>>()
                .join(" ")
                .to_lowercase();
            if !hay.contains(&search) {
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

pub fn children_map_from_hierarchy(
    nodes: &[crate::models::HierarchyNodeRecord],
) -> HashMap<String, Vec<String>> {
    let mut map: HashMap<String, Vec<String>> = HashMap::new();
    for n in nodes {
        if let Some(ref pid) = n.parent_id {
            map.entry(pid.clone()).or_default().push(n.id.clone());
        }
    }
    map
}
