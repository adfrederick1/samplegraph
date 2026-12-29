import { describe, expect, it } from "vitest";

import { playbackIntent } from "../lib/playbackIntent";

describe("playbackIntent", () => {
  it("stops when the same node is already playing", () => {
    expect(playbackIntent(42, 42)).toBe("toggle_off");
  });

  it("starts when another node is playing or idle", () => {
    expect(playbackIntent(null, 7)).toBe("start");
    expect(playbackIntent(3, 7)).toBe("start");
  });
});