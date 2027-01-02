use crate::models::SnapshotNode;
use rand::Rng;
use rand::SeedableRng;
use std::collections::HashMap;

const ITERATIONS: usize = 90;
const REPULSION: f64 = 120.0;
const ATTRACTION: f64 = 0.002;
const SEED: u64 = 42;

/// Naive O(n^2) force layout. Currently unused -- D3 runs the simulation in
/// the browser for better quality. Kept for offline/batch use.
#[allow(dead_code)]
pub fn run_force_layout(nodes: &mut [SnapshotNode], links: &[(i64, i64)]) {
    let mut rng = rand::rngs::StdRng::seed_from_u64(SEED);
    let n = nodes.len();
    if n == 0 {
        return;
    }
    let id_to_idx: HashMap<i64, usize> = nodes
        .iter()
        .enumerate()
        .map(|(i, node)| (node.id, i))
        .collect();
    for node in nodes.iter_mut() {
        node.x = rng.gen_range(-100.0..100.0);
        node.y = rng.gen_range(-100.0..100.0);
        node.z = rng.gen_range(-100.0..100.0);
        node.fx = None;
        node.fy = None;
        node.fz = None;
    }
    for _ in 0..ITERATIONS {
        let positions: Vec<[f64; 3]> = nodes.iter().map(|n| [n.x, n.y, n.z]).collect();
        let mut forces = vec![[0.0f64; 3]; n];
        for i in 0..n {
            for j in (i + 1)..n {
                let dx = positions[i][0] - positions[j][0];
                let dy = positions[i][1] - positions[j][1];
                let dz = positions[i][2] - positions[j][2];
                let dist = (dx * dx + dy * dy + dz * dz).sqrt().max(1.0);
                let f = REPULSION / (dist * dist);
                forces[i][0] += (dx / dist) * f;
                forces[i][1] += (dy / dist) * f;
                forces[i][2] += (dz / dist) * f;
                forces[j][0] -= (dx / dist) * f;
                forces[j][1] -= (dy / dist) * f;
                forces[j][2] -= (dz / dist) * f;
            }
        }
        for &(a, b) in links {
            let (Some(&ia), Some(&ib)) = (id_to_idx.get(&a), id_to_idx.get(&b)) else {
                continue;
            };
            let dx = positions[ib][0] - positions[ia][0];
            let dy = positions[ib][1] - positions[ia][1];
            let dz = positions[ib][2] - positions[ia][2];
            let dist = (dx * dx + dy * dy + dz * dz).sqrt().max(0.01);
            let f = dist * ATTRACTION;
            forces[ia][0] += (dx / dist) * f;
            forces[ia][1] += (dy / dist) * f;
            forces[ia][2] += (dz / dist) * f;
            forces[ib][0] -= (dx / dist) * f;
            forces[ib][1] -= (dy / dist) * f;
            forces[ib][2] -= (dz / dist) * f;
        }
        for (i, node) in nodes.iter_mut().enumerate() {
            node.x += forces[i][0];
            node.y += forces[i][1];
            node.z += forces[i][2];
        }
    }
}

pub fn apply_projection_positions(
    nodes: &mut [SnapshotNode],
    positions: &HashMap<i64, [f64; 3]>,
    scale: f64,
) {
    for node in nodes.iter_mut() {
        if let Some(p) = positions.get(&node.id) {
            node.fx = Some(p[0] * scale);
            node.fy = Some(p[1] * scale);
            node.fz = Some(p[2] * scale);
            node.x = node.fx.unwrap();
            node.y = node.fy.unwrap();
            node.z = node.fz.unwrap();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::SnapshotNode;

    #[test]
    fn layout_is_deterministic() {
        let mut nodes = vec![
            SnapshotNode {
                id: 1,
                name: "a".into(),
                key: String::new(),
                key_quality: None,
                bpm: 0,
                r#type: "loop".into(),
                genre: "trap".into(),
                pack: "p".into(),
                tags: vec![],
                canonical_tags: None,
                genre_guess: None,
                path: "/a".into(),
                color: "#000".into(),
                x: 0.0,
                y: 0.0,
                z: 0.0,
                fx: None,
                fy: None,
                fz: None,
                duration_ms: None,
            },
            SnapshotNode {
                id: 2,
                name: "b".into(),
                key: String::new(),
                key_quality: None,
                bpm: 0,
                r#type: "loop".into(),
                genre: "trap".into(),
                pack: "p".into(),
                tags: vec![],
                canonical_tags: None,
                genre_guess: None,
                path: "/b".into(),
                color: "#000".into(),
                x: 0.0,
                y: 0.0,
                z: 0.0,
                fx: None,
                fy: None,
                fz: None,
                duration_ms: None,
            },
        ];
        run_force_layout(&mut nodes, &[(1, 2)]);
        let x1 = nodes[0].x;
        run_force_layout(&mut nodes, &[(1, 2)]);
        assert!((nodes[0].x - x1).abs() < 1e-9);
    }
}
