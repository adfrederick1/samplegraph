mod clap;
mod classify;
mod pca;
mod preprocess;

pub use crate::models::PcaTransform;
pub use clap::ClapSession;
pub use classify::{load_all_classifiers, ClassifierSession};
pub use pca::{project_sample, refit_pca, should_refit, PCA_SCENE_SCALE};
pub use preprocess::{ClapFeatures, PreprocessConfig};

use crate::audio::DecodedPcm;
use crate::config::models_onnx_dir;
use crate::error::{AppError, AppResult};
use ort::environment::Environment;
use ort::session::{builder::SessionBuilder, Session};
use std::collections::HashMap;
use std::path::Path;
use std::sync::{Mutex, OnceLock};

static ORT_ENV: OnceLock<Environment> = OnceLock::new();

pub(crate) fn ort_environment() -> Environment {
    ORT_ENV
        .get_or_init(|| {
            ort::init()
                .with_name("samplegraph")
                .build()
                .expect("onnx runtime environment")
        })
        .clone()
}

/// `threads` limits the CPU threads one session uses; `None` lets ONNX Runtime decide.
pub(crate) fn session_builder(threads: Option<usize>) -> AppResult<SessionBuilder> {
    let builder = Session::builder(&ort_environment()).map_err(|e| AppError(e.to_string()))?;
    match threads {
        Some(n) => builder
            .with_intra_threads(n)
            .map_err(|e| AppError(e.to_string())),
        None => Ok(builder),
    }
}

#[derive(Debug, Clone)]
pub struct InferenceResult {
    pub embedding: Vec<f32>,
    pub tags_by_dimension: HashMap<String, Vec<String>>,
    /// Best-guess genre class regardless of confidence threshold (see ADR 20).
    /// `None` only when no genre classifier head is loaded.
    pub genre_best_guess: Option<String>,
}

pub struct InferenceEngine {
    pub preprocess: PreprocessConfig,
    pub clap: ClapSession,
    pub classifiers: HashMap<String, ClassifierSession>,
}

static ENGINE: OnceLock<Mutex<Option<InferenceEngine>>> = OnceLock::new();

pub fn onnx_models_dir() -> std::path::PathBuf {
    models_onnx_dir()
}

pub fn engine() -> AppResult<std::sync::MutexGuard<'static, Option<InferenceEngine>>> {
    let slot = ENGINE.get_or_init(|| Mutex::new(None));
    let mut guard = slot
        .lock()
        .map_err(|_| AppError("inference lock poisoned".into()))?;
    if guard.is_none() {
        let dir = onnx_models_dir();
        *guard = Some(InferenceEngine::load(&dir)?);
    }
    Ok(guard)
}

impl InferenceEngine {
    pub fn load(dir: &Path) -> AppResult<Self> {
        Self::load_with_threads(dir, None)
    }

    /// One engine per worker, each limited to a single thread, is about twice as fast for
    /// bulk imports as one engine using every core.
    pub fn load_single_threaded(dir: &Path) -> AppResult<Self> {
        Self::load_with_threads(dir, Some(1))
    }

    fn load_with_threads(dir: &Path, threads: Option<usize>) -> AppResult<Self> {
        let preprocess = PreprocessConfig::load_from_dir(dir)?;
        let clap = ClapSession::load(dir.join("clap_audio.onnx"), threads)?;
        let classifiers = load_all_classifiers(dir, threads)?;
        Ok(Self {
            preprocess,
            clap,
            classifiers,
        })
    }

    pub fn process_sample(&self, pcm: &DecodedPcm) -> AppResult<InferenceResult> {
        let features = self.preprocess.features_from_pcm(pcm)?;
        let embedding = self.clap.embed(&features)?;
        let mut tags_by_dimension = HashMap::new();
        let mut genre_best_guess = None;
        for (dim, classifier) in &self.classifiers {
            let output = classifier.predict(&embedding)?;
            if !output.confident.is_empty() {
                tags_by_dimension.insert(dim.clone(), output.confident);
            }
            if dim.as_str() == "genre" {
                genre_best_guess = output.best_guess;
            }
        }
        Ok(InferenceResult {
            embedding,
            tags_by_dimension,
            genre_best_guess,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::audio::decode_file;
    use std::path::PathBuf;

    fn onnx_available() -> Option<PathBuf> {
        let dir = onnx_models_dir();
        if dir.join("clap_audio.onnx").is_file() {
            Some(dir)
        } else {
            None
        }
    }

    #[test]
    fn preprocess_mel_shape() {
        let Some(dir) = onnx_available() else {
            eprintln!("skip: onnx models missing");
            return;
        };
        let cfg = PreprocessConfig::load_from_dir(&dir).expect("config");
        let wave = vec![0.0f32; cfg.nb_max_samples as usize];
        let features = cfg.waveform_to_features(&wave).expect("features");
        assert_eq!(features.data.shape()[3], cfg.feature_size as usize);
        assert!(features.data.shape()[2] >= 990);
    }

    #[test]
    fn preprocess_deterministic() {
        let Some(dir) = onnx_available() else {
            return;
        };
        let cfg = PreprocessConfig::load_from_dir(&dir).expect("config");
        let wave: Vec<f32> = (0..cfg.nb_max_samples as usize)
            .map(|i| ((i % 997) as f32) * 0.0001)
            .collect();
        let a = cfg.waveform_to_features(&wave).unwrap().data;
        let b = cfg.waveform_to_features(&wave).unwrap().data;
        assert_eq!(a, b);
    }

    #[test]
    fn clap_embed_shape() {
        let Some(dir) = onnx_available() else {
            return;
        };
        let engine = InferenceEngine::load(&dir).unwrap();
        let cfg = &engine.preprocess;
        let wave = vec![0.0f32; cfg.nb_max_samples as usize];
        let features = cfg.waveform_to_features(&wave).unwrap();
        let emb = engine.clap.embed(&features).unwrap();
        assert_eq!(emb.len(), 512);
        let norm: f32 = emb.iter().map(|x| x * x).sum::<f32>().sqrt();
        assert!((norm - 1.0).abs() < 0.01);
    }

    #[test]
    fn inference_engine_end_to_end() {
        let repo = crate::config::repo_root();
        let samples = repo.join("nonsplice_samples_test");
        let wav = samples
            .join("Kicks")
            .read_dir()
            .ok()
            .and_then(|mut d| d.find_map(|e| e.ok()))
            .map(|e| e.path());
        let Some(path) = wav.filter(|p| p.extension().is_some_and(|x| x == "wav")) else {
            eprintln!("skip: no kick wav");
            return;
        };
        let Some(dir) = onnx_available() else {
            return;
        };
        let pcm = decode_file(&path).unwrap();
        let engine = InferenceEngine::load(&dir).unwrap();
        let out = engine.process_sample(&pcm).unwrap();
        assert!(!out.embedding.is_empty());
        assert!(!out.tags_by_dimension.is_empty());
    }
}
