# Development Roadmap

SampleGraph is a consumer desktop app: explore a Splice (or drag-in) sample
library as an interactive 3D graph, audition in place, and drag to a DAW.

**Completed phased work** (Tauri migration, graph UI, playback, presets,
Rust snapshots, ONNX ingest pipeline, and similar) lives in git history and
in [docs/adr/](adr/00_adr_library.md). This file only tracks **what is left
to ship an MVP/beta** and **what is explicitly deferred** until after launch.

Scale assumption for launch: most users stay **under ~75k samples**; brute-force
similarity search in SQLite is acceptable until complaints or profiling say
otherwise (see Planned Developments).


## MVP / beta ship (macOS)

Goal: another Mac user can install the app without a dev environment, get a
populated graph from **Splice when available** or **drag-in when not**, and
use core features (filter, color, force layout, playback, drag-to-DAW,
presets). As sounds are ingested, we will compute embeddings and PCA for sonic similarity.

### 1. Distribution binary (all runtime components) [COMPLETE]

### 2. First-run library population (Splice or drag-in) [COMPLETE]

### 3. Verify core loops on a clean Mac [OUT WITH BETA TESTERS]

- [ ] **Splice user**: install Splice + samples → launch app → graph populates
  without manual DB copy.
- [ ] **Non-Splice user**: drag folder of WAVs/AIFF → graph gains nodes;
  playback and tags from ONNX classifiers when models are present.
- [ ] **Force layout**: filters, presets, cluster labels, detail panel,
  drag-to-DAW.
- [ ] **Sonic similarity**: projection mode and similar-neighbors list when
  embeddings exist (post-import embedding pass or background job—define one
  path and document it for beta).
- [ ] **Data location**: release uses
  `~/Library/Application Support/SampleGraph/` for `samplegraph.db` per
  [SETUP.md](SETUP.md).

### 4. Beta polish

- [ ] **Docs alignment**: [README.md](../README.md) matches shipped behavior
  (no claims for semantic text search, hover preview, or runtime Essentia).
- [ ] **Cmd+F**: focus search bar ([BUGS.md](BUGS.md) / keyboard backlog).
- [ ] **Node selection**: for nearest sounds, have preview and go to sound buttons
  and show the waveform of the sound.
- [ ] **Arrow key selection**: Up and down arrow key presses should not select
  new nodes but preview the closest sounds. Enter should go to that sound and select

### 5. Explicitly out of scope for MVP/beta

- Qdrant or other vector DB (see Planned Developments).
- Windows installer (code may build; not a launch requirement).
- Universal macOS binary.


## Planned developments (scale and situation)

Work that is valuable but **not required for MVP/beta** at current library sizes.

### Improve Classifiers
- **Trigger**: None
- **Actions**:
  1. Aggregate sample packs
  2. Construct labels from pack identity (i.e. dubstep samples/pop pack) and folder hierarchy
  3. Enrich Splice training set

### Smart Key and BPM Detection
- **Trigger**: None
- **Actions**:
  1. Infer bpm from audio data
  2. Infer key from audio data
    2a. heuristic based rather than ML

### Synth Patch Auditioning

- **Trigger**: None
- **Actions**:
  1. Analyze synth patch file datasets
  2. Provide VST support
  3. Build small sample midi library
  4. Finalize patch playback through application
  5. Develop synth taxonomy (Pluck, Lead, Bass, etc.) for connected view
  6. Build latent space representation using (either bounced synth sounds or):
    - ASDR
    - Oscillators
    - Wavetables
    - FX (Filters, Distortion, Compressor settings)
  7. Decompose latent synth representation to 3D cloud
  8. Ideate Drag-To-DAW feature (can you drag patches into synths?)

### Qdrant

- **Trigger**: Users with **50k+ samples** report slow nearest-neighbor
  lookup or similarity UX on hover/selection.
- **Action**: Move embedding ANN index from SQLite full-scan to Qdrant (or
  in-process ANN), keep SQLite as source of truth for metadata and graph build;
  update ingest to dual-write vectors. Revisit [INTEGRATIONS.md](INTEGRATIONS.md)
  when triggered.

### Other deferrals

- **Cosmograph / Sigma**: extreme-scale graph rendering alternatives ([ADR 06](adr/06_3d_graph_visualization.md)).
- Alternative sample provider integrations
- Model download flow to handle model updates and reduce initial download/install size