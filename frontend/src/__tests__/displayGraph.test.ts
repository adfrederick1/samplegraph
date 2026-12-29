import { describe, expect, it } from "vitest";

import { buildDisplayGraph } from "../lib/displayGraph";
import type { GraphData, GraphNode } from "../types";

function node(id: number): GraphNode {
  return {
    id,
    name: `n${id}`,
    key: "C",
    bpm: 120,
    type: "loop",
    genre: "house",
    pack: "p",
    tags: [],
    path: `/n${id}.wav`,
  };
}

const filtered: GraphData = {
  nodes: [node(1), node(2), node(3)],
  links: [{ source: 1, target: 2, reasons: ["genre"], strength: 1 }],
};

describe("buildDisplayGraph", () => {
  it("returns empty links in projection mode", () => {
    const result = buildDisplayGraph({
      filtered,
      layoutMode: "projection",
      projectionPositions: { 1: [0, 0, 0], 2: [1, 0, 0] },
      primarySelected: node(1),
      similarNeighbors: [{ id: 3, score: 0.9 }],
    });
    expect(result.links).toEqual([]);
    expect(result.nodes).toHaveLength(3);
    expect(result.nodes[0].fx).toBe(0);
    expect(result.nodes[1].fx).toBe(1);
    expect(result.nodes[2].fx).toBeUndefined();
  });

  it("uses only filtered links in force mode without selection", () => {
    const result = buildDisplayGraph({
      filtered,
      layoutMode: "force",
      projectionPositions: {},
      primarySelected: null,
      similarNeighbors: [],
    });
    expect(result.links).toHaveLength(1);
    expect(result.links[0].reasons).toEqual(["genre"]);
  });

  it("appends sparkle links in force mode when a node is selected", () => {
    const result = buildDisplayGraph({
      filtered,
      layoutMode: "force",
      projectionPositions: {},
      primarySelected: node(1),
      similarNeighbors: [
        { id: 2, score: 0.8 },
        { id: 3, score: 0.7 },
      ],
    });
    expect(result.links).toHaveLength(3);
    const sparkle = result.links.filter((l) => l.reasons.includes("similarity"));
    expect(sparkle).toHaveLength(2);
    expect(sparkle[0]).toMatchObject({ source: 1, target: 2, strength: 0.8 });
  });

  it("restores numeric source/target even if D3 mutated them to objects", () => {
    const mutated: GraphData = {
      nodes: [node(1), node(2)],
      links: [
        {
          source: node(1) as unknown as number,
          target: node(2) as unknown as number,
          reasons: ["genre"],
          strength: 1,
        },
      ],
    };
    const result = buildDisplayGraph({
      filtered: mutated,
      layoutMode: "force",
      projectionPositions: {},
      primarySelected: null,
      similarNeighbors: [],
    });
    expect(typeof result.links[0].source).toBe("number");
    expect(typeof result.links[0].target).toBe("number");
    expect(result.links[0].source).toBe(1);
    expect(result.links[0].target).toBe(2);
  });
});