# ADR 20: Genre Best-Guess Fallback for Color/Edge Grouping

## Status

Accepted

## Context

ADR 10 trains one multi-label classifier head per tag-hierarchy dimension
(genre, instrument, role, fx, character). Each head's output is gated by a
per-dimension confidence threshold (0.2 sigmoid probability) before a tag is
written to `sample_tags` / `sample_canonical_tags` -- this is the correct
behavior for filtering, where a low-confidence label would be actively
misleading.

Investigating a user-reported discrepancy between a Splice-imported sample
and the same audio dragged in directly, we found:

- Splice samples' genre comes from their own pack metadata (`pack_genre`) or,
  for older rows, a legacy Python-side mapping of Splice's literal tag
  vocabulary onto the hierarchy (`ml/samplegraph/db/tags.py`,
  `source='splice'`). Neither depends on the ONNX classifier clearing a
  threshold.
- Dropped-in audio has no pack metadata at all, so its only possible genre
  signal is the classifier. Querying the dev DB, short one-shots (claps,
  kicks) cleared the genre threshold only ~7% of the time, versus ~33% for
  loops -- genre is a compositional signal that a single transient rarely
  carries confidently across 50+ classes. The practical result: most
  dragged-in one-shots showed no genre at all, unlike every Splice sample.

The user was explicit that misclassification is an acceptable cost here --
they want genre *coverage* for coloring and edge-building (grouping "probably
similar genre" samples together), not filtering precision. That is a
different bar than the one ADR 10's threshold was calibrated for.

## Decision

Add a single best-guess fallback, genre-only, decoupled from the thresholded
tagging system:

- `ClassifierSession::predict` now returns both the threshold-gated
  `confident` tags (unchanged behavior, still the only thing written to
  `sample_tags` / `sample_canonical_tags`) and a `best_guess`: the single
  argmax class regardless of threshold.
- The genre head's `best_guess` is stored per-sample in a new
  `samples.genre_guess` column (set during the same embedding pass as
  `insert_inferred_tags`, for both the Splice import and drag-in ingest
  paths).
- Color-by-genre (`palette.rs` / `palette.ts`) and genre edge grouping
  (`graph_build.rs`) already fell back from `pack_genre` to a confident
  canonical genre tag (prior fix); `genre_guess` is added as a third,
  last-resort tier after that.
- `genre_guess` is read only by this fallback chain. It is never inserted
  into `sample_tags` or `sample_canonical_tags`, so it cannot leak into
  hierarchy filtering, search, or the tag chips shown in the UI -- only
  coloring and edge-building see it.
- While implementing this, we also fixed a latent case-sensitivity bug: the
  canonical/best-guess tiers returned `tag_hierarchy.label` (Title Case,
  e.g. "Trap"), while `pack_genre` is typically already lowercase ("trap").
  Two same-genre samples resolved through different tiers would not have
  grouped together. All tiers now lowercase their result.

## Consequences

- Dragged-in one-shots that previously showed "unknown" genre now display
  and color/edge-group by the classifier's best guess whenever no explicit
  label exists, at the cost of occasionally grouping by a genre the
  classifier was not actually confident about. This trade-off is accepted
  per explicit user direction.
- The thresholded, filterable genre signal is untouched -- `sample_tags`,
  `sample_canonical_tags`, and hierarchy-based filtering still only ever see
  confident classifications.
- Existing Splice samples that were embedded before classifier heads existed
  (and were never re-embedded, since import skips already-placed samples)
  still have no `genre_guess` and keep falling through to "unknown" if they
  also lack `pack_genre`. Backfilling those is a separate, not-yet-scoped
  effort.
