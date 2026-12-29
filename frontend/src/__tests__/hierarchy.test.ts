import { describe, expect, it } from "vitest";

import {
  expandHierarchySelection,
  toggleHierarchySelection,
} from "../lib/hierarchy";
import { ghostSuffix, topPrefixMatch } from "../lib/tagAutocomplete";

describe("hierarchy", () => {
  it("expands descendants for house filter", () => {
    const children = new Map<string, string[]>([
      ["genre.house", ["genre.deep_house", "genre.tech_house"]],
    ]);
    const expanded = expandHierarchySelection(["genre.house"], children);
    expect(expanded.has("genre.deep_house")).toBe(true);
  });

  it("selecting parent adds all descendants", () => {
    const children = new Map<string, string[]>([
      ["genre.pop", ["genre.hyperpop", "genre.indie_pop", "genre.synth_pop"]],
    ]);
    const next = toggleHierarchySelection([], "genre.pop", children);
    expect(next.sort()).toEqual(
      ["genre.pop", "genre.hyperpop", "genre.indie_pop", "genre.synth_pop"].sort(),
    );
  });

  it("deselecting parent removes all descendants", () => {
    const children = new Map<string, string[]>([
      ["genre.pop", ["genre.hyperpop", "genre.indie_pop"]],
    ]);
    const selected = ["genre.pop", "genre.hyperpop", "genre.indie_pop"];
    const next = toggleHierarchySelection(selected, "genre.pop", children);
    expect(next).toEqual([]);
  });
});

describe("tagAutocomplete", () => {
  it("tab completion suffix", () => {
    expect(topPrefixMatch("hou", ["house", "hover"])).toBe("house");
    expect(ghostSuffix("hou", "house")).toBe("se");
  });

  it("clears ghost when typing past match", () => {
    expect(ghostSuffix("housex", "house")).toBe("");
  });
});