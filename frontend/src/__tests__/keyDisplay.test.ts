import { describe, expect, it } from "vitest";

import {
  allKeyFilterSelectionIds,
  buildKeyFilterTree,
  formatKeyFilterLabel,
  isKeyFilterChecked,
  isKeyFilterIndeterminate,
  keyFilterChildrenMap,
  nodeKeyFilterId,
  toggleKeyFilterSelection,
} from "../lib/keyDisplay";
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
    expect(nodeKeyFilterId(node({ key: "c" }))).toBe("c");
    expect(nodeKeyFilterId(node({ key: "g", keyQuality: "major" }))).toBe("g|major");
  });

  it("formats labels for filters", () => {
    expect(formatKeyFilterLabel("c|major")).toBe("C Major");
    expect(formatKeyFilterLabel("d#|minor")).toBe("D# Minor");
    expect(formatKeyFilterLabel("g|major")).toBe("G Major");
    expect(formatKeyFilterLabel("b")).toBe("B");
  });

  it("nests major and minor under pitch", () => {
    const tree = buildKeyFilterTree(["b|minor", "b", "c|major", "b|major"]);
    expect(tree.map((g) => g.pitch)).toEqual(["c", "b"]);
    const b = tree.find((g) => g.pitch === "b");
    expect(b?.children).toEqual(["b|major", "b|minor"]);
  });

  it("parent pitch selection checks children", () => {
    expect(isKeyFilterChecked("b|minor", ["b"])).toBe(true);
    expect(isKeyFilterChecked("b|major", ["b|major"])).toBe(true);
    expect(isKeyFilterChecked("b|minor", ["b|major"])).toBe(false);
  });

  it("select all includes parent pitches", () => {
    const tree = buildKeyFilterTree(["b|major", "b|minor"]);
    expect(allKeyFilterSelectionIds(tree)).toEqual(["b", "b|major", "b|minor"]);
  });

  it("checking a pitch parent selects major and minor children", () => {
    const tree = buildKeyFilterTree(["b|major", "b|minor"]);
    const childrenMap = keyFilterChildrenMap(tree);
    const selected = toggleKeyFilterSelection([], "b", childrenMap);
    expect(selected.sort()).toEqual(["b", "b|major", "b|minor"]);
  });

  it("unchecking a child drops the parent pitch id and keeps the sibling", () => {
    const tree = buildKeyFilterTree(["b|major", "b|minor"]);
    const childrenMap = keyFilterChildrenMap(tree);
    const selected = toggleKeyFilterSelection(["b", "b|major", "b|minor"], "b|minor", childrenMap);
    expect(selected.includes("b")).toBe(false);
    expect(selected.includes("b|minor")).toBe(false);
    expect(selected.includes("b|major")).toBe(true);
    expect(isKeyFilterIndeterminate("b", selected, childrenMap)).toBe(true);
  });
});
