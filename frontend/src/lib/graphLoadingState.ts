/** Whether the full-screen logo loading overlay should cover the graph canvas. */
export function shouldShowGraphLoadingOverlay(
  rebuilding: boolean,
  hasVisibleNodes: boolean,
  graphReady: boolean,
): boolean {
  return rebuilding || (hasVisibleNodes && !graphReady);
}