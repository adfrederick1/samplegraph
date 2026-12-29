# ADR 11: Post-Electron repository layout and shared constants

## Status

Accepted

## Context

SampleGraph migrated from Electron + Python FastAPI sidecar to Tauri + Rust for runtime
state. Directory names (`src-tauri/`, `backend/` for Python) and duplicated constants
(ports, BPM limits, palette, CLAP model id) no longer matched how the app is built and
shipped.

## Decision

1. **Rename directories**
   - `src-tauri/` -> `backend/` (Rust / Tauri application)
   - `backend/` (Python) -> `ml/` (offline ML and shared SQLite schema source)

2. **Remove dead Electron/FastAPI paths**
   - Drop FastAPI dependencies and frontend `api.ts` HTTP client
   - Remove broken ingest hook from `embed` CLI; ingest happens in the desktop app

3. **Centralize cross-language values**
   - [shared/defaults.json](../../shared/defaults.json): ports, BPM min/max, default CLAP registry model id
   - [shared/palette.json](../../shared/palette.json): pastel colors and instrument tag list
   - Rust reads both via `include_str!`; Python and TypeScript read from the same files

4. **Defer unmapped-tag review UI** until matching Tauri commands exist (previously FastAPI-only).

## Consequences

- Makefile and npm scripts reference `backend/` for Rust and `ml/` for Python
- New contributors see a single runtime backend (Rust) and a clear ML folder
- Changing ports or palette requires editing shared JSON and rebuilding affected targets
- ADRs 01-02 remain historical; current architecture is documented in ARCHITECTURE.md