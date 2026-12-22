.PHONY: dev dev-backend dev-frontend build test test-backend test-frontend lint clean

# Start both backend and frontend in development mode
dev: dev-backend dev-frontend

# Start the Python sidecar in development mode
dev-backend:
	cd backend && uv run uvicorn samplegraph.main:app --reload --port 8742

# Start the Electron + React frontend in development mode
dev-frontend:
	cd frontend && npm run dev

# Build the production application
build:
	cd backend && uv sync && uv run pip install -e .
	cd frontend && npm run build

# Run all tests
test: test-backend test-frontend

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
	rm -rf frontend/dist frontend/node_modules/.vite
	rm -rf backend/build backend/*.egg-info
	find . -type d -name __pycache__ -exec rm -rf {} + 2>/dev/null || true
