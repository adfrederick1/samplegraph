# Architecture

## Overview

SampleGraph is a **Tauri 2** desktop app. The **Rust backend** owns application state:
SQLite, graph build, filters, audio playback, and drag-to-DAW. The **React** frontend
renders the 3D graph and control panel. **Python** under `ml/` is offline tooling for
CLAP embeddings, classifier training, and evaluation; it is not a runtime sidecar.

```
+-------------------------------------------------------------+
|                    Tauri (SampleGraph)                      |
|  +------------------------+    +---------------------------+ |
|  | React frontend (Vite) |    | Rust library (backend/)   | |
|  | 3D graph, filters, UI |<-->| SQLite, graph, audio, IPC | |
|  +------------------------+    +---------------------------+ |
+-------------------------------------------------------------+
              |
              v (offline CLI)
+-------------------------------------------------------------+
| ml/ -- samplegraph package: embeddings, train, evaluate     |
| shared/schema.sql + models/ weights (gitignored)            |
+-------------------------------------------------------------+
```

## Layout

| Path | Role |
|------|------|
| `backend/` | Rust crate: Tauri commands, `sg-cli` dev server, SQLite |
| `frontend/` | React 19 + Vite + react-force-graph-3d |
| `ml/` | Python: DB helpers, CLAP pipeline, tests |
| `shared/` | `defaults.json`, `palette.json` (ports, BPM limits, colors) |
| `data/` | Local `samplegraph.db` (gitignored) |

SQLite schema is defined in [ml/samplegraph/db/schema.sql](../ml/samplegraph/db/schema.sql)
and compiled into Rust via `include_str!`.

## Data flow

### Runtime (desktop)

1. Tauri loads `AppState` and opens `samplegraph.db`.
2. Frontend calls Tauri commands (`bridge.ts`) for snapshots, filters, playback, presets.
3. Rust rebuilds graph snapshots (nodes, links, colors, legend) and returns JSON to the UI.
4. Audio reads files from sample `local_path` via `rodio`.

### ML (developer machine)

1. `make embed` runs CLAP over samples in the DB.
2. `make train` / `make evaluate` train and score pack-stratified classifier heads.
3. Artifacts live under repo-root `models/` (gitignored).

### Dev automation

`sg-cli` exposes the same invoke surface over HTTP on `cliDevPort` (default 9877) so
Puppeteer scripts can drive `?mock-tauri=1` without the full Tauri shell.

## Design notes

- **Local-first**: audio and metadata stay on the machine.
- **Rust as source of truth** for graph state, default edges/filters, and node colors.
- **Shared JSON** for cross-language constants (ports, BPM max, palette, default model id).
- **3D graph** is the primary visualization (see ADR 06).