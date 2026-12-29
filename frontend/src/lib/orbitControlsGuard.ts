/** Re-enable TrackballControls when no pointer is held but controls stayed disabled. */
export function shouldReenableOrbitControls(
  pointersDown: number,
  controlsEnabled: boolean,
): boolean {
  return pointersDown === 0 && controlsEnabled === false;
}

/** Clear drag-click suppression after pointer release (ms). */
export const SUPPRESS_CLICK_CLEAR_MS = 300;