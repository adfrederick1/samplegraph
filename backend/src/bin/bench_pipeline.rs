use samplegraph_lib::audio::decode_file;
use samplegraph_lib::config::{models_onnx_dir, repo_root};
use samplegraph_lib::inference::InferenceEngine;
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::Instant;

#[derive(Serialize)]
struct StageStats {
    mean_ms: f64,
    total_ms: f64,
}

#[derive(Serialize)]
struct BenchReport {
    files: usize,
    stages: std::collections::HashMap<String, StageStats>,
    stage_percent: std::collections::HashMap<String, f64>,
}

fn collect_audio(root: &Path, out: &mut Vec<PathBuf>) {
    let Ok(read) = fs::read_dir(root) else {
        return;
    };
    for entry in read.flatten() {
        let path = entry.path();
        if path.is_dir() {
            collect_audio(&path, out);
        } else if path.is_file() {
            let ext = path.extension().and_then(|e| e.to_str()).unwrap_or("");
            if matches!(ext, "wav" | "mp3" | "flac" | "aiff" | "aif" | "ogg") {
                out.push(path);
            }
        }
    }
}

fn main() -> Result<(), String> {
    let root = repo_root().join("nonsplice_samples_test");
    if !root.is_dir() {
        return Err(format!("missing {}", root.display()));
    }
    let mut paths: Vec<PathBuf> = Vec::new();
    collect_audio(&root, &mut paths);
    paths.sort();
    let engine = InferenceEngine::load(&models_onnx_dir()).map_err(|e| e.0)?;
    let mut decode_ms = 0.0;
    let mut preprocess_ms = 0.0;
    let mut embed_ms = 0.0;
    let mut classify_ms = 0.0;
    let n = paths.len().max(1) as f64;
    for path in &paths {
        let t0 = Instant::now();
        let pcm = decode_file(path).map_err(|e| e.0)?;
        decode_ms += t0.elapsed().as_secs_f64() * 1000.0;
        let t1 = Instant::now();
        let features = engine.preprocess.features_from_pcm(&pcm).map_err(|e| e.0)?;
        preprocess_ms += t1.elapsed().as_secs_f64() * 1000.0;
        let t2 = Instant::now();
        let embedding = engine.clap.embed(&features).map_err(|e| e.0)?;
        embed_ms += t2.elapsed().as_secs_f64() * 1000.0;
        let t3 = Instant::now();
        for classifier in engine.classifiers.values() {
            let _ = classifier.predict(&embedding).map_err(|e| e.0)?;
        }
        classify_ms += t3.elapsed().as_secs_f64() * 1000.0;
    }
    let total = decode_ms + preprocess_ms + embed_ms + classify_ms;
    let mut stages: std::collections::HashMap<String, StageStats> =
        std::collections::HashMap::new();
    stages.insert(
        "decode".into(),
        StageStats {
            mean_ms: decode_ms / n,
            total_ms: decode_ms,
        },
    );
    stages.insert(
        "preprocess".into(),
        StageStats {
            mean_ms: preprocess_ms / n,
            total_ms: preprocess_ms,
        },
    );
    stages.insert(
        "clap_embed".into(),
        StageStats {
            mean_ms: embed_ms / n,
            total_ms: embed_ms,
        },
    );
    stages.insert(
        "classify".into(),
        StageStats {
            mean_ms: classify_ms / n,
            total_ms: classify_ms,
        },
    );
    let mut stage_percent = std::collections::HashMap::new();
    for (k, v) in &stages {
        stage_percent.insert(k.clone(), (v.total_ms / total.max(1.0)) * 100.0);
    }
    let report = BenchReport {
        files: paths.len(),
        stages,
        stage_percent,
    };
    let out_dir = repo_root().join("models/metrics");
    fs::create_dir_all(&out_dir).map_err(|e| e.to_string())?;
    let json = serde_json::to_string_pretty(&report).map_err(|e| e.to_string())?;
    let out_path = out_dir.join("pipeline_benchmark.json");
    fs::write(&out_path, json).map_err(|e| e.to_string())?;
    println!("Wrote {}", out_path.display());
    Ok(())
}
