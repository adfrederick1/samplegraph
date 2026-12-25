# Architecture

## Overview

SampleGraph is a desktop application built as an Electron shell with a React/TypeScript
frontend and a Python FastAPI sidecar backend. The frontend handles visualization,
interaction, and playback. The backend handles audio analysis, ML inference, and
database management.

```
+---------------------------------------------------------------+
|                      Electron Shell                           |
|  +----------------------------------------------------------+ |
|  |                  React Frontend                           | |
|  |  +-------------+ +--------------+ +--------------------+ | |
|  |  | Graph View  | | Search Bar   | | Waveform / Player  | | |
|  |  | (Sigma.js / | |              | | (Web Audio API)    | | |
|  |  |  d3-force)  | |              | |                    | | |
|  |  +-------------+ +--------------+ +--------------------+ | |
|  |  +-------------+ +--------------+ +--------------------+ | |
|  |  | Tag Editor  | | Collection   | | Import Wizard      | | |
|  |  |             | | Manager      | |                    | | |
|  |  +-------------+ +--------------+ +--------------------+ | |
|  +----------------------------------------------------------+ |
|                          | IPC / HTTP |                       |
|  +----------------------------------------------------------+ |
|  |                Python Sidecar (FastAPI)                   | |
|  |  +-------------+ +--------------+ +--------------------+ | |
|  |  | Essentia    | | CLAP         | | PANNs              | | |
|  |  | Analysis    | | Embeddings   | | Embeddings         | | |
|  |  +-------------+ +--------------+ +--------------------+ | |
|  |  +-------------+ +--------------+ +--------------------+ | |
|  |  | Qdrant      | | SQLite       | | UMAP / Graph       | | |
|  |  | (vectors)   | | (metadata)   | | Algorithms         | | |
|  |  +-------------+ +--------------+ +--------------------+ | |
|  +----------------------------------------------------------+ |
+---------------------------------------------------------------+
```

## Component Responsibilities

### Electron Main Process

- Application lifecycle management (window creation, menus, tray)
- Native file drag-and-drop out via `webContents.startDrag()` for DAW integration
- File system watchers for Splice folder and import directories
- IPC bridge between renderer and Python sidecar
- Spawns and manages the Python sidecar process

### React Frontend (Renderer Process)

- **Graph View**: the central 3D visualization. Force-directed graph rendered
  via react-force-graph-3d (Three.js + WebGL + d3-force-3d). Instanced mesh
  rendering handles up to 170k nodes at 30 FPS. Nodes represent samples;
  edges represent shared attributes. 3D is the default -- the spatial depth
  makes clusters and relationships far more legible than 2D projections.
- **Search Bar**: accepts natural language queries. Sends text to the backend
  which encodes it via CLAP and runs nearest-neighbor search against the vector
  store.
- **Waveform / Player**: Web Audio API playback with waveform display. Supports
  hover-to-preview and BPM-synced loop playback.
- **Tag Editor**: inspect and edit tags on selected samples. User corrections
  feed into the ML training loop.
- **Collection Manager**: create, rename, and populate named crates/collections.
  Session-aware grouping for drag-in batches.
- **Import Wizard**: bulk import progress, auto-tag review, and confirmation UI.
- **Graph Configuration Panel**: controls for color mapping (genre, key,
  instrument), edge criteria (shared key, BPM range, genre, producer), node
  sizing (duration, loudness), and layout algorithm selection.

### Python Sidecar (FastAPI)

The backend runs as a separate process, communicating over local HTTP. This
isolates heavy ML inference from the UI thread.

- **Audio Analysis Service**: Essentia `MusicExtractor` for BPM, key, scale,
  loudness, duration, beat positions. librosa for supplementary features.
  One-shot/loop detection via Essentia or Splice metadata.
- **Embedding Service**: CLAP encoder (laion/clap-htsat-unfused) produces
  512-dim text-audio embeddings for semantic search. PANNs (CNN14) produces
  2048-dim embeddings for similarity and downstream classification.
- **Classifier Service**: lightweight logistic regression head trained on
  user-confirmed tags over PANNs/CLAP embeddings. Predicts genre, instrument,
  mood for new samples. Retrainable on demand.
- **Splice Ingestion Service**: reads `sounds.db` (SQLite) from the Splice
  desktop app for ground-truth metadata. Merges Splice tags with audio-derived
  features.
- **Graph Computation Service**: PCA projection of embeddings to 3D coordinates
  (fast, deterministic, portable to Rust). Optional UMAP for higher-quality
  non-linear projections. Community detection (Louvain, label propagation) for
  cluster identification. Edge generation based on configurable attribute
  matching.

### Data Stores

- **SQLite (metadata)**: canonical store for sample records, tags, collections,
  projects, user edits, and analysis results. Schema designed for fast faceted
  queries.
- **Qdrant (vectors)**: local-mode vector database storing CLAP and PANNs
  embeddings per sample. Powers semantic search and similarity queries.
- **File System**: audio files remain in their original location (Splice folder,
  user folders) and are referenced by path. An optional local audio cache
  (`~/.samplegraph/audio/`) preserves copies of audio files so that playback
  and drag-to-DAW continue working if the originals are removed (e.g., Splice
  subscription lapses). Path resolution checks the original path first, then
  falls back to the cache.

## Data Flow

### Ingestion Flow

```
User drops files/folder
       |
       v
Electron detects drop --> enqueue files
       |
       v
Python sidecar processes queue:
  1. Check Splice sounds.db for existing metadata
  2. Run Essentia MusicExtractor (BPM, key, duration, etc.)
  3. Generate CLAP embedding (512-dim)
  4. Generate PANNs embedding (2048-dim)
  5. Run classifier head for genre/instrument/mood prediction
  6. Store metadata in SQLite
  7. Store embeddings in Qdrant
  8. Compute 3D coordinates via PCA (or UMAP if configured)
       |
       v
Frontend receives new nodes --> graph re-renders
```

### Search Flow

```
User types query ("dark ambient pad")
       |
       v
Backend encodes text via CLAP text encoder
       |
       v
Qdrant nearest-neighbor search on CLAP embeddings
       |
       v
Results ranked by cosine similarity, filtered by active facets
       |
       v
Frontend highlights matching nodes on the graph
```

### Drag-to-DAW Flow

```
User drags node(s) from graph
       |
       v
Renderer sends file path(s) via IPC to main process
       |
       v
Electron main calls webContents.startDrag({ file: path, icon: ... })
       |
       v
OS native drag --> DAW receives audio file
```

## Key Design Decisions

- **Files stay in place by default**: SampleGraph references audio files at their
  original paths and never moves or renames them, preserving Splice sync and
  existing folder structures. An optional audio cache copies files into
  SampleGraph-managed storage so that playback and drag-to-DAW survive if
  originals are deleted or a subscription lapses.
- **Local-first**: all processing runs locally. No cloud uploads. Audio never
  leaves the machine.
- **Sidecar over in-process**: Python ML libraries (Essentia, PyTorch, CLAP)
  are too heavy and complex for Node.js native modules. A sidecar process
  communicating over HTTP is simpler and more reliable.
- **Embeddings as first-class data**: storing both CLAP and PANNs embeddings
  enables semantic search, similarity search, auto-tagging, and 3D
  visualization from a single analysis pass.
- **3D-first visualization**: the graph is rendered in 3D by default. The
  additional spatial dimension makes clusters, relationships, and outliers
  far more legible than 2D scatter plots -- and looks significantly better.
- **PCA over UMAP for projection**: PCA is the default dimensionality
  reduction for embedding-to-3D projection. It is fast, deterministic,
  interpretable (axes often correspond to frequency content or timbre),
  and trivially portable to Rust for the compiled binary. UMAP produces
  tighter clusters but is slower, non-deterministic, and harder to port.
  UMAP is available as an optional mode for exploration.
- **Designed for Tauri migration**: the Electron + Python stack is the
  prototyping phase. The architecture is designed so that every inference
  operation can be exported to ONNX and run in a Rust binary via the `ort`
  crate. The React frontend transfers nearly 1:1 to Tauri. PCA and
  community detection algorithms have mature Rust implementations. The
  end goal is a single compiled binary under 25 MB (plus model weights).
