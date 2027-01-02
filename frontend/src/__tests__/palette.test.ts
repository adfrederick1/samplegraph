import { describe, expect, it } from "vitest";

import {
  PASTEL,
  computeEdgeRadius,
  getInstrument,
  hierarchyLabelForTag,
  nodeColor,
} from "../lib/palette";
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

  it("extracts instrument from canonical hierarchy tags", () => {
    const hierarchy = [
      {
        id: "instrument.drums",
        label: "Drums / Percussion",
        parent_id: null,
        dimension: "instrument",
      },
      {
        id: "instrument.kick",
        label: "Kick",
        parent_id: "instrument.drums",
        dimension: "instrument",
      },
    ];
    const node = {
      ...sampleNode,
      tags: ["instrument.kick"],
      canonicalTags: ["instrument.kick", "instrument.drums"],
    };
    expect(getInstrument(node, hierarchy)).toBe("Kick");
  });

  it("colors by canonical genre when pack genre is unknown", () => {
    const hierarchy = [
      { id: "genre.trap", label: "Trap", parent_id: null, dimension: "genre" },
    ];
    const node = {
      ...sampleNode,
      genre: "unknown",
      canonicalTags: ["genre.trap"],
    };
    expect(nodeColor(node, "genre", { hierarchyNodes: hierarchy })).toMatch(
      /^#[0-9a-f]{6}$/i,
    );
  });

  it("colors by instrument", () => {
    const color = nodeColor(sampleNode, "instrument");
    expect(color).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it("falls back to the classifier's genre best-guess when nothing else resolves", () => {
    const hierarchy = [
      { id: "genre.trap", label: "Trap", parent_id: null, dimension: "genre" },
    ];
    const node = {
      ...sampleNode,
      genre: "unknown",
      canonicalTags: [],
      genreGuess: "genre.trap",
    };
    expect(nodeColor(node, "genre", { hierarchyNodes: hierarchy })).toEqual(
      nodeColor({ ...node, genre: "trap" }, "genre", { hierarchyNodes: hierarchy }),
    );
  });

  it("resolves dotted hierarchy tag ids to human-readable labels", () => {
    const hierarchy = [
      {
        id: "instrument.drums",
        label: "Drums / Percussion",
        parent_id: null,
        dimension: "instrument",
      },
    ];
    expect(hierarchyLabelForTag("instrument.drums", hierarchy)).toBe(
      "Drums / Percussion",
    );
  });

  it("leaves Splice's own literal tags unchanged when no hierarchy node matches", () => {
    expect(hierarchyLabelForTag("claps", [])).toBe("claps");
  });
});