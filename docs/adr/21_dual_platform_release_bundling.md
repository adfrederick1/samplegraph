# ADR 21: Dual-platform ONNX bundling and root release artifacts

## Status

Accepted

## Context

Beta distribution started on macOS with DMGs under `backend/target/release/bundle/`.
Windows friends need the same runtime: ONNX weights and classifier heads inside the
shipped app, without a developer checkout. ADR 17 defined macOS Resources layout only.
Public senders also need friend-facing binaries at a stable repo-root path.

## Decision

- Keep bundling `models/onnx/` through Tauri `bundle.resources` on every platform.
- Resolve release `models_onnx_dir()` from the installed executable:
  - macOS: `SampleGraph.app/Contents/Resources/models/onnx`
  - Windows and other layouts: `<exe_dir>/models/onnx` (NSIS install layout)
- Ship Windows as an unsigned NSIS `setup.exe` with WebView2 `embedBootstrapper` and
  per-user install (`currentUser`) so friends do not need admin.
- Cross-compile Windows installers on macOS with `cargo-xwin` and target
  `x86_64-pc-windows-msvc` (`make build-windows`).
- Copy friend-facing artifacts into repo-root `release/`:
  - `release/macos/SampleGraph_<version>_<arch>.dmg`
  - `release/windows/SampleGraph_<version>_x64-setup.exe`
- Continue ignoring built artifacts in `release/` via `.gitignore`; keep
  `release/beta_version.txt` as a local maintainer version source.

## Consequences

- Windows and macOS release builds both require `models/onnx/` present before build.
- ONNX path resolution must stay aligned with Tauri resource mapping
  (`../models/onnx/*` -> `models/onnx/`).
- Mac cross-compile can fail on toolchain gaps; native Windows `tauri build --bundles nsis`
  remains a fallback with the same staging script.
- SmartScreen will warn on unsigned Windows installers until Authenticode signing exists.
  Planned approach: [ADR 22](22_azure_artifact_signing.md).

## Alternatives considered

- **Build only on Windows**: rejected for maintainer workflow; Mac cross-compile is the
  primary path with Windows fallback.
- **Portable zip instead of setup.exe**: rejected; friends want one double-click install.
- **Hide models inside SampleGraph.exe**: rejected; CLAP loads ONNX via file paths and
  sidecar `.onnx.data` weights.