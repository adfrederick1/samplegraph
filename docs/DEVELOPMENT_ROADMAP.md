# Development Roadmap

## Phase 1: Core Infrastructure (Weeks 1-2)

### 1.1 Project Scaffolding
- Electron app with React/TypeScript frontend (Vite bundler)
- Python backend (FastAPI) as a sidecar process
- IPC bridge between Electron main process and Python sidecar
- Makefile with `dev`, `build`, `test`, `lint` targets

### 1.2 Sample Ingestion Pipeline
- File drop handler in Electron (accept `.wav`, `.aif`, `.flac`, `.mp3`)
- Folder scanning with recursive discovery
- Splice `sounds.db` reader -- detect DB location automatically on macOS/Windows
- Processing queue with progress reporting to the frontend

### 1.3 Audio Feature Extraction
- Essentia `MusicExtractor` integration: BPM, key, scale, loudness, duration
- One-shot vs loop detection (Splice metadata first, Essentia fallback)
- Beat position extraction for loops

### 1.4 Metadata Database
- SQLite schema: `samples`, `tags`, `collections`, `collection_samples`,
  `projects`, `analysis_results`, `user_edits`
- Splice metadata merge logic (pack genre, tags, key, BPM, sample_type)
- Migration system (Alembic or manual versioned scripts)

### 1.5 Neural Embedding Pipeline
- CLAP embedding generation (laion/clap-htsat-unfused, 512-dim)
- PANNs embedding generation (CNN14, 2048-dim)
- Qdrant local-mode storage with collection setup
- Batch processing with resume capability

### 1.6 Basic File Browser
- Tree view of imported folders
- Sample list with sortable columns (name, BPM, key, duration, tags)
- Click-to-play with Web Audio API

## Phase 2: The Graph (Weeks 3-4)

### 2.1 Graph Data Model
- Node: one sample, carrying metadata (key, BPM, genre, tags, etc.)
- Edge types: shared key, shared BPM range, shared genre, shared producer/pack,
  shared project, tag overlap
- Edge weights based on attribute similarity strength
- Graphology data structure for efficient traversal

### 2.2 3D Force-Directed Layout
- react-force-graph-3d (Three.js + d3-force-3d) as the primary renderer
- 3D graph is the default and primary view -- the spatial depth makes
  clusters, relationships, and outliers far more legible than 2D
- Use instanced mesh rendering (nodePositionUpdate) for performance --
  confirmed 30 FPS at 170k nodes vs 4 FPS without instancing
- Physics: nodes repel, shared-attribute edges attract
- Warm-start: use PCA 3D coordinates as initial node positions
- Fallback: Cosmograph for extreme scale (50k+ with live force simulation,
  GPU-accelerated, also supports 3D)

### 2.3 Visual Encoding
- Node color: configurable by genre, instrument, key, or sample type
- Node size: configurable by duration, loudness, or popularity
- Edge color: by relationship type (key=blue, BPM=green, genre=orange, pack=purple)
- Edge thickness: by weight / number of shared attributes

### 2.4 Cluster Detection
- Louvain community detection on the graph
- Label propagation as alternative algorithm
- Cluster labels derived from most common tags within each cluster
- Visual cluster boundaries (convex hulls or background shading)

### 2.5 Dynamic Reconfiguration
- Control panel to switch color mapping, edge criteria, and node sizing live
- Smooth animated transitions between configurations
- Preset system for saving/loading graph configurations

### 2.6 Zoom, Pan, and Filter
- Semantic zoom: cluster labels at distance, individual sample names close up
- Filter by any tag dimension (genre, key, BPM range, instrument)
- Filtered nodes fade out or hide; graph re-layouts

### 2.7 Embedding Projection Mode
- Alternative layout: CLAP/PANNs embeddings projected to 3D via PCA or UMAP
- PCA is the default projection (fast, deterministic, portable to Rust)
- UMAP available as an optional higher-quality projection for exploring
  non-linear structure (better local clustering at the cost of speed
  and non-determinism)
- Toggle between force-directed graph and projection scatter view
- Shared color/size encoding between both views
- See ADR 04 for the PCA-first rationale and UMAP/PCA tradeoffs

## Phase 3: Audition and Playback (Weeks 5-6)

### 3.1 Web Audio Playback
- Click node to play sample; click again to stop
- Hover preview (short audition on mouse enter)
- Waveform display for selected sample
- Volume normalization for consistent preview levels

### 3.2 BPM-Synced Preview
- Master BPM control in the UI
- Time-stretch loops to master BPM for fair comparison
- Beat-grid overlay on waveform for loops

### 3.3 Drag-to-DAW
- Electron `webContents.startDrag()` with file path and drag icon
- Multi-select drag (shift-click nodes, then drag the group)
- Visual feedback during drag operation

### 3.4 Drag-in from External Sources
- Accept file drops from Finder/Explorer onto the app window
- Accept folder drops for bulk import
- Splice folder auto-detection and guided import

### 3.5 Synth Patch Auditioning (Future)
- Parse `.fxp`/`.fxb` preset files (Serum, Sylenth1)
- Metadata extraction from preset file headers
- MIDI-triggered auditioning via hosted VST instance (JUCE bridge)
- This is a stretch goal requiring significant R&D

## Phase 4: Semantic Search and Smart Tagging (Weeks 7-8)

### 4.1 Semantic Text Search
- Search bar in the UI accepting natural language queries
- Backend: CLAP text encoder maps query to 512-dim vector
- Qdrant nearest-neighbor search returns ranked results
- Results highlighted on the graph with animated focus

### 4.2 Search by Example
- Select a sample, click "Find Similar"
- Backend: cosine similarity on PANNs or CLAP embeddings
- Results shown as highlighted neighbors on the graph

### 4.3 Auto-Tag Suggestion
- Lightweight classifier head (logistic regression) on PANNs/CLAP embeddings
- Trained on user-confirmed Splice tags as ground truth
- Predicts genre, instrument, mood for untagged samples
- Suggestions shown in Tag Editor with accept/reject UI

### 4.4 Genre/Mood/Instrument Inference
- Essentia TensorFlow models for genre classification (400+ labels)
- Mood detection (happy, sad, aggressive, relaxed)
- Instrument detection (drums, bass, synth, vocals, guitar, etc.)
- Results stored as provisional tags, confirmable by the user

### 4.5 Tag Propagation
- When user confirms a tag on one sample, suggest it for nearby samples
  in embedding space
- Configurable propagation radius and confidence threshold
- Batch accept/reject UI for propagated suggestions

### 4.6 Faceted Filter + Search
- Combine semantic query with structured filters
- Example: "dark pad" + key=Cm + BPM=70-90 + instrument=synth
- Filter controls in sidebar, combinable with search bar

## Phase 5: Organization and Workflow (Weeks 9-10)

### 5.1 Collections / Crates
- Named groups of samples (like playlists)
- Drag samples into collections from the graph
- Collections visible as a sidebar list
- Collection-scoped graph view

### 5.2 Session Tracking
- Samples dragged in during the same session auto-grouped
- Session metadata: timestamp, source folder, sample count
- Session visible as a "project" in the sidebar

### 5.3 Bulk Import Wizard
- Drop a folder, see progress bar
- Review auto-detected tags in a table
- Edit/confirm tags before committing to the graph
- Resume interrupted imports

### 5.4 Manual Tag Editing
- Click a node, open detail panel
- Edit tags, notes, key, BPM corrections
- User edits marked as ground truth for training
- Undo/redo support

### 5.5 Splice Metadata Parsing
- Auto-detect Splice `sounds.db` location
- Read pack name, genre, tags, key, BPM, sample_type, description
- Merge with audio-derived features (Splice data takes priority where available)
- Incremental sync when new samples are downloaded

### 5.6 Audio Data Preservation
- Store extracted features and embeddings in SampleGraph's own database
- If a sample file is deleted or a subscription lapses, metadata persists
- Export metadata as JSON for backup

## Phase 6: Polish and Advanced (Ongoing)

### 6.1 Graph Presets
- Save/load named graph configurations
- Built-in presets: "Genre Map", "Key Circle", "Producer Network", "BPM Spectrum"

### 6.2 Minimap / Overview
- Small overview panel showing full graph with viewport indicator
- Click minimap to jump to that region

### 6.3 Keyboard Shortcuts
- Space: play/stop selected sample
- Arrow keys: navigate between nodes
- Cmd+F: focus search bar
- Cmd+G: toggle graph/list view
- 1-9: switch graph presets

### 6.4 Export Graph as Image
- Screenshot the current graph view as PNG/SVG
- Useful for sharing or reference

### 6.5 VST Hosting for Synth Patches (Future)
- JUCE-based bridge to load Serum/Sylenth/Nexus as headless VST
- MIDI trigger, capture audio output
- Treat rendered audio as a regular sample in the graph

### 6.6 Multi-User / Sync (Future)
- Share collections and graph configurations between collaborators
- Conflict resolution for concurrent edits

## Phase 7: Compiled Binary Distribution (Future)

The long-term goal is to migrate from Electron + Python sidecar to a single
compiled binary using Tauri + Rust + ONNX Runtime. This phase is intentionally
deferred -- the Electron/Python stack is for rapid prototyping, while the Rust
stack is the production distribution target.

### 7.1 ONNX Model Export Pipeline
- Export CLAP audio encoder to ONNX via `torch.onnx.export()`
- Export PANNs CNN14 to ONNX
- Export classifier heads (genre, instrument, mood) via `skl2onnx`
- Validate ONNX outputs match Python outputs within tolerance
- Store ONNX artifacts alongside Python weights in CI

### 7.2 Rust Inference Backend
- Replace Python sidecar with Rust binary using `ort` crate (ONNX Runtime)
- CLAP/PANNs inference: load ONNX sessions, run audio tensor through models
- Classifier inference: ONNX logistic regression, pure matrix multiply
- Audio preprocessing: mel spectrogram via `rustfft` + custom mel filterbank
  (or Essentia C++ via FFI for full feature extraction)

### 7.3 Rust Audio Analysis
- BPM detection: `aubio-rs` or ONNX-based beat tracker
- Key detection: chroma feature extraction via `rustfft`, key profile matching
- Essentia C++ FFI as fallback for full MusicExtractor parity
- Evaluate whether the Rust-native approximations are accurate enough or
  whether Essentia FFI is worth the build complexity

### 7.4 Rust Dimensionality Reduction
- PCA: `linfa-reduction`, `smartcore`, or `datarust` -- all pure Rust,
  no external BLAS required. PCA is the primary projection method and
  ports trivially (it is just SVD on the centered covariance matrix).
- UMAP (optional): `manifolds-rs` (GPU via wgpu, rayon parallelism),
  `umap-rs` (scales to 264M samples), or `fast-umap` (GPU-accelerated
  parametric UMAP with MLX support on Apple Silicon)
- Community detection: port Louvain/label propagation or use `petgraph`

### 7.5 Tauri Migration
- Replace Electron shell with Tauri v2
- Frontend React code transfers nearly 1:1 (swap IPC adapter layer)
- Replace `webContents.startDrag()` with Tauri `start_dragging()`
- Replace `child_process.spawn()` Python with native Rust commands
- SQLite via `rusqlite` (compiled into binary)
- Qdrant via `qdrant-client` crate (local storage mode)

### 7.6 Single Binary Packaging
- Tauri bundles into ~15-25 MB base binary (vs ~400-600 MB Electron+Python)
- ONNX model weights bundled or downloaded on first launch (~300-600 MB)
- No Python runtime dependency for end users
- Target: macOS universal binary (Apple Silicon + Intel), Windows x86_64

### 7.7 Python Retained for Training
- Python environment remains for fine-tuning CLAP, training classifier heads,
  UMAP experimentation, and architecture research
- Workflow: Python trains model -> exports ONNX -> Rust binary consumes at runtime
- Training scripts and notebooks live in a `training/` directory, not shipped
  in the distributed binary
