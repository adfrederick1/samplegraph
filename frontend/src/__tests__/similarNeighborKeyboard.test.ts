import { describe, expect, it } from "vitest";

import {
  similarNeighborIdAtIndex,
  stepSimilarHighlightIndex,
} from "../lib/similarNeighborKeyboard";

describe("stepSimilarHighlightIndex", () => {
  const neighbors = [{ id: 10 }, { id: 20 }, { id: 30 }];

  it("starts at first or last row when nothing highlighted", () => {
    expect(stepSimilarHighlightIndex(null, "down", 3)).toBe(0);
    expect(stepSimilarHighlightIndex(null, "up", 3)).toBe(2);
  });

  it("steps within bounds and clamps at ends", () => {
    expect(stepSimilarHighlightIndex(0, "up", 3)).toBe(0);
    expect(stepSimilarHighlightIndex(1, "down", 3)).toBe(2);
    expect(stepSimilarHighlightIndex(2, "down", 3)).toBe(2);
  });

  it("resolves neighbor ids", () => {
    expect(similarNeighborIdAtIndex(neighbors, 1)).toBe(20);
    expect(similarNeighborIdAtIndex(neighbors, null)).toBe(null);
  });
});