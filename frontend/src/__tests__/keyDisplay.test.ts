import { describe, expect, it } from "vitest";

import { formatKeyFilterLabel, nodeKeyFilterId } from "../lib/keyDisplay";
import type { GraphNode } from "../types";

function node(overrides: Partial<GraphNode>): GraphNode {
  return {
    id: 1,
    name: "s",
    key: "c",
    bpm: 120,
    type: "loop",
    genre: "trap",
    pack: "p",
    tags: [],
    path: "/a.wav",
    ...overrides,
  };
}

describe("keyDisplay", () => {
  it("builds group id with quality", () => {
    expect(nodeKeyFilterId(node({ key: "d#", keyQuality: "minor" }))).toBe("d#|minor");
    expect(nodeKeyFilterId(node({ key: "c" }))).toBe("c|major");
    expect(nodeKeyFilterId(node({ key: "g", keyQuality: "major" }))).toBe("g|major");
  });

  it("formats labels for filters", () => {
    expect(formatKeyFilterLabel("c|major")).toBe("C Major");
    expect(formatKeyFilterLabel("d#|minor")).toBe("D# Minor");
    expect(formatKeyFilterLabel("g|major")).toBe("G Major");
  });
});