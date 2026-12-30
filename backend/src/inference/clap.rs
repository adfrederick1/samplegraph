use crate::error::{AppError, AppResult};
use crate::inference::preprocess::ClapFeatures;
use ort::session::Session;
use std::path::Path;
use std::sync::Mutex;

pub struct ClapSession {
    session: Mutex<Session>,
}

impl ClapSession {
    pub fn load(path: impl AsRef<Path>) -> AppResult<Self> {
        let mut builder = Session::builder(&crate::inference::ort_environment())
            .map_err(|e| AppError(e.to_string()))?;
        let session = builder
            .commit_from_file(path.as_ref())
            .map_err(|e| AppError(e.to_string()))?;
        Ok(Self {
            session: Mutex::new(session),
        })
    }

    pub fn embed(&self, features: &ClapFeatures) -> AppResult<Vec<f32>> {
        let shape = features.data.shape();
        let flat: Vec<f32> = features.data.iter().copied().collect();
        use ort::value::Tensor;
        let input_features =
            Tensor::from_array(([shape[0], shape[1], shape[2], shape[3]], flat))
                .map_err(|e| AppError(e.to_string()))?;
        let is_longer = Tensor::from_array(([1, 1], vec![features.is_longer]))
            .map_err(|e| AppError(e.to_string()))?;

        let mut session = self
            .session
            .lock()
            .map_err(|_| AppError("clap session lock".into()))?;
        let outputs = session
            .run(ort::inputs!["input_features" => input_features, "is_longer" => is_longer])
            .map_err(|e| AppError(e.to_string()))?;

        let (shape_out, data) = outputs[0]
            .try_extract_tensor::<f32>()
            .map_err(|e| AppError(e.to_string()))?;
        let len: usize = shape_out.iter().map(|&d| d as usize).product();
        let mut out: Vec<f32> = data.iter().take(len).copied().collect();
        if out.len() > 512 {
            out.truncate(512);
        }
        l2_normalize(&mut out);
        Ok(out)
    }
}

fn l2_normalize(v: &mut [f32]) {
    let norm = v.iter().map(|x| x * x).sum::<f32>().sqrt().max(1e-12);
    for x in v.iter_mut() {
        *x /= norm;
    }
}