# ADR 14: Hover prefetch with LRU cache for progressive panel loading

## Status

Accepted

## Context

The sample detail panel needs three categories of data when a node is selected:

1. **Instant**: node name, tags, metadata -- already available in the frontend
   graph data, no IPC needed.
2. **Moderate**: waveform peaks (~100-200 ms to decode and downsample audio on
   the backend).
3. **Slower**: similar neighbors (~200-300 ms for embedding cosine search +
   metadata enrichment on the backend).

Fetching all three on click made the panel feel slow -- the entire panel
appeared at once after a 200-400 ms delay, with no visual feedback during the
wait.  Users expect the panel to respond immediately to their click.

## Decision

1. **Greedy hover prefetch**: every time the user hovers a graph node,
   `prefetchForNode(id)` fires and starts loading both waveform peaks
   (`get_waveform`) and similar neighbors (`get_similar`) in the background.
   Since the user must hover to click, the cache is usually warm by the time
   they click.

2. **LRU cache (64 entries each)**: waveform peaks and similar neighbors are
   stored in separate `Map<number, T>` caches using JS Map iteration order
   (delete + re-insert for touch).  When a cache exceeds 64 entries, the
   oldest (least-recently-used) entry is evicted.

3. **Progressive panel rendering**: each section of the detail panel renders
   independently.  Name/tags/metadata appear on the first frame (driven by
   `panelNodeOverride` set in a `flushSync` call).  Waveform and similar
   sections show skeleton placeholders (spinning loader + shimmer bars) until
   their respective cache resolves.

4. **flushSync for instant feedback**: the click handler wraps only the cheap
   panel state clears (`panelNodeOverride`, `waveformPeaks`, `cachedSimilar`,
   `playbackProgress`, `playError`) in `flushSync` from `react-dom`.  Expensive
   graph state (`selectedId`, `multiSelectedIds`) is set outside the flush to
   avoid synchronously re-rendering the ForceGraph (4000+ Three.js nodes).

5. **Polling for cache resolution**: after the flushSync skeleton paints,
   `useEffect` starts a 40 ms `setInterval` that checks the cache.  When the
   prefetch completes and deposits data into the cache, the next poll tick
   picks it up and sets state.  This avoids complex callback wiring and
   naturally handles both cache-hit (resolved on first tick) and cache-miss
   (resolved when the IPC returns) scenarios.

6. **No snapshot.similarNeighbors fallback**: the panel receives similar
   neighbors exclusively from the `cachedSimilar` state, not from
   `snapshot.similarNeighbors`.  The old fallback path was masking stale data
   from the previous selection and preventing skeletons from appearing.

## Consequences

- Clicking a previously-hovered node feels nearly instant: skeleton visible
  for ~40 ms (one poll tick), then data fills in.
- Clicking without hovering first (rare in practice) shows the skeleton for
  the full IPC round-trip (~200-300 ms) while the prefetch runs on demand.
- The 64-entry LRU cap keeps memory bounded.  At ~200 peaks (f32) + 5
  neighbors per entry, the cache footprint is well under 1 MB.
- Future panel sections (e.g., audio features, user notes) should follow the
  same pattern: prefetch on hover, cache in an LRU, show a skeleton until
  resolved.
- The `flushSync` approach is specific to the Three.js canvas problem -- in a
  normal React DOM app, automatic batching would suffice.  If the app moves
  to a custom Three.js scene (Phase 6.7), this workaround may become
  unnecessary.
