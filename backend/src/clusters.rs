use crate::models::{ClusterLabel, SnapshotLink, SnapshotNode};
use std::collections::HashMap;

struct UnionFind {
    parent: HashMap<i64, i64>,
}

fn title_case(s: &str) -> String {
    s.split_whitespace()
        .map(|word| {
            let upper = word.to_uppercase();
            if matches!(upper.as_str(), "EDM" | "RNB" | "BPM" | "DJ" | "FX") {
                return upper;
            }
            let mut chars = word.chars();
            match chars.next() {
                Some(c) => c.to_uppercase().to_string() + &chars.as_str().to_lowercase(),
                None => String::new(),
            }
        })
        .collect::<Vec<_>>()
        .join(" ")
}

impl UnionFind {
    fn find(&mut self, x: i64) -> i64 {
        self.parent.entry(x).or_insert(x);
        let mut root = x;
        while self.parent[&root] != root {
            root = self.parent[&root];
        }
        let mut cur = x;
        while cur != root {
            let next = self.parent[&cur];
            self.parent.insert(cur, root);
            cur = next;
        }
        root
    }

    fn union(&mut self, a: i64, b: i64) {
        let ra = self.find(a);
        let rb = self.find(b);
        if ra != rb {
            self.parent.insert(rb, ra);
        }
    }
}

pub fn compute_cluster_labels(
    nodes: &[SnapshotNode],
    links: &[SnapshotLink],
    min_size: usize,
) -> Vec<ClusterLabel> {
    let mut uf = UnionFind {
        parent: HashMap::new(),
    };
    for n in nodes {
        uf.find(n.id);
    }
    for l in links {
        uf.union(l.source, l.target);
    }
    let mut components: HashMap<i64, Vec<i64>> = HashMap::new();
    for n in nodes {
        let root = uf.find(n.id);
        components.entry(root).or_default().push(n.id);
    }
    let node_by_id: HashMap<i64, &SnapshotNode> = nodes.iter().map(|n| (n.id, n)).collect();
    let mut labels = vec![];
    let mut label_id = 0i64;
    for ids in components.into_values() {
        if ids.len() < min_size {
            continue;
        }
        let mut genre_counts: HashMap<String, usize> = HashMap::new();
        let mut key_label_counts: HashMap<String, usize> = HashMap::new();
        let mut pack_counts: HashMap<String, usize> = HashMap::new();
        let mut tag_counts: HashMap<String, usize> = HashMap::new();
        for id in &ids {
            if let Some(n) = node_by_id.get(id) {
                if !n.genre.is_empty() {
                    *genre_counts.entry(n.genre.clone()).or_default() += 1;
                }
                if !n.key.is_empty() {
                    let quality = n.key_quality.as_deref()
                        .or(Some("major"));
                    let label = crate::key_parser::format_key_label(&n.key, quality);
                    *key_label_counts.entry(label).or_default() += 1;
                }
                if !n.pack.is_empty() {
                    *pack_counts.entry(n.pack.clone()).or_default() += 1;
                }
                for t in &n.tags {
                    *tag_counts.entry(t.clone()).or_default() += 1;
                }
            }
        }
        let total = ids.len() as f64;
        let mut best_label = String::new();
        let mut best_ratio = 0.0;
        for (g, c) in &genre_counts {
            let ratio = *c as f64 / total;
            if ratio > best_ratio {
                best_ratio = ratio;
                best_label = g.clone();
            }
        }
        for (k, c) in &key_label_counts {
            let ratio = *c as f64 / total;
            if ratio > best_ratio && ratio > 0.5 {
                best_ratio = ratio;
                best_label = format!("Key: {k}");
            }
        }
        for (p, c) in &pack_counts {
            let ratio = *c as f64 / total;
            if ratio > best_ratio && ratio > 0.6 {
                best_ratio = ratio;
                best_label = p.clone();
            }
        }
        if best_label.is_empty() {
            best_label = format!("Cluster {label_id}");
        }
        labels.push(ClusterLabel {
            id: label_id,
            label: title_case(&best_label),
            node_ids: ids,
        });
        label_id += 1;
    }
    labels
}

#[cfg(test)]
mod tests {
    use super::title_case;

    #[test]
    fn title_case_genre_acronyms_and_words() {
        assert_eq!(title_case("edm"), "EDM");
        assert_eq!(title_case("hyperpop"), "Hyperpop");
        assert_eq!(title_case("tech house"), "Tech House");
    }
}
