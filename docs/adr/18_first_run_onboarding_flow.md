# ADR 18: First-run onboarding and Rust Splice discovery

## Status

Accepted

## Context

Beta users need a populated graph without cloning the repo or copying a prebuilt
database. Splice catalog discovery existed only in Python (`ml/samplegraph/config.py`).
The UI had no empty-library messaging, no opt-in Splice import, and no guidance for
drag-in import, tag editing, or graph controls.

## Decision

- Port Splice `sounds.db` discovery to Rust (`backend/src/splice.rs`) with the same
  macOS/Windows path patterns and env overrides (`SPLICE_SOUNDS_DB`,
  `SAMPLEGRAPH_SPLICE_DB`).
- Expose Tauri commands: `get_app_status`, `discover_splice_db`,
  `import_splice_catalog`, `mark_onboarding_complete`.
- Treat **first run** as `sample_count == 0` and no `onboarding_complete` app metadata
  (existing non-empty databases skip onboarding).
- Multi-step **WelcomeFlow** overlay: Splice opt-in search/import, drag-in instructions,
  tag editing guide (when samples exist), graph navigation tour.
- Post-onboarding **empty library** state separate from filter-empty copy.

Splice catalog import merges metadata into `samplegraph.db` (read-only on Splice DB);
it then embeds every imported sample, fits the PCA transform, and stores x/y/z before
the import returns. Up to 8 workers each load their own single-threaded ONNX engine and
process whole files (decode, mel features, inference); one thread writes to the database.
The worker count is limited by CPU cores and to an eighth of system memory, at about
235 MB per engine, and the engines are freed when embedding ends. There is no separate
backfill command: importing again embeds only the samples that have no stored position.

## Consequences

- Splice import is no longer instant (about 55 seconds for 4,296 samples on an M4 Max,
  longer with fewer cores or less memory), but similar samples and the Sonic Similarity
  layout work as soon as it finishes.
- Files that cannot be decoded are reported as errors and stay in the library without
  an embedding or position.
- Canonical tag hierarchy sync for Splice tags uses raw `sample_tags` only (Rust path);
  full Python `sync_canonical_tags_for_sample` parity is not required for graph display.
- Users who skip onboarding still get empty-library hints until they add samples.

## Alternatives considered

- Larger inference batches in one session: rejected; 54-58 samples/s against 52 unbatched,
  while 8 single-threaded sessions reached 123 (model only, M4 Max).
- CoreML: rejected for now; needs a fixed batch size, reached 92 samples/s at batch 8, and
  took about 29 seconds to start.
- Auto-import Splice without opt-in: rejected for privacy and unexpected disk access.
- Keep discovery in Python sidecar: rejected; Tauri/Rust is the runtime for beta.