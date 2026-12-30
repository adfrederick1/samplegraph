use crate::db::Database;
use crate::error::{AppError, AppResult};
use crate::models::PcaTransform;

pub const PCA_SCENE_SCALE: f64 = 400.0;

pub fn project_sample(transform: &PcaTransform, embedding: &[f32]) -> [f64; 3] {
    let dim = transform.mean.len();
    let mut centered = vec![0.0f64; dim];
    for i in 0..dim {
        let v = embedding.get(i).copied().unwrap_or(0.0) as f64;
        centered[i] = v - transform.mean[i];
    }
    let mut out = [0.0f64; 3];
    for (c_idx, comp) in transform.components.iter().take(3).enumerate() {
        let mut dot = 0.0;
        for (i, &w) in comp.iter().enumerate() {
            dot += centered.get(i).copied().unwrap_or(0.0) * w;
        }
        out[c_idx] = dot * transform.scene_scale;
    }
    out
}

pub fn should_refit(transform: &PcaTransform, current_count: usize) -> bool {
    let base = transform.sample_count_at_fit;
    if current_count <= base {
        return false;
    }
    let grown = current_count - base;
    let ten_percent = (base / 10).max(1);
    grown >= 500 || grown >= ten_percent
}

pub fn refit_pca(db: &Database, model_id: &str) -> AppResult<PcaTransform> {
    let embeddings = db.get_all_embedding_vectors(model_id)?;
    if embeddings.len() < 3 {
        return Err(AppError("not enough embeddings for PCA refit".into()));
    }
    let dim = 512;
    let n = embeddings.len();
    let ids: Vec<i64> = embeddings.keys().copied().collect();
    let mut matrix = vec![vec![0.0f64; dim]; n];
    for (row, sid) in ids.iter().enumerate() {
        let vec = &embeddings[sid];
        for (i, v) in vec.iter().enumerate() {
            matrix[row][i] = *v as f64;
        }
    }

    let mut mean = vec![0.0f64; dim];
    for row in &matrix {
        for (i, v) in row.iter().enumerate() {
            mean[i] += v;
        }
    }
    for m in &mut mean {
        *m /= n as f64;
    }
    for row in &mut matrix {
        for i in 0..dim {
            row[i] -= mean[i];
        }
    }

    let mut components = vec![vec![0.0f64; dim]; 3];
    let mut residual = matrix;
    for comp_idx in 0..3 {
        let mut v = random_unit_vector(dim);
        for _ in 0..40 {
            let mut next = vec![0.0f64; dim];
            for row in &residual {
                let mut proj = 0.0;
                for i in 0..dim {
                    proj += row[i] * v[i];
                }
                for i in 0..dim {
                    next[i] += proj * row[i];
                }
            }
            let norm = next.iter().map(|x| x * x).sum::<f64>().sqrt().max(1e-12);
            for x in &mut next {
                *x /= norm;
            }
            v = next;
        }
        components[comp_idx] = v.clone();
        for row in &mut residual {
            let mut proj = 0.0;
            for i in 0..dim {
                proj += row[i] * v[i];
            }
            for i in 0..dim {
                row[i] -= proj * v[i];
            }
        }
    }

    let unscaled = PcaTransform {
        components: components.clone(),
        mean: mean.clone(),
        sample_count_at_fit: n,
        scene_scale: 1.0,
    };
    let mut max_abs = 0.0f64;
    for sid in &ids {
        let emb = &embeddings[sid];
        let coords = project_sample(&unscaled, emb);
        for c in coords {
            max_abs = max_abs.max(c.abs());
        }
    }
    let scale = if max_abs > 0.0 {
        PCA_SCENE_SCALE / max_abs
    } else {
        PCA_SCENE_SCALE
    };
    let final_transform = PcaTransform {
        components,
        mean,
        sample_count_at_fit: n,
        scene_scale: scale,
    };
    for sid in &ids {
        let emb = &embeddings[sid];
        let c = project_sample(&final_transform, emb);
        db.store_pca_position(*sid, model_id, c[0], c[1], c[2])?;
    }
    db.store_pca_transform(&final_transform)?;
    Ok(final_transform)
}

fn random_unit_vector(dim: usize) -> Vec<f64> {
    use rand::Rng;
    let mut rng = rand::thread_rng();
    let mut v: Vec<f64> = (0..dim).map(|_| rng.gen::<f64>() - 0.5).collect();
    let norm = v.iter().map(|x| x * x).sum::<f64>().sqrt().max(1e-12);
    for x in &mut v {
        *x /= norm;
    }
    v
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn project_sample_hand_computed() {
        let transform = PcaTransform {
            components: vec![
                vec![1.0, 0.0],
                vec![0.0, 1.0],
                vec![1.0, 1.0],
            ],
            mean: vec![0.0, 0.0],
            sample_count_at_fit: 10,
            scene_scale: 2.0,
        };
        let out = project_sample(&transform, &[3.0, 4.0]);
        assert!((out[0] - 6.0).abs() < 1e-6);
        assert!((out[1] - 8.0).abs() < 1e-6);
    }

    #[test]
    fn should_refit_thresholds() {
        let t = PcaTransform {
            components: vec![],
            mean: vec![],
            sample_count_at_fit: 100,
            scene_scale: 1.0,
        };
        assert!(!should_refit(&t, 109));
        assert!(should_refit(&t, 110));
        assert!(should_refit(&t, 599));
        assert!(should_refit(&t, 600));
    }
}