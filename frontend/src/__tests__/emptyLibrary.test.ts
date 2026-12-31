import { describe, expect, it } from "vitest";

import { isFilterEmpty, isLibraryEmpty } from "../lib/emptyLibrary";
import { welcomeStepsForSampleCount } from "../components/WelcomeFlow";

describe("emptyLibrary", () => {
  it("detects empty library", () => {
    expect(isLibraryEmpty(0)).toBe(true);
    expect(isLibraryEmpty(3)).toBe(false);
  });

  it("distinguishes filter empty from library empty", () => {
    expect(isFilterEmpty(0, 0)).toBe(false);
    expect(isFilterEmpty(0, 10)).toBe(true);
    expect(isFilterEmpty(5, 10)).toBe(false);
  });
});

describe("welcomeStepsForSampleCount", () => {
  it("omits tags step with no samples", () => {
    expect(welcomeStepsForSampleCount(0)).toEqual(["splice", "drag", "tour"]);
  });

  it("includes tags when samples exist", () => {
    expect(welcomeStepsForSampleCount(2)).toEqual([
      "splice",
      "drag",
      "tags",
      "tour",
    ]);
  });
});