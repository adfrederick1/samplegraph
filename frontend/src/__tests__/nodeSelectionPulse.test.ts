import { describe, expect, it } from "vitest";

import { selectionPulseEmissive, selectionPulseScale } from "../lib/nodeSelectionPulse";

describe("nodeSelectionPulse", () => {
  it("oscillates emissive and scale around selection baselines", () => {
    const emissive0 = selectionPulseEmissive(0);
    expect(emissive0).toBeCloseTo(0.5, 5);
    expect(selectionPulseEmissive(Math.PI / 2 / 0.004)).toBeCloseTo(0.75, 5);

    expect(selectionPulseScale(0)).toBeCloseTo(1.15, 5);
    expect(selectionPulseScale(Math.PI / 2 / 0.004)).toBeCloseTo(1.25, 5);
  });
});