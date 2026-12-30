/** Pulsating highlight for a selected (non-playing) graph node. */
export function selectionPulseEmissive(nowMs: number): number {
  return 0.5 + 0.25 * Math.sin(nowMs * 0.004);
}

export function selectionPulseScale(nowMs: number): number {
  return 1.15 + 0.1 * Math.sin(nowMs * 0.004);
}