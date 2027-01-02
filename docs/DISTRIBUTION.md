# Distribution (macOS and Windows beta)

Consumer installs use signed or unsigned release artifacts from this repo.
Developers still use [SETUP.md](SETUP.md) and [RUNNING.md](RUNNING.md).

Friend-facing builds are staged under the repo-root [`release/`](../release/) folder.
Tauri still writes intermediate bundles under `backend/target/`.

## What ships

- Tauri desktop app with the Vite UI bundled inside the binary layout.
- ONNX runtime artifacts and `models/onnx/` (CLAP, preprocess JSON, classifier heads).
  PyTorch `.pt` files, `models/hf_cache/`, and the `ml/` Python toolchain are **not**
  included.
- **macOS**: `SampleGraph.app` with models under `Contents/Resources/models/onnx/`.
- **Windows**: NSIS `setup.exe` installs `SampleGraph.exe`, ONNX Runtime DLLs, and
  `models/onnx/` beside the executable.
- User library data:
  - macOS: `~/Library/Application Support/SampleGraph/samplegraph.db`
  - Windows: `%APPDATA%\SampleGraph\samplegraph.db`

## Prerequisites (maintainer machine)

### Shared

- Exported models in `models/onnx/` (`make export-onnx` after training).
- Node/npm and Rust toolchain (same as development).

### macOS beta builds

- macOS 13.4+ on Apple Silicon (primary beta architecture).
- Xcode command line tools.
- Developer ID Application certificate and App Store Connect API key for signed builds.

### Windows cross-compile from macOS

- `brew install nsis llvm`
- Add Homebrew LLVM to `PATH` (for `llvm-rc`), per `brew info llvm`.
- `rustup target add x86_64-pc-windows-msvc`
- `cargo install --locked cargo-xwin`

If cross-compile fails, build on a Windows 10/11 machine with MSVC build tools and run
`npm run build:tauri -- --bundles nsis`, then
`python3 scripts/stage_release.py windows`.

## Build commands

| Command | Output |
|---------|--------|
| `make build` / `make build-signed` | Signed, notarized macOS `.dmg` in `release/macos/` (requires `.env`). Bumps `release/beta_version.txt` on success. Master ship command; Windows signing will extend this later. |
| `make build-unsigned` | Unsigned `build-mac` plus `build-windows`; stages DMG and setup.exe under `release/` for iteration. |
| `make build-mac` | Unsigned macOS `.app` and `.dmg` only. |
| `make build-windows` | Unsigned Windows NSIS `setup.exe` only. |
| `make cleanup-dmg` | Detach leftover SampleGraph temporary DMG images (macOS). |
| `make clean-bundle` | macOS DMG cleanup plus remove prior macOS/Windows bundle outputs under `backend/target/`. |
| `make clean` | Frontend, ML, Python, and release-bundle cleanups. |

Unsigned macOS builds open on other Macs via right-click, Open. Unsigned Windows builds
may show SmartScreen ("Windows protected your PC"); choose More info, then Run anyway.

## Signing setup (macOS)

1. Copy `.env.example` to `.env`.
2. Set `APPLE_SIGNING_IDENTITY` from:

   ```bash
   security find-identity -v -p codesigning
   ```

3. In App Store Connect, create an API key with Developer access. Set `APPLE_API_KEY`,
   `APPLE_API_ISSUER`, and `APPLE_API_KEY_PATH`.
4. Run `make build`.

Windows Authenticode signing is not required for private friend builds. For public
launch, sign `SampleGraph.exe` and the setup.exe with a timestamped certificate.

Optional override while testing a release build:

```bash
export SAMPLEGRAPH_ONNX_DIR=/path/to/models/onnx
```

## Verify a build

### macOS

```bash
ls "backend/target/release/bundle/macos/SampleGraph.app/Contents/Resources/models/onnx"
ls release/macos/
```

Launch the `.app` from Finder (not `cargo run`) and import audio to confirm classifier
tags appear when models are present.

### Windows

After `make build-unsigned` or `make build-windows`:

```bash
ls release/windows/
```

Install the setup.exe on a clean Windows account and follow
[WINDOWS_VERIFY.md](WINDOWS_VERIFY.md).

## Tester install

### macOS

1. Open the `.dmg` from `release/macos/` and drag SampleGraph to Applications.
2. Launch SampleGraph (signed: normal open; unsigned: right-click, Open once).
3. Optional: install Splice, or drag folders of WAV/AIFF into the app.

### Windows

1. Run `SampleGraph_<version>_x64-setup.exe` from `release/windows/`.
2. Complete the installer (per-user install, no admin required).
3. Launch SampleGraph from the Start menu or desktop shortcut.
4. Optional: install Splice, or drag folders from File Explorer into the app.

See [DEVELOPMENT_ROADMAP.md](DEVELOPMENT_ROADMAP.md) for beta behavior (Splice sync,
drag-in, similarity UX).