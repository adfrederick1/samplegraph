# ADR 12: Lightweight click path -- no snapshot rebuild on selection

## Status

Accepted

## Context

The `click_node` Tauri command was rebuilding the full `GraphSnapshot` on every
click (4296 nodes, 12324 links, layout computation).  IPC logs showed the
round-trip took 1.3-1.6 seconds while holding the Rust state mutex, blocking
all other commands (`get_playback_pos`, `get_waveform`, `get_similar`).

The snapshot rebuild is necessary for structural changes (filter, edge toggle,
layout mode, preset apply, tag edit) because those change which nodes/links
exist or how they are positioned.  Selection and playback changes do not alter
graph structure -- the frontend already has the full node list and only needs
lightweight metadata to update its local state.

## Decision

1. `click_node` no longer calls `rebuild_snapshot()`.  It stops/starts audio
   playback, updates the backend selection state, and returns a lightweight
   `ClickNodeResult { action, playingId, playError, selection }`.  Typical
   round-trip: 20-50 ms (audio decode time only).

2. `click_background` no longer calls `rebuild_snapshot()`.  It stops playback,
   clears selection, and returns void.

3. The frontend applies selection and playback state locally from the
   lightweight result instead of replacing the entire snapshot.

4. Waveform peaks and similar neighbors are fetched exclusively through the
   hover-prefetch cache (`get_waveform`, `get_similar`), never bundled in the
   click response.

5. Structural commands (`set_filters`, `set_active_edges`, `set_layout_mode`,
   `apply_preset`, `update_sample_tags`, `update_sample_fields`, `undo_edit`)
   continue to call `rebuild_snapshot()` and return a full `GraphSnapshot`.

## Consequences

- Click-to-play latency drops from ~1.5 s to ~40 ms (perceived), because the
  panel skeleton paints immediately and cached data fills in on the next poll
  tick.
- The frontend now has two data-flow paths: full snapshot replacement for
  structural ops, and local state patching for selection/playback ops.  Future
  commands must decide which path they use.
- The backend's `ClickNodeResult` type no longer carries a `GraphSnapshot`,
  which is a breaking change for any code that consumed the old shape.
- The state mutex is held for a much shorter duration during clicks, unblocking
  concurrent `get_playback_pos` polling and hover-prefetch commands.
