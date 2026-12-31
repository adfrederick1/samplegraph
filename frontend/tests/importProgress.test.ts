import { describe, expect, it } from "vitest";

import {
  audioPathsForIngest,
  filterAudioPaths,
  targetProgressPercent,
} from "../src/lib/importProgress";

describe("importProgress", () => {
  it("filters audio extensions", () => {
    const paths = ["/a.wav", "/b.txt", "/c.flac"];
    expect(filterAudioPaths(paths)).toEqual(["/a.wav", "/c.flac"]);
  });

  it("drops macOS metadata files", () => {
    const paths = ["/folder/.DS_Store", "/folder/._kick.wav", "/folder/kick.wav"];
    expect(filterAudioPaths(paths)).toEqual(["/folder/kick.wav"]);
  });

  it("omits outbound drag-to-DAW paths from ingest drops", () => {
    const outbound = ["/User/Sounds/kick.wav", "/User/Sounds/snare.WAV"];
    const dropped = [
      "/User/Sounds/kick.wav",
      "/fresh/import.flac",
    ];
    expect(audioPathsForIngest(outbound, dropped)).toEqual(["/fresh/import.flac"]);
    expect(audioPathsForIngest(outbound, ["/User/Sounds/snare.WAV"])).toEqual([]);
  });

  it("interpolates embedding stage progress", () => {
    const pct = targetProgressPercent("embedding", 3, 10, 0);
    expect(pct).toBeCloseTo(37.0, 0);
  });

  it("never moves backwards", () => {
    const a = targetProgressPercent("reading", 1, 5, 0);
    const b = targetProgressPercent("embedding", 0, 5, a);
    expect(b).toBeGreaterThanOrEqual(a);
  });
});