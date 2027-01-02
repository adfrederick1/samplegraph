# SampleGraph

Application for music sample organization. Looking for samples should be delightful.

SampleGraph is a desktop application that organizes music production samples as an
interactive, Obsidian-style knowledge graph. Samples become nodes; shared attributes
like key, BPM, genre, and producer become the edges that connect them. The result is
a visually striking, dynamically reconfigurable map of your entire sound library.

## Core Features

- **Drag-in ingestion** -- drop samples from Splice, your file browser, or any folder
  into SampleGraph. Bulk and single-sample workflows supported.
- **Rich metadata extraction** -- BPM, key, duration, one-shot/loop classification,
  genre, instrument, and mood detected automatically via Essentia, librosa, and
  neural audio models (PANNs, CLAP).
- **Splice integration** -- reads your local `sounds.db` directly for ground-truth
  tags, key, BPM, genre, pack info, and sample type.
- **Graph visualization** -- force-directed graph where color encodes genre, edges
  encode shared keys/BPMs/tags, and clusters form organically. Fully configurable:
  switch axes, edge criteria, and color mappings on the fly.
- **Semantic search** -- type "tropical house" or "punchy 808" and find samples by
  meaning, not just metadata, powered by CLAP text-audio embeddings.
- **Audition in place** -- click a node to play the sample. Hover to preview.
  BPM-synced loop playback for A/B comparison.
- **Drag-to-DAW** -- drag samples out of the graph directly into Ableton, Logic,
  FL Studio, or any DAW that accepts file drops.
- **Smart tagging** -- auto-suggest tags based on audio analysis; user corrections
  feed back into the model for continuous improvement.

## Project Structure

```
samplegraph/
  docs/
    adr/                  -- Architecture Decision Records
    ARCHITECTURE.md       -- System design and component overview
    DEVELOPMENT_ROADMAP.md -- Phased build plan
    INTEGRATIONS.md       -- External tools, MCPs, and libraries
    SETUP.md              -- Development environment setup
    RUNNING.md            -- How to run the application
  frontend/               -- React + TypeScript (Vite UI)
  backend/                -- Rust + Tauri (app state, SQLite, audio)
  ml/                     -- Python (embeddings, training, DB helpers)
  shared/                 -- Cross-language defaults and palette
```

## Quick Start

See [docs/SETUP.md](docs/SETUP.md) for environment setup and
[docs/RUNNING.md](docs/RUNNING.md) for running the application.

## Documentation

- [Architecture](docs/ARCHITECTURE.md) -- system design and data flow
- [Development Roadmap](docs/DEVELOPMENT_ROADMAP.md) -- phased build plan
- [Road to Release](docs/release-steps/ROAD_TO_RELEASE.md) -- beta, launch, and company admin checklist
- [Integrations](docs/INTEGRATIONS.md) -- external tools, MCPs, and libraries
- [ADR Library](docs/adr/00_adr_library.md) -- architecture decision log
