/** True when the database has no samples at all (not a filter-only empty graph). */
export function isLibraryEmpty(sampleCount: number): boolean {
  return sampleCount >= 0 && sampleCount === 0;
}

/** True when samples exist but the current view filters hide all nodes. */
export function isFilterEmpty(visibleNodeCount: number, librarySampleCount: number): boolean {
  return librarySampleCount > 0 && visibleNodeCount === 0;
}