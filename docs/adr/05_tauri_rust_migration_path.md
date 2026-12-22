# ADR 05: Planned Migration from Electron/Python to Tauri/Rust/ONNX

## Status
Accepted

## Context
The initial build uses Electron + Python (FastAPI sidecar) for rapid prototyping.
This stack is ~400-600 MB distributed, requires a Python runtime, and uses
~200-400 MB of memory at baseline. For production distribution, we want a single
compiled binary that is small, fast, and dependency-free for end users.

## Decision
Architect the Python sidecar with a clean API boundary so that every inference
and analysis operation can be migrated to Rust + ONNX Runtime. Plan for a
Tauri migration as Phase 7, after the core product is validated in Electron.

## Migration Surface

### What transfers cleanly (low effort)

**React frontend (~95% reuse)**:
The entire React/TypeScript codebase runs in a webview regardless of Electron
or Tauri. The migration is an IPC adapter swap:
- `ipcRenderer.send()` / `ipcRenderer.invoke()` -> Tauri `invoke()`
- `webContents.startDrag()` -> Tauri `start_dragging()`
- Window management API differences

**SQLite**: Electron uses `better-sqlite3` (Node native module). Tauri uses
`rusqlite` (compiled into the binary). Same queries, different driver. Actually
simpler in Rust.

**Qdrant**: `qdrant-client` crate exists for Rust with local storage mode.
Same vector operations, different client.

**PCA**: the default projection is linear algebra that ports trivially. Multiple
Rust crates implement it: `linfa-reduction`, `smartcore`, `datarust`. Or
implement directly with ~20 lines of `ndarray` code (center, SVD, project).

**Community detection**: Louvain and label propagation have Rust implementations
via `petgraph` ecosystem and `graphalgs`.

### What requires ONNX export (moderate effort)

**CLAP audio encoder**: export the HTS-AT audio encoder from PyTorch to ONNX
via `torch.onnx.export()`. The Rust side loads it with the `ort` crate
(ONNX Runtime bindings). One-time export, validated against Python outputs.

**CLAP text encoder**: same approach. Export the RoBERTa text encoder to ONNX.
Tokenization can use `tokenizers` crate (Hugging Face's Rust tokenizer).

**PANNs CNN14**: export to ONNX. Straightforward CNN architecture.

**Classifier heads**: scikit-learn logistic regression exports to ONNX via
`skl2onnx`. Or reimplement as a matrix multiply (it is literally
`sigmoid(X @ weights + bias)`).

### What requires new Rust code (higher effort)

**Audio preprocessing**: CLAP and PANNs expect mel spectrograms as input.
In Python this is `librosa.feature.melspectrogram()`. In Rust:
- Load audio: `symphonia` crate (decode wav/mp3/flac/aiff)
- Resample: `rubato` crate
- FFT: `rustfft` crate
- Mel filterbank: custom ~50 lines of mel-scale math
- Or: use Essentia's C++ library via FFI for the full pipeline

**BPM detection**: `aubio-rs` crate wraps the aubio C library. Alternatively,
export a beat-tracking model to ONNX.

**Key detection**: chroma feature extraction via `rustfft` + key profile
matching (Krumhansl, Temperley). Or export Essentia's key detection as ONNX.

**UMAP** (if added later): `manifolds-rs` provides GPU-accelerated UMAP in
pure Rust with wgpu. `umap-rs` scales to hundreds of millions of samples.

### What stays in Python

**Model training and fine-tuning**: CLAP fine-tuning, classifier head training,
UMAP hyperparameter exploration, architecture experiments. These run on the
developer's machine, not the user's machine.

**Workflow**: Python trains -> exports ONNX artifact -> Rust binary loads at
runtime. Training scripts live in `training/`, not shipped in the binary.

## Design Principles for Clean Migration

1. **Define every backend operation as a typed API endpoint**. Each FastAPI
   route becomes a Rust function with the same input/output types.

2. **Export every model to ONNX early**. Keep ONNX exports as CI artifacts
   alongside Python weights. Validate numerical parity.

3. **Isolate library-specific code behind interfaces**. Don't scatter
   `essentia.standard.MusicExtractor()` calls. Wrap in a service with a
   typed interface that the Rust side can reimplement.

4. **Use PCA as the default projection**. It is the simplest dimensionality
   reduction to port (pure linear algebra). UMAP can be added to the Rust
   binary later via `manifolds-rs` if needed.

5. **Keep the frontend framework-agnostic about the shell**. Abstract IPC
   behind a thin adapter so swapping Electron for Tauri is a single-file
   change.

## Binary Size Comparison

| Stack | Base Size | With Models | Memory Baseline |
|-------|-----------|-------------|-----------------|
| Electron + Python sidecar | ~400 MB | ~1 GB | ~200-400 MB |
| Tauri + ONNX Runtime | ~15-25 MB | ~300-600 MB | ~30-50 MB |

Models can be downloaded on first launch rather than bundled, bringing the
initial download to ~20 MB.

## Consequences
- Every architecture decision in Phases 1-6 must consider Rust portability
- Python dependencies are chosen for their ONNX exportability
- The API boundary between frontend and backend is kept explicit and typed
- Phase 7 is not blocked by Phases 1-6; it can begin whenever the product
  is validated and the API surface is stable
- Users of the Electron version and the Tauri version see the same UI and
  produce the same results (numerical parity via ONNX)
