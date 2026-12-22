# ADR 02: Python Sidecar Architecture

## Status
Accepted

## Context
SampleGraph requires heavy audio analysis and ML inference: Essentia for audio
feature extraction, CLAP and PANNs for neural embeddings, scikit-learn for
classification, and UMAP for dimensionality reduction. These are Python-native
libraries with no viable Node.js equivalents.

Options considered:
1. **Python sidecar process** communicating over local HTTP
2. **Node.js native modules** wrapping C/C++ audio libraries
3. **WebAssembly** builds of audio analysis tools
4. **Microservices** (Docker containers)

## Decision
Run the Python backend as a sidecar process managed by the Electron main process,
communicating over local HTTP (FastAPI on localhost).

## Rationale

### Why not Node native modules?
Essentia, PyTorch, and the CLAP/PANNs models are deeply integrated into the
Python ecosystem. Wrapping them as Node native modules would require maintaining
complex C++ bindings, and no community has done this for the full stack we need.
The risk of breakage across platforms (especially Apple Silicon) is high.

### Why not WebAssembly?
librosa and Essentia have partial WASM builds, but they lack the TensorFlow
model support needed for CLAP, PANNs, and Essentia's classification models.
Performance would also be significantly worse for batch processing.

### Why local HTTP over stdio/IPC?
- FastAPI provides automatic OpenAPI docs, making the API self-documenting
- HTTP is easy to test independently (curl, Postman, pytest)
- Multiple frontend components can call the API concurrently
- Debuggable with standard network tools
- The overhead of localhost HTTP is negligible compared to the cost of audio
  analysis and ML inference

### Process lifecycle
Electron main process spawns the Python process on app start, monitors its
health via a `/health` endpoint, and kills it on app quit. If the sidecar
crashes, Electron can restart it automatically.

## Consequences
- Python must be bundled with the app or required as a system dependency
- For distribution, we will likely use PyInstaller or similar to bundle the
  Python backend as a standalone executable
- The sidecar adds ~200-500MB to the bundle (Python + ML models)
- First-time startup downloads ML model weights (~300MB for PANNs CNN14,
  ~600MB for CLAP)
- Development is simpler: backend and frontend can be developed and tested
  independently
