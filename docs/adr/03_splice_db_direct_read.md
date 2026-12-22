# ADR 03: Read Splice sounds.db Directly

## Status
Accepted

## Context
Splice stores comprehensive metadata about downloaded samples in a local SQLite
database (`sounds.db`). This includes BPM, key, chord type, genre, tags, sample
type (one-shot/loop), pack information, and more. We need to decide how to
acquire this metadata for SampleGraph.

Options considered:
1. **Read sounds.db directly** (read-only SQLite connection)
2. **Re-extract all metadata from audio files** using our own analysis pipeline
3. **Use Splice's export feature** (Settings > Download logs > zip with sounds.db)
4. **Scrape the Splice web API** for metadata

## Decision
Read Splice's `sounds.db` directly in read-only mode as the primary metadata
source for Splice-sourced samples.

## Rationale

### Splice metadata is high quality
Splice's metadata comes from the original producers and Splice's own analysis
pipeline. The tags are human-curated at the pack level. BPM and key values are
verified. This is strictly better than what we could extract from audio alone.

### The DB is well-structured
The schema (discovered on this machine) has clean tables:
- `samples`: per-sample metadata with key, BPM, tags, duration, sample_type
- `packs`: pack-level metadata with genre, name, description, permalink

The `tags` field is especially rich, containing comma-separated multi-label tags
like `"drums,snares,hip hop,trap,rage"` that encode instrument, genre, and style.

### Read-only access is safe
Opening the SQLite file with `?mode=ro` and `PRAGMA query_only = ON` ensures
SampleGraph can never corrupt Splice's data. Multiple readers can coexist with
Splice's own writer.

### Auto-detection is reliable
The `sounds.db` path follows a predictable pattern:
- macOS: `~/Library/Application Support/com.splice.Splice/users/default/*/sounds.db`
- Windows: `%LOCALAPPDATA%\SpliceSettings\users\default\*\sounds.db`

Glob for the wildcard username component to handle any Splice account.

### Our analysis pipeline fills gaps
Not all metadata is in sounds.db. The per-sample `genre` column is mostly null
(1072 of 1108 samples on the developer's machine). Our audio analysis pipeline
(Essentia, CLAP, PANNs) supplements Splice data with:
- Verified BPM (second opinion)
- Spectral features (brightness, noisiness)
- Neural embeddings for similarity and semantic search
- Genre/mood/instrument predictions from ML models

### Prior art
Multiple open-source projects read sounds.db successfully:
- splorganizer (Python + sqlite3 + pandas)
- apple-loops-scripts (Python splice_db.py reader)
- splice-alt (Rust daemon + SQLite)
- splice-sample-explorer (Python build.py)
- Sample Lode Manager (Lua + SQLite bindings for REAPER)

## Consequences
- SampleGraph depends on the Splice desktop app being installed for Splice
  metadata (graceful degradation: audio analysis works without it)
- If Splice changes the sounds.db schema, our reader may break. We pin to
  known column names and handle missing columns gracefully.
- We store a copy of extracted Splice metadata in our own SQLite database to
  preserve it even if Splice is uninstalled
- Non-Splice samples go through the full audio analysis pipeline only
