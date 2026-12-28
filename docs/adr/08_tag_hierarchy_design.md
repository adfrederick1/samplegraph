# ADR 08: Tag Hierarchy and Phase 4 Organization

## Status

Accepted

## Context

Splice stores sample tags as a flat comma-separated list mixing genres, instruments,
sonic adjectives, and pack-specific labels. Phase 4 needs hierarchical filtering,
user tag editing, session grouping, and saved graph presets. Phase 5 multilabel
classifiers will need a stable label ontology derived from this structure.

## Decision

1. **Five-dimension hierarchy** (genre, instrument, role, fx, character) stored in
   `tag_hierarchy` with parent-child links. Raw tags remain in `sample_tags` for
   provenance and free-text user additions.

2. **Dual storage**: `sample_canonical_tags` maps each sample to hierarchy node ids
   (including ancestors) for filtering. Ingest and user edits re-sync canonical tags
   via `normalize_tag` / alias resolution.

3. **Living hierarchy via `unmapped_tags`**: Tags that do not resolve during ingest
   accumulate in a staging table with heuristic `suggested_parent` / dimension.
   The UI reviews and places them with `POST /api/tags/hierarchy` or dismisses
   artist/pack-local labels.

4. **Graph presets** seeded in `graph_presets` on first database init, with one
   default preset ("Genre Map") loaded by the frontend on startup.

5. **Sessions** persist drag-to-DAW sample groups in `sessions` / `session_samples`.

## Consequences

- New samples from future Splice downloads may introduce unmapped tags; the review
  badge keeps the ontology current without blocking ingest.
- User tag edits trigger graph refetch so tag-based edges update when enabled.
- Hierarchy seed data lives in `tag_hierarchy.py` and is copied into SQLite once;
  runtime additions are DB-backed only.