# Distribution (macOS beta)

Consumer installs use a signed, notarized `.dmg` produced from this repo.
Developers still use [SETUP.md](SETUP.md) and [RUNNING.md](RUNNING.md).

## What ships

- Tauri desktop app (`SampleGraph.app`) with the Vite UI bundled inside the binary layout.
- ONNX runtime artifacts under `Contents/Resources/models/onnx/` (CLAP +
  preprocess JSON + classifier heads). PyTorch `.pt` files, `models/hf_cache/`,
  and the `ml/` Python toolchain are **not** included.
- User library data: `~/Library/Application Support/SampleGraph/samplegraph.db`
  (created on first run).

## Prerequisites (maintainer machine)

- macOS 13.4+ on Apple Silicon (beta target architecture).
- Xcode command line tools.
- Exported models in `models/onnx/` (`make export-onnx` after training).
- Node/npm and Rust toolchain (same as development).
- Developer ID Application certificate in Keychain.
- App Store Connect API key (`.p8`) for notarization.

## Build commands

| Command | Output |
|---------|--------|
| `make build` / `make build-unsigned` | Release `.app` and `.dmg` under `backend/target/release/bundle/` (unsigned). Cleans leftover DMG mounts first. If only DMG packaging fails, retries that step from the existing `.app`. |
| `make build-signed` | Same, with codesign + notarization (requires `.env`). Removes the previous `.app` and `.dmg` first. A DMG retry does not notarize again. |
| `make cleanup-dmg` | Detach leftover SampleGraph temporary DMG images from this repo. |
| `make clean-bundle` | `cleanup-dmg`, then remove the previous release `.app` and `.dmg`. |
| `make clean` | Frontend, ML, Python, and release-bundle cleanups. |

Unsigned builds open on other Macs via right-click → Open; signed builds pass
Gatekeeper without that step.

## Signing setup

1. Copy `.env.example` to `.env`.
2. Set `APPLE_SIGNING_IDENTITY` from:

   ```bash
   security find-identity -v -p codesigning
   ```

3. In App Store Connect → Users and Access → Integrations → Keys, create an
   API key with Developer access. Set `APPLE_API_KEY`, `APPLE_API_ISSUER`, and
   `APPLE_API_KEY_PATH` to the key id, issuer UUID, and path to the `.p8` file.
4. Run `make build-signed`.

Tauri reads these environment variables during `tauri build`. They are not
compiled into the app.

Optional override while testing a release build:

```bash
export SAMPLEGRAPH_ONNX_DIR=/path/to/models/onnx
```

## Verify a build

```bash
# ONNX files inside the bundle
ls "backend/target/release/bundle/macos/SampleGraph.app/Contents/Resources/models/onnx"

# Signing (signed build only)
codesign -dv --verbose=4 "backend/target/release/bundle/macos/SampleGraph.app"
spctl -a -vv "backend/target/release/bundle/macos/SampleGraph.app"
```

Launch the `.app` from Finder (not `cargo run`) and import audio to confirm
classifier tags appear when models are present.

## Tester install

1. Open the `.dmg` and drag SampleGraph to Applications.
2. Launch SampleGraph (signed build: normal open; unsigned: right-click → Open once).
3. Optional: install Splice so the app can auto-import from `sounds.db`, or
   drag folders of WAV/AIFF into the app.

See the beta checklist in [DEVELOPMENT_ROADMAP.md](DEVELOPMENT_ROADMAP.md) for
full first-run behavior (Splice sync, drag-in, similarity UX).