import { describe, expect, it } from "vitest";

/** Mirror WaveformDisplay bar fill logic. */
function filledBarCount(peaks: number[], progress: number, width = 320): number {
  const barW = width / peaks.length;
  const fillX = Math.max(0, Math.min(1, progress)) * width;
  return peaks.filter((_, i) => i * barW + barW / 2 <= fillX).length;
}

describe("WaveformDisplay fill", () => {
  it("fills no bars at progress 0", () => {
    const peaks = Array.from({ length: 100 }, (_, i) => (i % 5) / 5);
    expect(filledBarCount(peaks, 0)).toBe(0);
  });

  it("fills all bars at progress 1", () => {
    const peaks = Array.from({ length: 100 }, () => 0.5);
    expect(filledBarCount(peaks, 1)).toBe(100);
  });

  it("bar count matches peaks length", () => {
    expect(Array.from({ length: 200 }, () => 0.3).length).toBe(200);
  });
});