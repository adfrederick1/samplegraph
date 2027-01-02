/** Graph click on the selected sample that is loaded for playback clears selection. */
export function shouldDeselectOnGraphClick(
  clickedId: number,
  selectedId: number | null,
  playingId: number | null,
): boolean {
  return selectedId === clickedId && playingId === clickedId;
}

/** Selecting a sample that is already loaded should keep its current audio. */
export function selectKeepsPlayback(
  playingId: number | null,
  targetId: number,
): boolean {
  return playingId === targetId;
}
