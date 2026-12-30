# ADR 15: ONNX inference pipeline for sample ingestion

## Status

Accepted

## Context

SampleGraph needs to add user-provided audio files to the graph at runtime without depending on a Python interpreter in the desktop app. Trained classifier heads and CLAP embeddings already exist in the ML toolchain; production must run inference locally on the user's machine.

## Decision

- Export CLAP audio encoding and per-dimension classifier heads from PyTorch to ONNX via `ml/samplegraph/ml/export_onnx.py`.
- Run inference in the Rust backend using the `ort` crate (ONNX Runtime), with models loaded from `models/onnx/`.
- Replicate CLAP feature extraction in Rust (`backend/src/inference/preprocess.rs`) using parameters and mel filter banks from `clap_preprocess.json`.
- Load ONNX sessions lazily on first ingest; CLAP uses `commit_from_file` so external weights (`.onnx.data`) resolve correctly.
- Persist PCA transforms in `app_metadata` (`pca_transform`) for incremental projection; periodic refit when the embedding count grows by 10% or 500 samples (whichever threshold is reached first).
- Ingestion orchestration lives in `backend/src/ingest.rs` with staged progress reported through `ingest_progress`.

## Consequences

- `make export-onnx` is required after training heads or changing export wrappers.
- ONNX Runtime binaries are vendored via the `ort` crate `download-binaries` feature at build time.
- Mel/STFT preprocessing must stay aligned with Hugging Face `ClapFeatureExtractor` for short audio normalized to 10s at 48 kHz (matching `load_audio` used during embedding).

## Alternatives considered

- Spawning Python for inference: rejected (runtime dependency, packaging complexity).
- TorchScript in Rust: rejected (heavier dependency than ONNX Runtime).