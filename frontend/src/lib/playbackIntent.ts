/** Decide whether a node click should stop current playback or start new audio. */
export function playbackIntent(
  currentPlayingId: number | null,
  nodeId: number,
): "toggle_off" | "start" {
  if (currentPlayingId === nodeId) {
    return "toggle_off";
  }
  return "start";
}