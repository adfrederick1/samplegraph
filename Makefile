.PHONY: dev dev-backend dev-frontend build test test-backend test-frontend lint clean install-ml embed train evaluate test-ml

# Electron dev (spawns Python sidecar from main process)
dev: dev-frontend

# Start the Python sidecar only (API / tests); port from shared/defaults.json (override: SAMPLEGRAPH_PORT)
dev-backend:
	cd backend && uv run uvicorn samplegraph.main:app --reload --port $$(python3 -c "import json; print(json.load(open('../shared/defaults.json'))['sidecarPort'])")

# Electron + Vite renderer
dev-frontend:
	cd frontend && npm run electron:dev

# Build the production application
build:
	cd backend && uv sync
	cd frontend && npm install && npm run build

# Run all tests
test: test-backend test-frontend

# Headless UI check (requires dev stack: make dev-backend + cd frontend && npm run dev)
validate-ui:
	cd frontend && npm run validate-ui

# Run Python tests
test-backend:
	cd backend && uv run pytest -v

# Install ML optional dependencies
install-ml:
	cd backend && uv sync --extra ml

# Batch CLAP embeddings for all samples in SampleGraph DB
embed:
	cd backend && uv run python -m samplegraph.ml.embeddings

# Train classifier heads (requires embeddings)
train:
	cd backend && uv run python -m samplegraph.ml.train

# Evaluate heads on pack-stratified test split
evaluate:
	cd backend && uv run python -m samplegraph.ml.evaluate

ranking-eval:
	cd backend && uv run python -m samplegraph.ml.ranking_eval

test-ml:
	cd backend && uv run pytest tests/test_ml_pipeline.py tests/test_ml_ranking.py -v

# Run frontend tests
test-frontend:
	cd frontend && npm test

# Lint all code
lint:
	cd backend && uv run ruff check . && uv run ruff format --check .
	cd frontend && npm run lint

# Remove build artifacts
clean:
	rm -rf frontend/dist frontend/dist-electron frontend/node_modules/.vite
	rm -rf backend/build backend/*.egg-info
	find . -type d -name __pycache__ -exec rm -rf {} + 2>/dev/null || true