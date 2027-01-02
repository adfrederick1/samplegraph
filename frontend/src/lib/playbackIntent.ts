/** Decide whether a graph click should clear selection or select and play. */
export function playbackIntent(
  currentPlayingId: number | null,
  nodeId: number,
  selectedId: number | null = nodeId,
): "toggle_off" | "start" {
  if (selectedId === nodeId && currentPlayingId === nodeId) {
    return "toggle_off";
  }
  return "start";
}
