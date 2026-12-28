.PHONY: dev dev-backend dev-frontend build test test-backend test-frontend lint clean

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