# ADR 07: Optional Audio File Preservation Cache

## Status
Accepted

## Context
SampleGraph's original design philosophy is "files stay in place" -- audio
files are referenced by their original paths (e.g., `~/Splice/sounds/packs/...`)
and never moved or copied. This keeps things simple and avoids duplicating
potentially large audio libraries.

However, this creates a risk: if the user's Splice subscription lapses, Splice
may remove downloaded audio files from disk. At that point SampleGraph retains
all metadata, tags, embeddings, and graph structure in its own database, but
playback and drag-to-DAW break because the referenced audio files no longer
exist. The same problem applies if a user manually deletes source folders or
migrates machines without preserving the original directory structure.

Options considered:
1. **Do nothing** -- accept broken playback as a known limitation
2. **Always copy audio on import** -- guarantees availability, but doubles
   disk usage by default and may surprise users
3. **Optional local audio cache** -- opt-in copy that preserves files in
   SampleGraph-managed storage, with graceful fallback

## Decision
Provide an optional local audio cache at `~/.samplegraph/audio/` that users
can enable to preserve copies of their audio files.

## Rationale

### Subscription lapse is a real risk
Splice subscriptions are monthly. Producers frequently pause or cancel between
projects. When they come back, the samples they had organized in SampleGraph
should still be playable and draggable into their DAW. Losing playback after
investing time curating a graph is a poor user experience.

### Opt-in avoids surprising disk usage
Audio libraries can be tens or hundreds of gigabytes. Silently copying all of
that would be a bad default. Making the cache opt-in (per sample, per pack, or
bulk) lets users decide the tradeoff between disk space and durability.

### Content-hash deduplication keeps the cache efficient
Splice's `sounds.db` already provides a `file_hash` for every sample. The cache
uses this hash as the storage key, so identical files downloaded from multiple
packs or re-downloaded after a subscription restart are stored only once.

### Graceful path resolution is transparent
The file resolver checks the original path first. If the original exists, it is
used directly (preserving Splice sync behavior). Only when the original is
missing does the resolver fall back to the cached copy. This means enabling the
cache has zero impact on normal operation.

### Prior art supports this pattern
DAW sample managers like Native Instruments Kontakt and XLN Audio XO maintain
their own managed content directories alongside the original file references.
This is a well-understood pattern in audio software.

## Implementation Notes
- Cache directory: `~/.samplegraph/audio/` (configurable in settings)
- Storage layout: `<cache_dir>/<file_hash>.<original_extension>`
- Copy happens asynchronously after import, never blocking the UI
- Settings UI exposes: enable/disable, cache directory path, disk usage summary,
  and a "cache all imported samples" bulk action
- Deduplication: skip copy if `<file_hash>.<ext>` already exists in the cache
- Path resolution order: original path -> cache path -> mark as unavailable

## Consequences
- Users who enable the cache get durable playback and drag-to-DAW even after
  losing access to the original files
- Disk usage increases proportionally to the number of cached samples
  (average WAV sample is 1-5 MB; a 10k-sample library would use 10-50 GB)
- The cache directory must be excluded from Splice sync to avoid circular
  behavior
- Migration and backup tools should be cache-aware so users can move the
  cache to external drives
