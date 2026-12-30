# ADR 17: Bundle ONNX models in the macOS app resources

## Status

Accepted

## Context

Release builds must run CLAP embedding and classifier inference without a
developer checkout. ONNX artifacts live under `models/onnx/` (~117 MB).
PyTorch checkpoints under `models/heads/`, Hugging Face cache, and training
metrics are dev-only and must not ship. ADR 15 defines the runtime inference
layout; the beta roadmap requires a frictionless install for testers.

## Decision

- Bundle the contents of `models/onnx/` into the Tauri app via
  `bundle.resources`, copied to
  `SampleGraph.app/Contents/Resources/models/onnx/`.
- Resolve `models_onnx_dir()` in release builds from that Resources path;
  debug builds continue to use `<repo>/models/onnx/`.
- Keep `SAMPLEGRAPH_ONNX_DIR` as an override for testing alternate exports.
- Do not copy models into `~/Library/Application Support/SampleGraph/` as part
  of install; user data remains in App Support per existing `data_dir()` behavior.

## Consequences

- DMG/installer size grows by roughly the ONNX bundle size.
- Model updates require a new app build (or manual override via
  `SAMPLEGRAPH_ONNX_DIR`); a download-on-first-run flow is deferred post-MVP.
- `make build` fails if `models/onnx/` is missing locally; CI and release
  machines must have exported ONNX artifacts present before bundling.

## Alternatives considered

- **App Support copy on first launch**: avoids bloating the `.app` but adds
  first-run complexity and duplicate storage; rejected for beta simplicity.
- **Separate model downloader**: better for large or frequent model updates;
  deferred until after MVP.