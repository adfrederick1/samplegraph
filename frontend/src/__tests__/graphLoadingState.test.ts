import { describe, expect, it } from "vitest";

import { shouldShowGraphLoadingOverlay } from "../lib/graphLoadingState";

describe("shouldShowGraphLoadingOverlay", () => {
  it("shows while rebuilding", () => {
    expect(shouldShowGraphLoadingOverlay(true, true, true)).toBe(true);
  });

  it("shows until the graph canvas reports ready", () => {
    expect(shouldShowGraphLoadingOverlay(false, true, false)).toBe(true);
    expect(shouldShowGraphLoadingOverlay(false, true, true)).toBe(false);
  });

  it("does not show when there are no visible nodes", () => {
    expect(shouldShowGraphLoadingOverlay(false, false, false)).toBe(false);
  });
});