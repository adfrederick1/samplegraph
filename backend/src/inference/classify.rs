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

impl ClassifierSession {
    pub fn predict(&self, embedding: &[f32]) -> AppResult<Vec<String>> {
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
        let mut predicted = Vec::new();
        for (idx, logit) in logits.iter().enumerate() {
            let prob = sigmoid(*logit);
            if prob >= self.threshold {
                if let Some(id) = self.class_ids.get(idx) {
                    predicted.push(id.clone());
                }
            }
        }
        Ok(predicted)
    }

    #[allow(dead_code)]
    pub fn dimension(&self) -> &str {
        &self.dimension
    }
}

fn sigmoid(x: f32) -> f32 {
    1.0 / (1.0 + (-x).exp())
}

pub fn load_all_classifiers(dir: &Path) -> AppResult<HashMap<String, ClassifierSession>> {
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
            let mut builder = Session::builder(&crate::inference::ort_environment())
                .map_err(|e| AppError(e.to_string()))?;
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