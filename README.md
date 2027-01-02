# SampleGraph

Looking for samples should be delightful. Clicking through files to hear hundreds of
kicks is a thing of the past with SampleGraph.

SampleGraph is a desktop application that organizes music production samples as an
interactive, Obsidian-style knowledge graph. Samples become nodes; shared attributes
like key, BPM, genre, and producer become the edges that connect them. The result is
a visually striking, dynamically reconfigurable map of your entire sound library.

## Core Features

- **Drag-in ingestion** -- auto-ingest samples from Splice, drag in files from your
  file browser, or any folder into SampleGraph. Bulk and single-sample workflows supported.
- **Rich metadata** -- BPM, key, duration, type, genre, and tags from Splice catalog
  data where available; ingest-time ONNX inference (CLAP embeddings and classifier heads)
  for sonic similarity, colors, and auto-tag suggestions on import.
- **Graph visualization** -- force-directed 3D graph where color encodes genre, edges
  encode shared keys/BPMs/tags, and clusters form organically. Fully configurable:
  switch axes, edge criteria, color mappings, and projection layout on the fly.
- **Search** -- find samples by name, pack, and tag tokens in the filter bar (not
  semantic text search yet).
- **Audition in place** -- click a node to play the sample. Hover shows metadata in the
  detail panel and prefetches waveform and similar neighbors.
- **Similar samples** -- top embedding neighbors for the selected sound; audition in
  place without leaving the list.
- **Drag-to-DAW** -- drag samples out of the graph directly into Ableton, Logic,
  FL Studio, or any DAW that accepts file drops.

## Project Structure

```
samplegraph/
  Makefile                -- dev (Tauri), test, ML embed/train, release builds
  package.json            -- Tauri CLI (repo root)
  backend/                -- Rust + Tauri 2: SQLite, graph, ingest, rodio playback, ONNX
  frontend/               -- React 19 + Vite + react-force-graph-3d UI
  ml/                     -- Offline Python: CLAP export, train/eval, schema helpers (uv)
  models/                 -- ONNX and training artifacts (gitignored; bundled at build)
  shared/                 -- Cross-language defaults, palette, tag hierarchy seed
  data/                   -- Local samplegraph.db for dev (gitignored)
  scripts/                -- Release packaging, sg.mjs CLI, UI validation
  release/                -- Version pin + staged installers (macOS DMG / Windows NSIS)
  assets/                 -- Branding (logo)
  docs/
    adr/                  -- Architecture Decision Records
    release-steps/        -- Beta and launch checklists
    ARCHITECTURE.md       -- System design
    SETUP.md, RUNNING.md, DISTRIBUTION.md
    DEVELOPMENT_ROADMAP.md
    INTEGRATIONS.md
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