use crate::error::{AppError, AppResult};
use ort::session::Session;
use ort::value::Tensor;
use serde::Deserialize;
use std::collections::HashMap;
use std::path::Path;
use std::sync::Mutex;

#[derive(Debug, Deserialize)]
struct LabelMeta {
    dimension: String,
    threshold: f32,
    class_ids: Vec<String>,
    class_labels: Vec<String>,
}

pub struct ClassifierSession {
    dimension: String,
    threshold: f32,
    class_ids: Vec<String>,
    #[allow(dead_code)]
    class_labels: Vec<String>,
    session: Mutex<Session>,
}

/// Result of scoring one embedding against a dimension's classifier head.
#[derive(Debug, Default, Clone)]
pub struct ClassifierOutput {
    /// Classes whose sigmoid probability cleared the calibrated threshold.
    /// This is the confident, filterable signal stored in `sample_tags` /
    /// `sample_canonical_tags` (see ADR 10).
    pub confident: Vec<String>,
    /// The single highest-probability class regardless of threshold. Used
    /// only as a last-resort fallback (see ADR 20) when no other genre
    /// signal exists -- never written to the filterable tag tables.
    pub best_guess: Option<String>,
}

impl ClassifierSession {
    pub fn predict(&self, embedding: &[f32]) -> AppResult<ClassifierOutput> {
        if embedding.len() != 512 {
            return Err(AppError(format!(
                "embedding dim {} expected 512",
                embedding.len()
            )));
        }
        let input = Tensor::from_array(([1, 512], embedding.to_vec()))
            .map_err(|e| AppError(e.to_string()))?;
        let mut session = self
            .session
            .lock()
            .map_err(|_| AppError("classifier lock".into()))?;
        let outputs = session
            .run(ort::inputs!["embedding" => input])
            .map_err(|e| AppError(e.to_string()))?;
        let (_shape, logits) = outputs[0]
            .try_extract_tensor::<f32>()
            .map_err(|e| AppError(e.to_string()))?;
        let mut confident = Vec::new();
        let mut best: Option<(usize, f32)> = None;
        for (idx, logit) in logits.iter().enumerate() {
            let prob = sigmoid(*logit);
            if prob >= self.threshold {
                if let Some(id) = self.class_ids.get(idx) {
                    confident.push(id.clone());
                }
            }
            let is_better = match best {
                Some((_, best_prob)) => prob > best_prob,
                None => true,
            };
            if is_better {
                best = Some((idx, prob));
            }
        }
        let best_guess = best.and_then(|(idx, _)| self.class_ids.get(idx).cloned());
        Ok(ClassifierOutput {
            confident,
            best_guess,
        })
    }

    #[allow(dead_code)]
    pub fn dimension(&self) -> &str {
        &self.dimension
    }
}

fn sigmoid(x: f32) -> f32 {
    1.0 / (1.0 + (-x).exp())
}

pub fn load_all_classifiers(
    dir: &Path,
    threads: Option<usize>,
) -> AppResult<HashMap<String, ClassifierSession>> {
    let mut map = HashMap::new();
    for entry in std::fs::read_dir(dir).map_err(|e| AppError(e.to_string()))? {
        let entry = entry.map_err(|e| AppError(e.to_string()))?;
        let path = entry.path();
        if path.extension().is_some_and(|e| e == "onnx")
            && path
                .file_stem()
                .is_some_and(|s| !s.to_string_lossy().starts_with("clap"))
        {
            let dim = path.file_stem().unwrap().to_string_lossy().to_string();
            let labels_path = dir.join(format!("{dim}_labels.json"));
            let meta: LabelMeta = serde_json::from_str(
                &std::fs::read_to_string(&labels_path)
                    .map_err(|e| AppError(format!("{}: {e}", labels_path.display())))?,
            )
            .map_err(|e| AppError(e.to_string()))?;
            let mut builder = crate::inference::session_builder(threads)?;
            let session = builder
                .commit_from_file(&path)
                .map_err(|e| AppError(e.to_string()))?;
            map.insert(
                dim.clone(),
                ClassifierSession {
                    dimension: meta.dimension,
                    threshold: meta.threshold,
                    class_ids: meta.class_ids,
                    class_labels: meta.class_labels,
                    session: Mutex::new(session),
                },
            );
        }
    }
    Ok(map)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::audio::decode_file;

    fn onnx_dir_if_available() -> Option<std::path::PathBuf> {
        let dir = crate::inference::onnx_models_dir();
        if dir.join("clap_audio.onnx").is_file() {
            Some(dir)
        } else {
            None
        }
    }

    /// `best_guess` must always be populated (there's always an argmax over a
    /// non-empty class list) and, whenever the threshold produces any
    /// confident classes, `best_guess` must be one of them -- the single
    /// highest-probability class can never score below the threshold that
    /// other, lower-probability classes already cleared.
    #[test]
    fn best_guess_is_always_present_and_consistent_with_confident() {
        let Some(dir) = onnx_dir_if_available() else {
            eprintln!("skip: onnx models missing");
            return;
        };
        let classifiers = load_all_classifiers(&dir, None).unwrap();
        let Some(genre) = classifiers.get("genre") else {
            eprintln!("skip: no genre classifier head");
            return;
        };

        let repo = crate::config::repo_root();
        let fixtures = repo.join("nonsplice_samples_test");
        let mut checked = 0;
        for subdir in ["Kicks", "Claps", "Snares"] {
            let Ok(entries) = fixtures.join(subdir).read_dir() else {
                continue;
            };
            for entry in entries.flatten() {
                let path = entry.path();
                if path.extension().and_then(|e| e.to_str()) != Some("wav") {
                    continue;
                }
                let Ok(pcm) = decode_file(&path) else {
                    continue;
                };
                let engine = crate::inference::InferenceEngine::load(&dir).unwrap();
                let features = engine.preprocess.features_from_pcm(&pcm).unwrap();
                let embedding = engine.clap.embed(&features).unwrap();
                let output = genre.predict(&embedding).unwrap();
                assert!(
                    output.best_guess.is_some(),
                    "best_guess should always be Some for {path:?}"
                );
                if !output.confident.is_empty() {
                    assert!(
                        output
                            .confident
                            .contains(output.best_guess.as_ref().unwrap()),
                        "confident tags present but best_guess not among them for {path:?}: {output:?}"
                    );
                }
                checked += 1;
            }
        }
        assert!(checked > 0, "no fixture wav files found to test against");
    }
}
