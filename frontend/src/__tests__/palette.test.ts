import { describe, expect, it } from "vitest";

import { PASTEL, computeEdgeRadius, getInstrument, nodeColor } from "../lib/palette";
import type { GraphNode } from "../types";

const sampleNode: GraphNode = {
  id: 1,
  name: "test",
  key: "c",
  bpm: 120,
  type: "loop",
  genre: "trap",
  pack: "Pack",
  tags: ["drums", "trap"],
  path: "/x.wav",
};

describe("palette", () => {
  it("has pastel colors", () => {
    expect(PASTEL.length).toBeGreaterThan(10);
    expect(nodeColor(sampleNode, "genre")).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it("scales edge radius with density", () => {
    const sparse = computeEdgeRadius(10, 100);
    const dense = computeEdgeRadius(5000, 100);
    expect(sparse).toBeGreaterThan(dense);
  });

  it("extracts instrument from tags", () => {
    expect(getInstrument(sampleNode)).toBe("drums");
    expect(getInstrument({ ...sampleNode, tags: ["pop", "trap"] })).toBe("other");
    expect(getInstrument({ ...sampleNode, tags: ["pop", "snares"] })).toBe("snares");
  });

  it("colors by instrument", () => {
    const color = nodeColor(sampleNode, "instrument");
    expect(color).toMatch(/^#[0-9a-f]{6}$/i);
  });
});