use serde::Deserialize;
use std::env;
use std::path::PathBuf;
use std::sync::OnceLock;

#[derive(Debug, Deserialize)]
struct SharedDefaults {
    #[serde(rename = "cliDevPort")]
    cli_dev_port: u16,
    #[serde(rename = "bpmMin")]
    bpm_min: i64,
    #[serde(rename = "bpmMax")]
    bpm_max: i64,
    #[serde(rename = "defaultModelId")]
    default_model_id: String,
}

fn shared_defaults() -> &'static SharedDefaults {
    static DEF: OnceLock<SharedDefaults> = OnceLock::new();
    DEF.get_or_init(|| {
        serde_json::from_str(include_str!("../../shared/defaults.json"))
            .expect("parse shared/defaults.json")
    })
}

pub fn cli_dev_port() -> u16 {
    shared_defaults().cli_dev_port
}

pub fn bpm_min() -> i64 {
    shared_defaults().bpm_min
}

pub fn bpm_max() -> i64 {
    shared_defaults().bpm_max
}

pub fn default_model_id() -> &'static str {
    &shared_defaults().default_model_id
}

pub fn repo_root() -> PathBuf {
    if let Ok(dir) = env::var("SAMPLEGRAPH_REPO") {
        return PathBuf::from(dir);
    }
    let manifest = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    manifest
        .parent()
        .map(|p| p.to_path_buf())
        .unwrap_or(manifest)
}

/// Writable data directory for `samplegraph.db`.
///
/// GUI apps on macOS start with cwd `/`, so release builds always use
/// `~/Library/Application Support/SampleGraph/` unless overridden.
pub fn data_dir() -> PathBuf {
    if let Ok(dir) = env::var("SAMPLEGRAPH_DATA_DIR") {
        return PathBuf::from(dir);
    }

    if cfg!(debug_assertions) {
        if let Some(repo_data) = discover_repo_data_dir() {
            return repo_data;
        }
    }

    dirs::data_dir()
        .map(|d| d.join("SampleGraph"))
        .unwrap_or_else(|| PathBuf::from("data"))
}

fn discover_repo_data_dir() -> Option<PathBuf> {
    if let Ok(exe) = env::current_exe() {
        for ancestor in exe.ancestors() {
            let candidate = ancestor.join("data");
            if candidate.join("samplegraph.db").exists() {
                return Some(candidate);
            }
        }
    }
    let cwd_data = repo_root().join("data");
    if cwd_data.join("samplegraph.db").exists() {
        return Some(cwd_data);
    }
    None
}

pub fn db_path() -> PathBuf {
    data_dir().join("samplegraph.db")
}

pub fn models_onnx_dir() -> PathBuf {
    if let Ok(dir) = env::var("SAMPLEGRAPH_ONNX_DIR") {
        return PathBuf::from(dir);
    }
    let manifest = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    manifest
        .parent()
        .map(|p| p.join("models/onnx"))
        .unwrap_or_else(|| manifest.join("models/onnx"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use tempfile::tempdir;

    #[test]
    fn release_data_dir_under_app_support_name() {
        let dir = tempdir().unwrap();
        env::set_var("SAMPLEGRAPH_DATA_DIR", dir.path());
        assert_eq!(data_dir(), dir.path());
        env::remove_var("SAMPLEGRAPH_DATA_DIR");
    }

    #[test]
    fn discover_repo_data_when_db_present() {
        let dir = tempdir().unwrap();
        let data = dir.path().join("data");
        fs::create_dir_all(&data).unwrap();
        fs::write(data.join("samplegraph.db"), b"").unwrap();
        assert!(discover_repo_data_dir_from(
            &dir.path().join("backend/target/debug/samplegraph")
        )
        .is_some());
    }

    fn discover_repo_data_dir_from(exe: &std::path::Path) -> Option<PathBuf> {
        for ancestor in exe.ancestors() {
            let candidate = ancestor.join("data");
            if candidate.join("samplegraph.db").exists() {
                return Some(candidate);
            }
        }
        None
    }
}