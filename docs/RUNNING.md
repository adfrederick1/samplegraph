# Running SampleGraph

## Development Mode

### Start the desktop app (recommended)

```bash
make dev
```

This runs the Tauri shell with the Vite frontend and hot-reload.

### Start components individually

**UI only** (browser message unless you use mock-tauri + sg-cli):

```bash
cd frontend && npm run dev
```

**sg-cli** (dev HTTP API for validation scripts and `?mock-tauri=1`):

```bash
make dev-cli
```

Port and Vite settings live in [shared/defaults.json](../shared/defaults.json).

## Production Build

```bash
make build          # signed macOS DMG (requires .env)
make build-unsigned # unsigned macOS DMG + Windows setup.exe
make build-mac      # unsigned macOS only
make build-windows  # unsigned Windows only
```

Friend-facing artifacts land under `release/macos/` and `release/windows/`. For signing
and tester install steps, see [DISTRIBUTION.md](DISTRIBUTION.md).

### Reset library data (onboarding / clean install tests)

Release builds always use `~/Library/Application Support/SampleGraph/` — copying a new
`.app` or `.dmg` install does **not** reset your library.

```bash
# Quit SampleGraph, then:
make reset-prod-data
```

For `make dev`, if `data/samplegraph.db` exists in the repo, that file is used instead
of App Support:

```bash
make reset-dev-data
```

## Running Tests

```bash
make test
```

Runs Python tests in `ml/`, frontend Vitest, and Rust `cargo test`.

### Python only

```bash
make test-ml-pkg
```

### Frontend only

```bash
make test-frontend
```

### Rust only

```bash
make rust-test
```

## ML Workflow

Install optional ML dependencies, then embed / train / evaluate:

```bash
make install-ml
make embed
make train
make evaluate
```

## Integration validation

Requires `make dev-cli` and `cd frontend && npm run dev` (or full `make dev`):

```bash
make validate-click
make validate-filters
```

## Troubleshooting

### Tauri app won't start

- From repo root: `npm install`, then `cd frontend && npm install`
- Run `cd backend && cargo build` to surface Rust compile errors

### SampleGraph DB not found

- Dev: `data/samplegraph.db` under the repo (see `SAMPLEGRAPH_DATA_DIR` in [SETUP.md](SETUP.md))
- Release app: `~/Library/Application Support/SampleGraph/samplegraph.db` on macOS

### Drag-to-DAW not working

- Drag from a graph node in the desktop app
- Ensure the target DAW accepts OS file drops