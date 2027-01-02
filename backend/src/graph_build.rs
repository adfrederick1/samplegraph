use crate::filter::{deepest_label_for_dimension, hierarchy_lookup};
use crate::key_parser::key_group_id;
use crate::models::{HierarchyNodeRecord, SampleRow, SnapshotLink, SnapshotNode};
use std::collections::{HashMap, HashSet};

const MAX_FULL_CLIQUE: usize = 32;
const SPARSE_CAP: usize = 140;
const SPARSE_EDGES_PER_NODE: usize = 3;
const BPM_TOLERANCE: i64 = 5;

struct EdgeBuilder {
    id_set: HashSet<i64>,
    edge_map: HashMap<(i64, i64), SnapshotLink>,
}

impl EdgeBuilder {
    fn new(id_set: HashSet<i64>) -> Self {
        Self {
            id_set,
            edge_map: HashMap::new(),
        }
    }

    fn add_edge(&mut self, a: i64, b: i64, reason: &str) {
        if a == b || !self.id_set.contains(&a) || !self.id_set.contains(&b) {
            return;
        }
        let (lo, hi) = if a < b { (a, b) } else { (b, a) };
        match self.edge_map.get_mut(&(lo, hi)) {
            Some(existing) => {
                if !existing.reasons.iter().any(|r| r == reason) {
                    existing.reasons.push(reason.into());
                    existing.strength += 1;
                }
            }
            None => {
                self.edge_map.insert(
                    (lo, hi),
                    SnapshotLink {
                        source: lo,
                        target: hi,
                        reasons: vec![reason.into()],
                        strength: 1,
                    },
                );
            }
        }
    }

    fn connect_group(&mut self, ids: &[i64], reason: &str) {
        let n = ids.len();
        if n < 2 {
            return;
        }
        if n <= MAX_FULL_CLIQUE {
            for i in 0..n {
                for j in (i + 1)..n {
                    self.add_edge(ids[i], ids[j], reason);
                }
            }
            return;
        }
        let nc = n.min(SPARSE_CAP);
        let capped = &ids[..nc];
        for i in 0..nc {
            for k in 1..=SPARSE_EDGES_PER_NODE {
                let j = (i * 7 + k * 11) % nc;
                if i != j {
                    self.add_edge(capped[i], capped[j], reason);
                }
            }
        }
    }

    fn into_links(self) -> Vec<SnapshotLink> {
        self.edge_map.into_values().collect()
    }
}

/// Resolves a sample's display genre and grouping key via the same fallback
/// chain used for color-by-genre: explicit Splice `pack_genre`, then the most
/// specific confident canonical genre tag, then the classifier's best guess
/// regardless of threshold (see ADR 20). Lowercased throughout so two samples
/// of the same genre group together no matter which tier resolved them --
/// `pack_genre` is typically already lowercase, but canonical/best-guess
/// labels come from `tag_hierarchy.label`, which is Title Case.
fn genre_group_key(
    sample: &SampleRow,
    canonical: &[String],
    genre_by_id: &HashMap<&str, &HierarchyNodeRecord>,
) -> Option<String> {
    if let Some(pg) = sample.pack_genre.as_deref() {
        if !pg.is_empty() {
            return Some(pg.to_lowercase());
        }
    }
    if let Some(label) = deepest_label_for_dimension(canonical, "genre", genre_by_id) {
        return Some(label.to_lowercase());
    }
    sample
        .genre_guess
        .as_deref()
        .and_then(|id| genre_by_id.get(id))
        .map(|n| n.label.to_lowercase())
}

pub fn build_graph(
    samples: &[SampleRow],
    edge_types: &[String],
    canonical: &HashMap<i64, Vec<String>>,
    hierarchy: &[HierarchyNodeRecord],
) -> (Vec<SnapshotNode>, Vec<SnapshotLink>) {
    let mut active: Vec<&str> = edge_types
        .iter()
        .map(|s| s.as_str())
        .filter(|t| matches!(*t, "genre" | "key" | "bpm" | "pack" | "tag"))
        .collect();
    if active.is_empty() {
        active = vec!["genre", "key"];
    }

    let genre_by_id = hierarchy_lookup(hierarchy);
    let nodes: Vec<SnapshotNode> = samples
        .iter()
        .map(|s| {
            let canon = canonical.get(&s.id).map(|v| v.as_slice()).unwrap_or(&[]);
            let genre = genre_group_key(s, canon, &genre_by_id).unwrap_or_else(|| "unknown".into());
            SnapshotNode {
                id: s.id,
                name: display_name(s),
                key: s.audio_key.clone().unwrap_or_default(),
                key_quality: s.key_quality.clone(),
                bpm: s.bpm.unwrap_or(0),
                r#type: s.sample_type.clone(),
                genre,
                pack: s.pack_name.clone().unwrap_or_else(|| "unknown".into()),
                tags: s.tags.clone(),
                canonical_tags: None,
                genre_guess: s.genre_guess.clone(),
                path: s.local_path.clone(),
                color: "#888888".into(),
                x: 0.0,
                y: 0.0,
                z: 0.0,
                fx: None,
                fy: None,
                fz: None,
                duration_ms: s.duration_ms,
            }
        })
        .collect();

    let id_set: HashSet<i64> = samples.iter().map(|s| s.id).collect();
    let mut builder = EdgeBuilder::new(id_set);

    for edge_type in active {
        match edge_type {
            "genre" => {
                let mut by: HashMap<String, Vec<i64>> = HashMap::new();
                for s in samples {
                    let canon = canonical.get(&s.id).map(|v| v.as_slice()).unwrap_or(&[]);
                    if let Some(key) = genre_group_key(s, canon, &genre_by_id) {
                        by.entry(key).or_default().push(s.id);
                    }
                }
                for ids in by.into_values() {
                    builder.connect_group(&ids, "genre");
                }
            }
            "key" => {
                let mut by: HashMap<String, Vec<i64>> = HashMap::new();
                for s in samples {
                    let group = key_group_id(s);
                    if !group.is_empty() {
                        by.entry(group).or_default().push(s.id);
                    }
                }
                for ids in by.into_values() {
                    builder.connect_group(&ids, "key");
                }
            }
            "pack" => {
                let mut by: HashMap<String, Vec<i64>> = HashMap::new();
                for s in samples {
                    if let Some(p) = &s.pack_name {
                        by.entry(p.clone()).or_default().push(s.id);
                    }
                }
                for ids in by.into_values() {
                    for i in 0..ids.len() {
                        for j in (i + 1)..ids.len().min(i + 4) {
                            builder.add_edge(ids[i], ids[j], "pack");
                        }
                    }
                }
            }
            "bpm" => {
                let mut with_bpm: Vec<&SampleRow> =
                    samples.iter().filter(|s| s.bpm.unwrap_or(0) > 0).collect();
                with_bpm.sort_by_key(|s| s.bpm);
                for (i, s1) in with_bpm.iter().enumerate() {
                    let b1 = s1.bpm.unwrap_or(0);
                    for s2 in with_bpm.iter().skip(i + 1) {
                        let b2 = s2.bpm.unwrap_or(0);
                        if b2 - b1 > BPM_TOLERANCE {
                            break;
                        }
                        builder.add_edge(s1.id, s2.id, "bpm");
                    }
                }
            }
            "tag" => {
                let mut by: HashMap<String, Vec<i64>> = HashMap::new();
                for s in samples {
                    for t in &s.tags {
                        by.entry(t.clone()).or_default().push(s.id);
                    }
                }
                for ids in by.into_values() {
                    if ids.len() < 2 || ids.len() > 80 {
                        continue;
                    }
                    for i in 0..ids.len() {
                        for j in (i + 1)..ids.len().min(i + 3) {
                            builder.add_edge(ids[i], ids[j], "tag");
                        }
                    }
                }
            }
            _ => {}
        }
    }

    let links = builder.into_links();
    (nodes, links)
}

fn display_name(s: &SampleRow) -> String {
    if let Some(f) = &s.filename {
        if !f.is_empty() {
            return f.clone();
        }
    }
    s.local_path
        .rsplit('/')
        .next()
        .unwrap_or(&s.local_path)
        .to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample(id: i64, genre: &str, key: &str, bpm: i64, pack: &str) -> SampleRow {
        SampleRow {
            id,
            local_path: format!("/a/{id}.wav"),
            filename: Some(format!("{id}.wav")),
            audio_key: Some(key.into()),
            key_quality: None,
            bpm: Some(bpm),
            duration_ms: None,
            sample_type: "loop".into(),
            pack_name: Some(pack.into()),
            pack_genre: Some(genre.into()),
            genre_guess: None,
            tags: vec!["drums".into()],
        }
    }

    #[test]
    fn genre_edges_one_clique_pair() {
        let samples = vec![
            sample(1, "trap", "c", 120, "p1"),
            sample(2, "trap", "c", 120, "p1"),
            sample(3, "house", "c", 120, "p1"),
        ];
        let (nodes, links) = build_graph(&samples, &["genre".into()], &HashMap::new(), &[]);
        assert_eq!(nodes.len(), 3);
        assert_eq!(links.len(), 1);
        assert!(links[0].reasons.iter().any(|r| r == "genre"));
    }

    #[test]
    fn key_edges_respect_quality() {
        let mut a = sample(1, "trap", "c", 120, "p1");
        a.key_quality = Some("major".into());
        let mut b = sample(2, "trap", "c", 120, "p1");
        b.key_quality = Some("major".into());
        let mut c = sample(3, "trap", "c", 120, "p1");
        c.key_quality = Some("minor".into());
        let (_, links) = build_graph(&[a, b, c], &["key".into()], &HashMap::new(), &[]);
        assert_eq!(links.len(), 1);
        assert_eq!(links[0].source, 1);
        assert_eq!(links[0].target, 2);
    }

    #[test]
    fn unspecified_key_does_not_edge_with_major() {
        let a = sample(1, "trap", "c", 120, "p1");
        let mut b = sample(2, "trap", "c", 120, "p1");
        b.key_quality = Some("major".into());
        let (_, links) = build_graph(&[a, b], &["key".into()], &HashMap::new(), &[]);
        assert!(links.is_empty());
    }

    #[test]
    fn genre_edges_from_canonical_tags_without_pack_genre() {
        let mut a = sample(1, "unknown", "c", 120, "p1");
        a.pack_genre = None;
        let mut b = sample(2, "unknown", "c", 120, "p1");
        b.pack_genre = None;
        let hierarchy = vec![
            HierarchyNodeRecord {
                id: "genre.trap".into(),
                label: "Trap".into(),
                parent_id: Some("genre.hip_hop".into()),
                dimension: "genre".into(),
            },
            HierarchyNodeRecord {
                id: "genre.hip_hop".into(),
                label: "Hip Hop".into(),
                parent_id: None,
                dimension: "genre".into(),
            },
        ];
        let mut canonical = HashMap::new();
        canonical.insert(1, vec!["genre.trap".into()]);
        canonical.insert(2, vec!["genre.trap".into()]);
        let (_, links) = build_graph(&[a, b], &["genre".into()], &canonical, &hierarchy);
        assert_eq!(links.len(), 1);
        assert!(links[0].reasons.iter().any(|r| r == "genre"));
    }

    #[test]
    fn genre_edges_from_best_guess_when_no_other_signal() {
        let mut a = sample(1, "unknown", "c", 120, "p1");
        a.pack_genre = None;
        a.genre_guess = Some("genre.trap".into());
        let mut b = sample(2, "unknown", "c", 120, "p1");
        b.pack_genre = None;
        b.genre_guess = Some("genre.trap".into());
        let hierarchy = vec![HierarchyNodeRecord {
            id: "genre.trap".into(),
            label: "Trap".into(),
            parent_id: None,
            dimension: "genre".into(),
        }];
        let (nodes, links) = build_graph(&[a, b], &["genre".into()], &HashMap::new(), &hierarchy);
        assert_eq!(nodes[0].genre, "trap");
        assert_eq!(links.len(), 1);
        assert!(links[0].reasons.iter().any(|r| r == "genre"));
    }

    #[test]
    fn genre_guess_does_not_connect_samples_with_no_guess() {
        let mut a = sample(1, "unknown", "c", 120, "p1");
        a.pack_genre = None;
        a.genre_guess = Some("genre.trap".into());
        let mut b = sample(2, "unknown", "c", 120, "p1");
        b.pack_genre = None;
        b.genre_guess = None;
        let hierarchy = vec![HierarchyNodeRecord {
            id: "genre.trap".into(),
            label: "Trap".into(),
            parent_id: None,
            dimension: "genre".into(),
        }];
        let (nodes, links) = build_graph(&[a, b], &["genre".into()], &HashMap::new(), &hierarchy);
        assert_eq!(nodes[0].genre, "trap");
        assert_eq!(nodes[1].genre, "unknown");
        assert!(links.is_empty());
    }

    #[test]
    fn pack_genre_and_canonical_label_group_together_despite_case_difference() {
        // Splice pack_genre is lowercase ("trap"); the hierarchy label for the
        // same genre is Title Case ("Trap"). Both must resolve to the same
        // grouping key or cross-origin samples of the same genre won't edge.
        let mut a = sample(1, "trap", "c", 120, "p1");
        a.pack_genre = Some("trap".into());
        let mut b = sample(2, "unknown", "c", 120, "p1");
        b.pack_genre = None;
        let hierarchy = vec![HierarchyNodeRecord {
            id: "genre.trap".into(),
            label: "Trap".into(),
            parent_id: None,
            dimension: "genre".into(),
        }];
        let mut canonical = HashMap::new();
        canonical.insert(2, vec!["genre.trap".into()]);
        let (nodes, links) = build_graph(&[a, b], &["genre".into()], &canonical, &hierarchy);
        assert_eq!(nodes[0].genre, nodes[1].genre);
        assert_eq!(links.len(), 1);
    }

    #[test]
    fn bpm_edges_within_tolerance() {
        let samples = vec![
            sample(1, "trap", "c", 120, "p1"),
            sample(2, "trap", "c", 124, "p1"),
            sample(3, "trap", "c", 140, "p1"),
        ];
        let (_, links) = build_graph(&samples, &["bpm".into()], &HashMap::new(), &[]);
        assert_eq!(links.len(), 1);
        assert_eq!(links[0].source, 1);
        assert_eq!(links[0].target, 2);
    }
}

pub fn compute_edge_radius(link_count: usize, node_count: usize) -> f64 {
    if node_count == 0 {
        return 0.15;
    }
    let max_edges = (node_count * (node_count.saturating_sub(1))) / 2;
    let density = if max_edges == 0 {
        0.0
    } else {
        link_count as f64 / max_edges as f64
    };
    if density > 0.1 {
        0.08
    } else if density > 0.01 {
        0.12
    } else {
        0.18
    }
}
