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

### 1. Distribution binary (all runtime components)

- [x] **Release build artifact**: `make build` produces installable `.app` /
  `.dmg` under `backend/target/release/bundle/`; consumer install in
  [DISTRIBUTION.md](DISTRIBUTION.md).
- [x] **ONNX models at runtime**: Release resolves bundled
  `Contents/Resources/models/onnx/`; dev uses repo path; `SAMPLEGRAPH_ONNX_DIR`
  override. See [ADR 15](adr/15_onnx_inference_pipeline.md),
  [ADR 17](adr/17_onnx_bundle_in_app_resources.md).
- [x] **Ship model weights**: CLAP ONNX + preprocess JSON + classifier
  heads (~hundreds of MB). Bundled via Tauri `bundle.resources`.
- [x] **Production shell settings**: Tauri devtools off in release (`make dev`
  uses `--features devtools`); version id `com.samplegraph` in Tauri config.
- [x] **Gatekeeper**: `make build-signed` + `.env.example` for Developer ID sign +
  notarize; unsigned `make build` documented in [DISTRIBUTION.md](DISTRIBUTION.md).
- [x] **Architecture**: ship **Apple Silicon** build for beta; universal
  (Intel + ARM) and Windows are post-MVP unless explicitly prioritized.

### 2. First-run library population (Splice or drag-in)

- [x] **Auto-detect Splice `sounds.db`**: Opt-in search via `discover_splice_db`
  (macOS/Windows paths, env overrides). Rust port in `backend/src/splice.rs`.
  See [ADR 03](adr/03_splice_db_direct_read.md), [ADR 18](adr/18_first_run_onboarding_flow.md).
- [x] **Catalog import into `samplegraph.db`**: `import_splice_catalog` merges
  metadata; fingerprint stored via `mark_synced`. Incremental re-import on
  user action; launch-time auto-sync deferred.
- [x] **No Splice path**: Empty-library UI plus drag/drop via existing ingest.
- [x] **First-run UX**: `WelcomeFlow` (Splice opt-in, drag-in, tags, graph tour).
- [ ] **Full Audio Cache**: To protect against vendor lock-in, save audio files
  in database. Consolidates samples to same organization from disparate folders.
  ([ADR 07](adr/07_audio_file_preservation.md)).
- [ ] **CLAP embedding optimization**: Improve batching logic to improve the big model inference.
  Leverage GPU for the classifier head inference even though they are not the bottleneck.

### 3. Verify core loops on a clean Mac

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


## Post-MVP: product and quality

- **Classifier quality** ([Phase 8 notes in git]): genre head confusion,
  instrument edge cases, whether to keep or reshape “character” / misc tags.
- **Keyboard**: Cmd+G graph/list toggle if list view returns.
- **Rendering scale**: `optimizeLinkRendering` / `optimizeNodeRendering` if
  draw-call budget hurts large libraries before Qdrant.
- **Rust-native BPM/key** for non-Splice samples without Splice metadata
  (7.3-class gaps).
- **Auto-tag accept/reject UI** for classifier suggestions.


## Planned developments (scale and situation)

Work that is valuable but **not required for MVP/beta** at current library sizes.

### Qdrant

- **Trigger**: Users with **50k+ samples** report slow nearest-neighbor
  lookup or similarity UX on hover/selection.
- **Action**: Move embedding ANN index from SQLite full-scan to Qdrant (or
  in-process ANN), keep SQLite as source of truth for metadata and graph build;
  update ingest to dual-write vectors. Revisit [INTEGRATIONS.md](INTEGRATIONS.md)
  when triggered.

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

### Other deferrals

- **Cosmograph / Sigma**: extreme-scale graph rendering alternatives ([ADR 06](adr/06_3d_graph_visualization.md)).
- Alternative sample provider integrations
- Model download flow to handle model updates and reduce initial download/install size