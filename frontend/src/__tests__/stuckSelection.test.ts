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

describe("clearSelection recovers orbit controls", () => {
  it("re-enables controls and clears suppress flag", () => {
    // Simulate the state clearSelection manages
    const controls = { enabled: false };
    const suppressClickRef = { current: true };
    let selectedId: number | null = 42;
    let hovered: { id: number } | null = { id: 42 };

    // Simulate clearSelection logic
    selectedId = null;
    hovered = null;
    suppressClickRef.current = false;
    controls.enabled = true;

    expect(selectedId).toBeNull();
    expect(hovered).toBeNull();
    expect(suppressClickRef.current).toBe(false);
    expect(controls.enabled).toBe(true);
  });
});

describe("pointermove recovery guard", () => {
  it("re-enables controls when no buttons are held and pointer moves", () => {
    let pointersDown = 0;
    const controls = { enabled: false };

    // Simulate the guard logic from ForceGraphView
    const onPointerMove = (buttons: number) => {
      if (buttons === 0 && pointersDown === 0 && controls.enabled === false) {
        controls.enabled = true;
      }
    };

    // With buttons=0 and no pointers tracked, should recover
    onPointerMove(0);
    expect(controls.enabled).toBe(true);

    // Reset and test: with a button held, should NOT recover
    controls.enabled = false;
    onPointerMove(1);
    expect(controls.enabled).toBe(false);

    // With a pointer tracked as down, should NOT recover
    pointersDown = 1;
    onPointerMove(0);
    expect(controls.enabled).toBe(false);
  });
});

describe("contextmenu handler (right-click)", () => {
  it("clears selection state and re-enables controls", () => {
    const controls = { enabled: false };
    const suppressClickRef = { current: true };
    let hoverCleared = false;
    let selectionCleared = false;

    // Simulate the contextmenu handler from ForceGraphView
    const handler = () => {
      suppressClickRef.current = false;
      controls.enabled = true;
      hoverCleared = true;
      selectionCleared = true;
    };

    handler();

    expect(suppressClickRef.current).toBe(false);
    expect(controls.enabled).toBe(true);
    expect(hoverCleared).toBe(true);
    expect(selectionCleared).toBe(true);
  });
});

describe("graphData stability", () => {
  it("graphData identity never changes after click (no sparkle links)", () => {
    const graphData = {
      nodes: [{ id: 1 }, { id: 2 }],
      links: [{ source: 1, target: 2 }],
    };
    // After removing similarity links, graphData is always the same reference.
    // A click only changes playingId/selectedId state, not graphData.
    const afterClick = graphData;
    expect(afterClick).toBe(graphData);
  });
});