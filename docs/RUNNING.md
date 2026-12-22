# Running SampleGraph

## Development Mode

### Start Everything (Recommended)

```bash
make dev
```

This starts both the Python backend and Electron frontend in development mode
with hot-reload.

### Start Components Individually

**Backend** (Python sidecar):

```bash
cd backend
uv run uvicorn samplegraph.main:app --reload --port 8742
```

The API will be available at `http://localhost:8742`. API docs at
`http://localhost:8742/docs`.

**Frontend** (Electron + React):

```bash
cd frontend
npm run dev
```

This starts the Vite dev server and Electron in development mode.

## Production Build

```bash
make build
```

This creates a distributable Electron app with the Python sidecar bundled.

## Running Tests

```bash
make test
```

Runs both Python (pytest) and frontend (vitest) test suites.

### Backend Tests Only

```bash
cd backend
uv run pytest
```

### Frontend Tests Only

```bash
cd frontend
npm test
```

## Common Development Tasks

### Import Splice Library

On first launch, SampleGraph detects your Splice installation and offers to
import your library. You can also trigger this manually:

1. Open SampleGraph
2. Go to Settings > Splice Integration
3. Click "Import Splice Library"
4. Wait for analysis to complete (approximately 1 minute per 100 samples)

### Re-analyze Samples

If you want to regenerate embeddings or re-run audio analysis:

```bash
cd backend
uv run python -m samplegraph.cli reanalyze --all
```

### Export Metadata

To export your SampleGraph metadata as JSON:

```bash
cd backend
uv run python -m samplegraph.cli export --format json --output samples.json
```

## Troubleshooting

### Python sidecar won't start
- Run `uv sync` in the `backend/` directory to ensure dependencies are installed
- Verify `essentia` installed correctly: `uv run python -c "import essentia"`
- On Apple Silicon, ensure uv is using a native ARM Python build:
  `uv run python -c "import platform; print(platform.machine())"`

### Splice DB not found
- Verify Splice desktop app is installed and you've downloaded at least one sample
- Check the path manually:
  `ls ~/Library/Application\ Support/com.splice.Splice/users/default/*/sounds.db`
- Use `SAMPLEGRAPH_SPLICE_DB` env var to set the path explicitly

### Drag-to-DAW not working
- Ensure the DAW is running and has a track/timeline visible
- Drag must originate from a graph node (not the sidebar list yet)
- On macOS, Accessibility permissions may be required

### Graph is slow with many samples
- For 10k+ samples, the 3D instanced renderer should handle it -- verify
  instanced meshes are enabled in Settings > Graph > Renderer
- Reduce edge density by filtering to fewer relationship types
- Use PCA projection mode instead of force-directed layout for faster rendering
