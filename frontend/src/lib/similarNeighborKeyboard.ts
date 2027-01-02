export type SimilarStepDirection = "up" | "down";

/** Move the highlighted index in the similar-samples list. */
export function stepSimilarHighlightIndex(
  currentIndex: number | null,
  direction: SimilarStepDirection,
  listLength: number,
): number | null {
  if (listLength <= 0) return null;
  if (currentIndex == null) {
    return direction === "down" ? 0 : listLength - 1;
  }
  const delta = direction === "down" ? 1 : -1;
  const next = currentIndex + delta;
  if (next < 0 || next >= listLength) return currentIndex;
  return next;
}

export function similarNeighborIdAtIndex(
  neighbors: { id: number }[],
  index: number | null,
): number | null {
  if (index == null || index < 0 || index >= neighbors.length) return null;
  return neighbors[index]?.id ?? null;
}