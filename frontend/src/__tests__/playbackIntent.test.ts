import { describe, expect, it } from "vitest";

import { playbackIntent } from "../lib/playbackIntent";
import {
  selectKeepsPlayback,
  shouldDeselectOnGraphClick,
} from "../lib/sampleSelection";

describe("playbackIntent", () => {
  it("clears selection when the selected sample is already loaded", () => {
    expect(playbackIntent(42, 42, 42)).toBe("toggle_off");
  });

  it("selects a playing audition neighbor instead of stopping it", () => {
    expect(playbackIntent(42, 42, 7)).toBe("start");
  });

  it("starts when another node is playing or idle", () => {
    expect(playbackIntent(null, 7, null)).toBe("start");
    expect(playbackIntent(3, 7, 3)).toBe("start");
  });
});

describe("sampleSelection", () => {
  it("deselects only when the graph click hits the selected loaded sample", () => {
    expect(shouldDeselectOnGraphClick(5, 5, 5)).toBe(true);
    expect(shouldDeselectOnGraphClick(9, 5, 9)).toBe(false);
    expect(shouldDeselectOnGraphClick(5, 5, null)).toBe(false);
  });

  it("keeps playback when selecting a sample that is already loaded", () => {
    expect(selectKeepsPlayback(9, 9)).toBe(true);
    expect(selectKeepsPlayback(5, 9)).toBe(false);
    expect(selectKeepsPlayback(null, 9)).toBe(false);
  });
});
