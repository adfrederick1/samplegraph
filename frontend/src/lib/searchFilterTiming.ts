/** Wait after the last search keystroke before sending filters to the backend. Tune for feel vs responsiveness. */
export const SEARCH_FILTER_DEBOUNCE_MS = 1500;

export type SearchDebounceHandle = ReturnType<typeof setTimeout>;

export function scheduleSearchFilterApply(
  delayMs: number,
  existing: SearchDebounceHandle | null,
  apply: () => void,
): SearchDebounceHandle {
  if (existing !== null) {
    clearTimeout(existing);
  }
  return setTimeout(apply, delayMs);
}

export function cancelSearchFilterApply(handle: SearchDebounceHandle | null): void {
  if (handle !== null) {
    clearTimeout(handle);
  }
}