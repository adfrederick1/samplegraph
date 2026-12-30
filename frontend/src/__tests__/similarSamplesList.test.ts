import { describe, expect, it } from "vitest";

import type { SimilarNeighbor } from "../types";

function metaLine(n: SimilarNeighbor): string {
  const bpm = n.bpm > 0 ? `${n.bpm} BPM` : "";
  const key = (n.key || "No Key").toUpperCase();
  const parts = [n.genre, key, n.type, bpm, n.pack].filter(Boolean);
  return parts.join("  |  ");
}

describe("SimilarSamplesList metadata", () => {
  it("formats meta line like detail panel", () => {
    const n: SimilarNeighbor = {
      id: 1,
      score: 0.9,
      name: "Kick",
      genre: "edm",
      key: "",
      type: "loop",
      bpm: 105,
      pack: "Sounds of KSHMR Vol. 4",
    };
    expect(metaLine(n)).toBe(
      "edm  |  NO KEY  |  loop  |  105 BPM  |  Sounds of KSHMR Vol. 4",
    );
  });
});