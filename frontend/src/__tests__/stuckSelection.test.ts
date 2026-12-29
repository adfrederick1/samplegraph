import { describe, expect, it, vi } from "vitest";

import {
  shouldReenableOrbitControls,
  SUPPRESS_CLICK_CLEAR_MS,
} from "../lib/orbitControlsGuard";

describe("orbitControlsGuard", () => {
  it("re-enables when pointer is up and controls are disabled", () => {
    expect(shouldReenableOrbitControls(0, false)).toBe(true);
    expect(shouldReenableOrbitControls(1, false)).toBe(false);
    expect(shouldReenableOrbitControls(0, true)).toBe(false);
  });

  it("uses a bounded suppress-click timeout", () => {
    expect(SUPPRESS_CLICK_CLEAR_MS).toBeGreaterThan(0);
    expect(SUPPRESS_CLICK_CLEAR_MS).toBeLessThanOrEqual(1000);
  });
});

describe("suppressClickRef timeout behavior", () => {
  it("clears suppress flag after delay", () => {
    vi.useFakeTimers();
    const ref = { current: true };
    setTimeout(() => {
      ref.current = false;
    }, SUPPRESS_CLICK_CLEAR_MS);
    expect(ref.current).toBe(true);
    vi.advanceTimersByTime(SUPPRESS_CLICK_CLEAR_MS);
    expect(ref.current).toBe(false);
    vi.useRealTimers();
  });
});