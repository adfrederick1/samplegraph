# ADR 01: Electron Over Tauri for Desktop Shell (Prototyping Phase)

## Status
Accepted (with planned migration to Tauri -- see ADR 05)

## Context
SampleGraph needs a desktop application shell to provide native OS integration,
particularly drag-and-drop of audio files into DAWs. The two leading options are
Electron (Chromium + Node.js) and Tauri (system webview + Rust backend).

Key requirements:
- **Native file drag-out** to DAWs (Ableton, Logic, FL Studio, etc.)
- Mature React/TypeScript ecosystem support
- Reliable IPC between renderer and a Python sidecar process
- Cross-platform (macOS primary, Windows secondary)

## Decision
Use Electron.

## Rationale

### Drag-to-DAW is a solved problem in Electron
Electron's `webContents.startDrag({ file, icon })` API is confirmed working for
dragging audio files directly into Ableton Live, Logic Pro, FL Studio, and other
DAWs. Multiple production apps use this. On macOS, Electron uses native
`NSDraggingItem` with file URLs, so DAWs recognize the file type correctly.

Tauri's `startDragging` API also supports file drag-out, but has less
community validation specifically for DAW integration, and the behavior can
differ across macOS (WKWebView) and Windows (WebView2).

### Ecosystem maturity
Electron has a much larger ecosystem of plugins, examples, and community
knowledge. Many existing audio tools (AudioMap Mini, Vibseek Studio) are built
on Electron, providing proven reference implementations.

### Python sidecar management
Electron's Node.js main process makes it straightforward to spawn and manage a
Python child process via `child_process.spawn()`. Communication over local HTTP
(FastAPI) is simple and debuggable.

### Trade-offs accepted
- Larger bundle size (~150MB vs ~10MB for Tauri)
- Higher memory usage
- Chromium update overhead

These are acceptable for a desktop production tool where users expect
professional-grade applications.

## Consequences
- Bundle size will be ~150-200MB including Chromium
- Memory baseline will be ~100-200MB
- Strong MCP tooling available for development (electron-mcp, mcp-app-desktop)
- Electron is the prototyping shell; production distribution targets Tauri + Rust
  for a ~15-25 MB binary with ~30 MB memory baseline (see ADR 05)
- The React frontend is designed to be shell-agnostic, with IPC calls abstracted
  behind a thin adapter layer to minimize the Tauri migration cost
