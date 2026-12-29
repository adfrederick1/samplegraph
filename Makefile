.PHONY: dev dev-frontend dev-tauri build test test-backend test-frontend lint clean install-ml embed train evaluate test-ml gate-a gate-b gate-c gate-d smoke rust-test rust-clippy

# Tauri desktop app (Rust state + Vite UI)
dev: dev-tauri

dev-tauri:
	npm run dev:tauri

dev-cli:
	cd src-tauri && cargo run --bin sg-cli

sg:
	node scripts/sg.mjs $(CMD)

screenshot:
	$(MAKE) sg CMD=export-png

dev-frontend:
	cd frontend && npm run dev

rust-test:
	cd src-tauri && cargo test

rust-clippy:
	cd src-tauri && cargo clippy -- -D warnings
	cd src-tauri && cargo fmt --check

gate-a: rust-test test-frontend lint test-backend test-ml

gate-b: gate-a rust-clippy
	cd frontend && npm run validate-ui || true

gate-c: gate-b

gate-d: gate-c
	$(MAKE) build
	$(MAKE) smoke

smoke:
	test -f src-tauri/target/release/samplegraph || test -f src-tauri/target/release/SampleGraph
	@echo "Tauri binary built"

# Regenerate app icons from src-tauri/icons/app-icon.svg (3-node graph)
icons:
	./scripts/generate-app-icons.sh

# Production desktop app (.app / .dmg on macOS, under src-tauri/target/release/bundle/)
build:
	npm install
	cd frontend && npm install
	npm run build:tauri

# Run all tests
test: test-backend test-frontend rust-test

# Headless UI check (requires dev stack: make dev-backend + cd frontend && npm run dev)
validate-ui:
	cd frontend && npm run validate-ui

# Integration validation (requires sg-cli on :9877 and Vite on :5173)
validate-click:
	node scripts/validate-click.mjs

validate-filters:
	node scripts/validate-filters.mjs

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