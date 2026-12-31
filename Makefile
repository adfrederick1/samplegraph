.PHONY: dev dev-frontend dev-tauri build build-unsigned build-signed test test-ml test-frontend lint clean install-ml embed train evaluate test-ml gate-a gate-b gate-c gate-d smoke rust-test rust-clippy reset-prod-data reset-dev-data

# Release install data (shared by every SampleGraph.app copy on this Mac)
SAMPLEGRAPH_APP_SUPPORT := $(HOME)/Library/Application Support/SampleGraph

# Tauri desktop app (Rust state + Vite UI)
dev: dev-tauri

dev-tauri:
	npm run dev:tauri

dev-cli:
	cd backend && cargo run --bin sg-cli

sg:
	node scripts/sg.mjs $(CMD)

screenshot:
	$(MAKE) sg CMD=export-png

dev-frontend:
	cd frontend && npm run dev

rust-test:
	cd backend && cargo test

rust-clippy:
	cd backend && cargo clippy -- -D warnings
	cd backend && cargo fmt --check

gate-a: rust-test test-frontend lint test-ml-pkg test-ml

gate-b: gate-a rust-clippy
	cd frontend && npm run validate-ui || true

gate-c: gate-b

gate-d: gate-c
	$(MAKE) build
	$(MAKE) smoke

smoke:
	test -f backend/target/release/samplegraph || test -f backend/target/release/SampleGraph
	@echo "Tauri binary built"

# Regenerate app icons from backend/icons/app-icon.svg (3-node graph)
icons:
	./scripts/generate-app-icons.sh

# Production desktop app (.app / .dmg on macOS, under backend/target/release/bundle/)
build: build-unsigned

build-unsigned:
	npm install
	cd frontend && npm install
	npm run build:tauri

# Signed + notarized release (Developer ID). Set vars in .env (see .env.example).
build-signed:
	@test -f .env || (echo "Create .env from .env.example with Apple signing vars" && exit 1)
	bash -lc 'set -a && source .env && set +a && $(MAKE) build-unsigned'

# Run all tests
test: test-ml-pkg test-frontend rust-test

# Headless UI check (requires Tauri dev stack)
validate-ui:
	cd frontend && npm run validate-ui

# Integration validation (requires sg-cli on :9877 and Vite on :5173)
validate-click:
	node scripts/validate-click.mjs

validate-filters:
	node scripts/validate-filters.mjs

# Run Python tests
test-ml-pkg:
	cd ml && uv run --extra ml python -m pytest -v

# Install ML optional dependencies
install-ml:
	cd ml && uv sync --extra ml

# Batch CLAP embeddings for all samples in SampleGraph DB
embed:
	cd ml && uv run python -m samplegraph.ml.embeddings

# Train classifier heads (requires embeddings)
train:
	cd ml && uv run python -m samplegraph.ml.train

export-onnx:
	cd ml && uv run --extra ml python -m samplegraph.ml.export_onnx

bench-pipeline:
	cd backend && SAMPLEGRAPH_REPO="$(CURDIR)" cargo run --release --bin bench_pipeline

clean-nonsplice:
	cd ml && uv run python -m samplegraph.scripts.remove_nonsplice_samples

clean-nonsplice-dry:
	cd ml && uv run python -m samplegraph.scripts.remove_nonsplice_samples --dry-run

# Evaluate heads on pack-stratified test split
evaluate:
	cd ml && uv run python -m samplegraph.ml.evaluate

ranking-eval:
	cd ml && uv run python -m samplegraph.ml.ranking_eval

test-ml:
	cd ml && uv run pytest tests/test_ml_pipeline.py tests/test_ml_ranking.py -v

# Run frontend tests
test-frontend:
	cd frontend && npm test

# Lint all code
lint:
	cd ml && uv run ruff check . && uv run ruff format --check .
	cd frontend && npm run lint

# Wipe release app library DB and screenshots (quit SampleGraph first).
# Every built .app uses this path, not the bundle you copied from.
reset-prod-data:
	@echo "Removing $(SAMPLEGRAPH_APP_SUPPORT)"
	rm -rf "$(SAMPLEGRAPH_APP_SUPPORT)"
	@echo "Next launch shows first-run onboarding (empty library)."

# Wipe repo-local dev database (make dev prefers data/samplegraph.db when present).
reset-dev-data:
	rm -f data/samplegraph.db data/samplegraph.db-wal data/samplegraph.db-shm
	@echo "Removed repo data/samplegraph.db"

# Remove build artifacts
clean:
	rm -rf frontend/dist frontend/dist-electron frontend/node_modules/.vite
	rm -rf ml/build ml/*.egg-info
	find . -type d -name __pycache__ -exec rm -rf {} + 2>/dev/null || true