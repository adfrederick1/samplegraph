# Setup

Development environment setup for SampleGraph.

## Prerequisites

### System requirements

- **macOS** 13.0+ (Apple Silicon or Intel) or **Windows** 10+
- **Node.js** 20+ and npm
- **Rust** 1.77+ and Cargo (for Tauri)
- **uv** 0.5+ (Python package manager for ML tooling)
- **Splice desktop app** with samples downloaded (optional but recommended for metadata)

### Install uv

```bash
curl -LsSf https://astral.sh/uv/install.sh | sh
```

Or via Homebrew:

```bash
brew install uv
```

### Verify prerequisites

```bash
node --version    # 20+
npm --version     # 10+
rustc --version   # 1.77+
uv --version      # 0.5+
```

## Clone and install

```bash
git clone <repo-url> samplegraph
cd samplegraph
npm install
cd frontend && npm install && cd ..
```

### Python (ML pipeline and DB helpers)

```bash
cd ml
uv sync
cd ..
```

For training and embedding:

```bash
make install-ml
```

Dependencies are listed in [ml/pyproject.toml](../ml/pyproject.toml). Optional `ml` extra includes PyTorch, transformers, and scikit-learn.

### Rust (Tauri backend)

```bash
cd backend
cargo fetch
cd ..
```

## Splice integration

SampleGraph reads Splice `sounds.db` during ingest in the desktop app.

**macOS**: `~/Library/Application Support/com.splice.Splice/users/default/*/sounds.db`

**Windows**: `%LOCALAPPDATA%\SpliceSettings\users\default\*\sounds.db`

Override with `SPLICE_SOUNDS_DB` or `SAMPLEGRAPH_SPLICE_DB`.

## Environment variables

| Variable | Default | Description |
|----------|---------|-------------|
| `SAMPLEGRAPH_DATA_DIR` | `<repo>/data` (debug) or app support dir (release) | Directory for `samplegraph.db` |
| `SAMPLEGRAPH_SPLICE_DB` | auto-detected | Path to Splice `sounds.db` |
| `SAMPLEGRAPH_PORT` | `8742` (legacy) | Unused by Tauri; kept for old tooling |
| `SAMPLEGRAPH_REPO` | current directory | Repo root for Rust path discovery |

Shared ports and limits: [shared/defaults.json](../shared/defaults.json).

### Installed macOS app

```bash
mkdir -p ~/Library/Application\ Support/SampleGraph
cp data/samplegraph.db ~/Library/Application\ Support/SampleGraph/
```

## MCP servers (Cursor development)

See `.cursor/mcp.json` for optional dev MCP servers. They are not required at runtime.