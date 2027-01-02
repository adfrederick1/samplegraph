# Integrations

External tools, libraries, and services used in SampleGraph. Sections marked
**deferred** are not part of the shipped desktop app today.

## Runtime stack

### Tauri 2
- **What**: desktop shell wrapping the Vite UI and Rust backend
- **Use case**: IPC, native drag-to-DAW, bundling ONNX resources, macOS/Windows installers
- **Docs**: https://v2.tauri.app/

### ONNX Runtime (`ort` in Rust)
- **What**: in-process inference for bundled `models/onnx/` weights
- **Use case**: CLAP audio embeddings and classifier heads during ingest
- **See**: ADR 15, ADR 17

### rodio
- **What**: Rust audio playback
- **Use case**: click-to-audition and similar-sample preview in the desktop app

### SQLite (`rusqlite`)
- **What**: local `samplegraph.db` for samples, tags, embeddings, presets, graph cache

## Splice integration

### sounds.db
- **What**: SQLite database maintained by the Splice desktop app
- **Location (macOS)**: `~/Library/Application Support/com.splice.Splice/users/default/<username>/sounds.db`
- **Location (Windows)**: `%LOCALAPPDATA%\SpliceSettings\users\default\<username>\sounds.db`
- **Rust**: discovery and catalog import (ADR 03, ADR 18)

### Sample files on disk
- **Location (typical)**: `~/Splice/sounds/packs/<Pack Name>/...`
- **Formats**: `.wav`, `.aif`, `.mp3`, `.flac`
- **Important**: do not move or rename files in the Splice folder; it breaks Splice sync.

**`packs.genre`** (joined via `pack_uuid`) is the most reliable genre source; per-sample
`genre` on Splice rows is often empty. **`tags`** is the richest per-sample metadata field.

See ADR 03 for the full import strategy.

## CLAP and classifiers (offline train, ONNX at runtime)

### CLAP (Contrastive Language-Audio Pretraining)
- **Model**: `laion/clap-htsat-unfused` (exported to ONNX for Rust)
- **What**: 512-dimensional audio embeddings
- **Shipped use**: sonic similarity neighbors, projection layout (PCA coordinates)
- **Deferred**: text-query semantic search in the search bar (roadmap)

### Classifier heads
- **What**: pack-stratified MLP heads on frozen CLAP embeddings (ADR 10)
- **Shipped use**: genre/instrument-style tags at ingest for graph color and filters
- **Training**: `make train` in `ml/`; weights under `models/onnx/`

## Graph visualization

### react-force-graph-3d
- **What**: 3D force-directed graph for the primary UI (ADR 06)
- **Docs**: https://github.com/vasturiano/react-force-graph

### Sigma.js / Cosmograph (**deferred**)
- **Use case**: possible upgrade for very large libraries (ADR 06)

### UMAP (**deferred** at runtime)
- **Use case**: optional alternate projection; PCA is the default shipped layout (ADR 04)

## Offline ML toolchain (`ml/`)

Used on developer machines only, not bundled in the consumer app:

- **PyTorch / transformers**: CLAP export and training
- **uv**: Python environment (`make embed`, `make train`, `make evaluate`)

Essentia, librosa, and PANNs were explored in early ADRs but are **not** in the
current ingest pipeline.

## Vector database (**deferred**)

### Qdrant
- **Trigger**: slow nearest-neighbor at scale (roadmap: 50k+ samples)
- **Today**: embeddings and similarity live in SQLite

## MCP servers (development tooling)

See `.cursor/mcp.json` for configured MCP servers.

### SQLite MCP
- **Purpose**: inspect Splice `sounds.db` or `samplegraph.db` during development

### audiojs/audio, Figma MCP
- **Purpose**: optional dev assistance (analysis, design-to-code)

## Open-source references

- **[splorganizer](https://github.com/ebai101/splorganizer)**: Splice sounds.db organization
- **[splice-alt](https://github.com/erelsop/splice-alt)**: Rust + Splice metadata
- **[sample-tagger](https://github.com/CliveBanner/sample-tagger)**: CLAP-centric tagging ideas
- **[music-CLAP](https://github.com/GabinVr/music-CLAP)**: custom CLAP training pipeline reference

## Competitive landscape (shipped vs marketed)

| Capability | SampleGraph today |
|------------|-------------------|
| Force graph with shared-attribute edges | Yes |
| Sonic similarity (CLAP embeddings) | Yes |
| Tag/name token search | Yes |
| Semantic natural-language search | No (planned) |
| Auto-tags from classifiers | Yes (ingest) |
| Native drag-to-DAW | Yes |

SampleGraph's differentiator is the relational graph (explicit edges, presets, filters)
plus local-first ingest from Splice or drag-in folders.