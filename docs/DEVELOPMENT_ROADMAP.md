# Development Roadmap

The MVP focuses on building a fully functional sample graph using Splice
metadata as the primary data source. Splice's sounds.db already provides
genre, key, BPM, tags, pack info, and sample type -- enough to populate a
rich, interactive 3D graph without any ML inference. Machine learning
(embeddings, semantic search, auto-tagging) is deferred to later phases
where it enriches non-Splice samples and adds capabilities that metadata
alone cannot provide.


## Phase 1: Splice-First Infrastructure (Weeks 1-2)

### 1.1 Project Scaffolding
- Electron app with React/TypeScript frontend (Vite bundler)
- Python backend (FastAPI) as a sidecar process
- IPC bridge between Electron main process and Python sidecar
- Makefile with `dev`, `build`, `test`, `lint` targets

### 1.2 Splice Metadata Ingestion
- Auto-detect Splice `sounds.db` location on macOS and Windows
- Read-only SQLite access to extract pack name, genre, tags, key, BPM,
  sample_type, description, file paths
- Incremental sync: detect newly downloaded samples on each launch
- Merge Splice metadata into SampleGraph's own SQLite database
- See ADR 03 for direct-read rationale

### 1.3 SampleGraph Database
- SQLite schema: `samples`, `tags`, `collections`, `collection_samples`,
  `projects`, `analysis_results`, `user_edits`
- Splice metadata stored as ground truth (pack genre, tags, key, BPM, type)
- Migration system (Alembic or manual versioned scripts)
- Store derived data (embeddings, user edits) separately from Splice source

### 1.4 Basic Audio Analysis (Splice Gaps Only)
- Essentia `MusicExtractor` as a fallback for samples missing Splice metadata
- BPM, key, scale, loudness, duration extraction
- One-shot vs loop detection (Splice metadata first, Essentia fallback)
- Only run analysis on samples where Splice metadata is incomplete

### 1.5 Basic File Browser
- Tree view of imported Splice packs and folders
- Sample list with sortable columns (name, BPM, key, duration, tags, pack)
- Click-to-play with Web Audio API


## Phase 2: The 3D Graph (Weeks 3-4)

### 2.1 Graph Data Model
- Node: one sample, carrying Splice metadata (key, BPM, genre, tags, pack, type)
- Edge types: shared key, shared BPM range (+/- 5), shared genre,
  shared pack, tag overlap
- Edge weights based on number of shared attributes
- Graphology data structure for efficient traversal

### 2.2 3D Force-Directed Layout
- react-force-graph-3d (Three.js + d3-force-3d) as the primary renderer
- 3D graph is the default and primary view -- spatial depth makes
  clusters, relationships, and outliers far more legible than 2D
- Use instanced mesh rendering (nodePositionUpdate) for performance --
  confirmed 30 FPS at 170k nodes vs 4 FPS without instancing
- Physics: nodes repel, shared-attribute edges attract
- Fallback: Cosmograph for extreme scale (50k+ with live force simulation,
  GPU-accelerated, also supports 3D)
- See ADR 06 for library comparison and performance strategy

### 2.3 Visual Encoding
- OKLCH pastel palette (L=0.9, golden-angle hue spacing) for soft, luminous
  nodes that are perceptually distinct on dark backgrounds
- Node color: configurable by genre, instrument, key, pack, or sample type
- Node size: configurable by duration, loudness, or pack membership count
- Edge color: by relationship type (key=blue, BPM=green, genre=orange, pack=purple)
- Edge thickness: adaptive, inversely proportional to graph density

### 2.4 Dynamic Reconfiguration
- Control panel to switch color mapping, edge criteria, and node sizing live
- Smooth animated transitions between configurations
- Preset system for saving/loading graph configurations
- Edge type toggles (genre, key, BPM, pack) with live re-layout

### 2.5 Zoom, Pan, and Filter
- Semantic zoom: cluster labels at distance, individual sample names close up
- Filter by any tag dimension (genre, key, BPM range, instrument, pack)
- Filtered nodes fade out or hide; graph re-layouts

### 2.6 Cluster Detection
- Louvain community detection on the graph
- Label propagation as alternative algorithm
- Cluster labels derived from most common tags within each cluster
- Visual cluster boundaries (convex hulls or background shading)

### 2.7 Rendering Performance -- Batched Drawing
The library (three-forcegraph) creates individual Three.js objects per node
and per edge by default. At 1,108 nodes + 26,725 edges (all 4 edge types),
this produces ~28k WebGL draw calls per frame -- well beyond the ~2-5k
budget for 60fps.

- Enable `optimizeLinkRendering={true}`: the library batches all links into
  a single `LineSegments` (no width) or single `InstancedMesh` (with width).
  Reduces 26k link draw calls to 1-2.
- Enable `optimizeNodeRendering={true}`: batches nodes into a single
  `InstancedMesh`. Reduces 1108 node draw calls to 1. Requires dropping
  custom `nodeThreeObject` and using library-default `nodeColor`/`nodeVal`.
- Trade-off: lose custom emissive material on nodes, gain 60fps at scale.


## Phase 3: Audition and Playback (Weeks 5-6)

### 3.1 Web Audio Playback
- Click node to play sample; click again to stop
- Hover preview (short audition on mouse enter)
- Waveform display for selected sample
- Volume normalization for consistent preview levels

### 3.2 Drag-to-DAW
- Electron `webContents.startDrag()` with file path and drag icon
- Multi-select drag (shift-click nodes, then drag the group)
- Visual feedback during drag operation


## Phase 4: Organization and Workflow (Weeks 7-8)

### 4.1 Session Tracking
- Samples dragged in during the same session auto-grouped
- Session metadata: timestamp, source folder, sample count
- Session visible as a "project" in the sidebar

### 4.2 Manual Tag Editing
- Click a node, open detail panel
- Edit tags, notes, key, BPM corrections
- User edits marked as ground truth (prioritized over all other sources)
- Undo/redo support

### 4.3 Graph Presets
- Save/load named graph configurations
- Built-in presets: "Genre Map", "Key Circle", "Producer Network", "BPM Spectrum"


## Phase 5: ML Pipeline -- Embeddings and Semantic Search (Weeks 9-12)

This phase adds capabilities that Splice metadata alone cannot provide:
semantic search by natural language, similarity-based discovery, and
auto-tagging for non-Splice samples. These features build on the metadata
foundation from Phases 1-4.

### 5.1 Neural Embedding Pipeline
- CLAP embedding generation (laion/clap-htsat-unfused, 512-dim)
- PANNs embedding generation (CNN14, 2048-dim)
- Qdrant local-mode storage with collection setup
- Batch processing with resume capability
- Embeddings computed lazily or on user request (not blocking import)

### 5.2 Search by Example
- Select a sample, click "Find Similar"
- Backend: cosine similarity on PANNs or CLAP embeddings
- Results shown as highlighted neighbors on the graph, animate sparkles 
  on the edges or draw new ones if they don't exist in the current graph config

### 5.3 Top N Similar Samples
- When a sample is selected, compute its N most similar neighbors using
  embedding cosine similarity (CLAP/PANNs) combined with metadata overlap
  (genre, key, BPM proximity, tag overlap, pack)
- Display as a dropdown/list in the top bar with play buttons for each result
- Clicking a similar sample in the dropdown selects it in the graph,
  centers the camera on it, and refreshes the Top N list for the new selection
- Enables a spatial-then-auditory discovery workflow: find a sample visually
  in the graph, listen to its neighbors, hop through the similarity chain
- Ranking blends embedding distance with metadata similarity for best results

### 5.4 Embedding Projection Mode
- Alternative layout: CLAP/PANNs embeddings projected to 3D via PCA or UMAP
- PCA is the default projection (fast, deterministic, portable to Rust)
- UMAP available as an optional higher-quality projection for exploring
  non-linear structure (better local clustering at the cost of speed
  and non-determinism)
- Toggle between force-directed graph and projection scatter view
- Shared color/size encoding between both views
- See ADR 04 for the PCA-first rationale and UMAP/PCA tradeoffs

### 5.5 Auto-Tag Suggestion
- Lightweight multilabel classifier head (logistic regression) on PANNs/CLAP embeddings
- Trained on user-confirmed Splice tags as ground truth
- Predicts genre, instrument, mood for untagged non-Splice samples (each filterable category)
- Suggestions shown in Tag Editor with accept/reject UI
- Essentia TensorFlow models for genre classification (400+ labels)
- Instrument detection (drums, bass, synth, vocals, guitar, etc.)
- Results stored as provisional tags, confirmable by the user

### 5.6 Tag Propagation (tentative)
- When user confirms a tag on one sample, suggest it for nearby samples
  in embedding space - act as if it is accepted until rejected
- Configurable propagation radius and confidence threshold
- Batch accept/reject UI for propagated suggestions


## Phase 6: Polish and Advanced (Ongoing)

### 6.0 Audio Data Preservation
- Store all metadata and features in SampleGraph's own database
- If a sample file is deleted or a subscription lapses, metadata persists
- Export metadata as JSON for backup
- **Audio file preservation**: optional local cache that copies audio files
  into a SampleGraph-managed directory (`~/.samplegraph/audio/`)
- Preserves playback and drag-to-DAW functionality if Splice subscription
  lapses or files are deleted from the original location
- Opt-in per sample, per pack, or bulk (all imported samples)
- Deduplication via content hash (reuse Splice's `file_hash` from sounds.db)
- Settings UI: enable/disable, configure cache directory, view disk usage
- Graceful path resolution: check original path first, fall back to cache
- See ADR 07 for rationale

### 6.1 Minimap / Overview
- Small overview panel showing full graph with viewport indicator
- Click minimap to jump to that region

### 6.2 Keyboard Shortcuts
- Space: play/stop selected sample
- Arrow keys: navigate between nodes
- Cmd+F: focus search bar
- Cmd+G: toggle graph/list view
- 1-9: switch graph presets

### 6.3 Export Graph as Image
- Screenshot the current graph view as PNG/SVG
- Useful for sharing or reference

### 6.4 Synth Patch Auditioning (Future)
- Parse `.fxp`/`.fxb` preset files (Serum, Sylenth1)
- Metadata extraction from preset file headers
- MIDI-triggered auditioning via hosted VST instance (JUCE bridge)
- This is a stretch goal requiring significant R&D

### 6.5 Backend Precomputed Layout
- Compute force-directed layout in Python (networkx `spring_layout(dim=3)`
  or igraph) and cache positions to disk
- Send precomputed (x, y, z) positions with the `/api/graph` response
- Frontend sets `warmupTicks=0`, places nodes at given positions -- instant
  render with no blank loading period
- Layout cached across app launches; recompute only when graph data changes

### 6.6 Orientation-Point Rendering
- Maintain a focal node ("orientation point") around which the camera orbits
- Default: graph centroid. On node click: selected node becomes the focus
- Edge visibility: only render edges within N hops (BFS) of orientation
  point -- keeps draw calls bounded regardless of total edge count
- Node dimming: nodes outside the neighborhood fade to low opacity
- Camera reorientation: smooth fly-to animation centers on the focal node

### 6.7 Custom Three.js Scene (Matrix Architecture)
- Bypass react-force-graph-3d entirely; use d3-force-3d for layout only
- Build scene with `InstancedMesh` for nodes + `BufferGeometry LineSegments`
  for edges; all positions in `Float32Array` for vectorized operations
- Orientation transform as matrix math: distance from focal point computed
  via vectorized subtraction + norm on the position array
- WebGPU compute shaders for force layout + culling
- Scales to 50k+ nodes at 60fps

### 6.8 Drag-in from External Sources
- Accept file drops from Finder/Explorer onto the app window
- Accept folder drops for bulk import
- Splice folder auto-detection and guided import
- Run inference to generate tags, embeddings, etc.

### 6.9 Bulk Import Wizard
- Drop a folder, see progress bar
- Review auto-detected tags (from Splice or Essentia) in a table
- Edit/confirm tags before committing to the graph
- Resume interrupted imports

### 6.10 Multi-User / Sync (Future)
- Share collections and graph configurations between collaborators
- Conflict resolution for concurrent edits


### 6.11 Audio File Expansion
- Play more kinds of audio files, like .aif files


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

### 7.7 State Management in Rust
- There are many errors in the state management regarding:
  - Edge/Node location and management when switching geometries between force and embedding
  - Current selection of the nodes (attempting to fix in js has not proven successful)
- The proposed fix is to move all of the state management to the rust backend and have the UI only for:
  - Rendering the graph (showing the chart, sending filter preferences, re-orienting with click-drag on blank area)
  - Sending signals to the backend to play sounds
  - DragToDaw
- This means that rust (and db) will manage the state of:
  - Filter preferences
  - color/edge configs
  - presets
  - embeddings
  - tag inference (not state but still backend)

### 7.X (Note) Python Retained for Training
- Python environment remains for fine-tuning CLAP, training classifier heads,
  UMAP experimentation, and architecture research
- Workflow: Python trains model -> exports ONNX -> Rust binary consumes at runtime
- Training scripts and notebooks live in a `training/` directory, not shipped
  in the distributed binary

## Phase 8: Improved ML
### 8.1 Classifier Improvements
- Current classifier heads for genre show 
  - some combination of Jazz/Hyperpop/EDM for the genre (do we go for subgenre classifications?)
  - Generally good intstrument predictions except for open hihats, risers, 
  - The character is almost always "retro", not sure what we really need from this classifier - maybe we cut it or make a misc-tags classifier with some of the descriptors like 'wet', 'retro', 'dry', 'botanica', etc.
- 