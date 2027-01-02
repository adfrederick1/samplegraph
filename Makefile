.PHONY: dev dev-frontend dev-tauri build build-mac build-unsigned build-signed build-windows cleanup-dmg clean-frontend clean-ml clean-python clean-bundle clean test test-ml test-frontend test-scripts lint install-ml embed train evaluate test-ml gate-a gate-b gate-c gate-d smoke rust-test rust-clippy reset-prod-data reset-dev-data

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
	$(MAKE) build-unsigned
	$(MAKE) smoke

smoke:
	test -f backend/target/release/samplegraph || test -f backend/target/release/SampleGraph
	@echo "Tauri binary built"

# Regenerate app icons from backend/icons/app-icon.svg (3-node graph)
icons:
	./scripts/generate-app-icons.sh

# Signed + notarized macOS release (master ship command). Extend with Windows signing later.
# Requires .env (see .env.example). Applies release/beta_version.txt, bumps patch on success.
build:
	@test -f .env || (echo "Create .env from .env.example with Apple signing vars" && exit 1)
	$(MAKE) clean-bundle
	python3 scripts/release_version.py apply
	@bash -lc 'set -a && source .env && set +a && $(MAKE) build-mac' \
		&& python3 scripts/release_version.py bump \
		|| (echo "Build failed; release/beta_version.txt unchanged" >&2; exit 1)

build-signed: build

# Unsigned macOS + Windows for development and iteration.
build-unsigned: build-mac build-windows

# macOS .app / .dmg (unsigned). Stages DMG to release/macos/.
build-mac:
	npm install
	cd frontend && npm install
	python3 scripts/macos_dmg.py tauri-build

# Unsigned Windows NSIS installer (cross-compile on macOS via cargo-xwin).
build-windows:
	npm install
	cd frontend && npm install
	python3 scripts/windows_nsis.py build

# Detach leftover SampleGraph DMG images from a failed packaging run.
cleanup-dmg:
	python3 scripts/macos_dmg.py cleanup

# Previous release bundle: leftover mounts, SampleGraph.app, and .dmg files.
clean-bundle: cleanup-dmg
	rm -rf backend/target/release/bundle/macos/SampleGraph.app
	rm -f backend/target/release/bundle/dmg/*.dmg
	rm -rf backend/target/x86_64-pc-windows-msvc/release/bundle

clean-frontend:
	rm -rf frontend/dist frontend/dist-electron frontend/node_modules/.vite

clean-ml:
	rm -rf ml/build ml/*.egg-info

clean-python:
	find . -type d -name __pycache__ -exec rm -rf {} + 2>/dev/null || true

# Run all tests
test: test-ml-pkg test-frontend rust-test test-scripts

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

# DMG cleanup and packaging helpers
test-scripts:
	cd ml && uv run pytest ../scripts/tests -v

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
clean: clean-frontend clean-ml clean-python clean-bundle