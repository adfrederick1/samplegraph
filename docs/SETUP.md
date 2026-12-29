# Setup

Development environment setup for SampleGraph.

## Prerequisites

### System Requirements
- **macOS** 13.0+ (Apple Silicon or Intel) or **Windows** 10+
- **Node.js** 20+ and npm
- **uv** 0.5+ (Python package and project manager)
- **Splice desktop app** installed with samples downloaded (optional but recommended)

### Install uv

```bash
curl -LsSf https://astral.sh/uv/install.sh | sh
```

Or via Homebrew:

```bash
brew install uv
```

### Verify Prerequisites

```bash
node --version    # should be 20+
npm --version     # should be 10+
uv --version      # should be 0.5+
```

You do not need a system Python installation. uv manages its own Python
versions and virtual environments.

## Clone and Install

```bash
git clone <repo-url> samplegraph
cd samplegraph
```

### Frontend (Electron + React)

```bash
cd frontend
npm install
cd ..
```

### Backend (Python + FastAPI)

```bash
cd backend
uv sync
cd ..
```

This creates a `.venv`, installs the pinned Python version, and resolves all
dependencies from `pyproject.toml` and `uv.lock`. No manual venv creation
or activation needed for most commands.

### Core Python Dependencies

Defined in `backend/pyproject.toml`. Key packages:

```
fastapi
uvicorn
essentia
librosa
qdrant-client
umap-learn
numpy
scipy
scikit-learn
pydantic
ruff           # linting and formatting
pytest         # testing
```

For ML/embedding features (can be deferred to later phases):

```
torch
transformers           # for CLAP model loading
panns-inference        # for PANNs CNN14 embeddings
```

### Adding or Updating Dependencies

```bash
cd backend

# Add a new dependency
uv add <package>

# Add a dev dependency
uv add --dev <package>

# Update the lockfile after manual pyproject.toml edits
uv lock

# Upgrade a specific package
uv lock --upgrade-package <package>
```

Always commit both `pyproject.toml` and `uv.lock` together.

## Splice Integration

SampleGraph reads your Splice metadata directly. No manual export needed.

### Automatic Detection

On first launch, SampleGraph searches for `sounds.db` at the default locations:

- **macOS**: `~/Library/Application Support/com.splice.Splice/users/default/*/sounds.db`
- **Windows**: `%LOCALAPPDATA%\SpliceSettings\users\default\*\sounds.db`

### Manual Configuration

If automatic detection fails, you can:

1. Open Splice desktop app > Settings > Download logs
2. Extract `sounds.db` from the downloaded zip
3. Point SampleGraph to the extracted file in Settings

### Splice Sample Files

Samples are read in place from your Splice folder (default `~/Splice/sounds/packs/`).
SampleGraph never moves or renames these files.

## MCP Servers (for Cursor development)

The project includes `.cursor/mcp.json` with pre-configured MCP servers.
These are only used during development with Cursor, not at runtime.

### Install MCP Dependencies

The audiojs and SQLite MCPs use npx (auto-installed). The Qdrant MCP uses
uvx (bundled with uv):

```bash
# Verify uvx is available (installed with uv)
uvx --version
```

### Verify MCPs

After opening the project in Cursor, the MCP servers should connect
automatically. Check the MCP panel in Cursor settings to confirm they
are running.

## Environment Variables

No environment variables are required for basic development. Optional:

| Variable | Default | Description |
|----------|---------|-------------|
| `SAMPLEGRAPH_SPLICE_DB` | auto-detected | Override path to Splice sounds.db |
| `SAMPLEGRAPH_DATA_DIR` | `<repo>/data` (dev) or `~/Library/Application Support/SampleGraph` (release app) | Directory containing `samplegraph.db` |
| `SAMPLEGRAPH_PORT` | `8742` | Legacy; unused by the Tauri desktop app |

### Installed macOS app

Release builds store the database at `~/Library/Application Support/SampleGraph/samplegraph.db`. After `make build`, copy your dev database once if you want the same graph in the installed app:

```bash
mkdir -p ~/Library/Application\ Support/SampleGraph
cp data/samplegraph.db ~/Library/Application\ Support/SampleGraph/
```
