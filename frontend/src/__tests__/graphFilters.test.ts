import { describe, expect, it } from "vitest";

import { DEFAULT_FILTERS } from "../lib/constants";
import { buildClearFiltersPatch } from "../lib/graphFilters";

describe("buildClearFiltersPatch", () => {
  it("resets search, hierarchy tags, and per-dimension match modes", () => {
    const patch = buildClearFiltersPatch();
    expect(patch.search).toBe("");
    expect(patch.hierarchyTagIds).toEqual([]);
    expect(patch.hierarchyFilterModes).toEqual({});
    expect(patch.bpmMin).toBe(DEFAULT_FILTERS.bpmMin);
    expect(patch.bpmMax).toBe(DEFAULT_FILTERS.bpmMax);
  });
});