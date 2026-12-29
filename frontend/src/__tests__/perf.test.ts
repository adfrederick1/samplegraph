import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { isPerfEnabled, setPerfEnabled, togglePerfEnabled } from "../lib/perf";

describe("perf", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      clear: () => store.clear(),
    });
    vi.stubGlobal("window", {
      location: { search: "" },
      dispatchEvent: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("defaults to enabled in test dev mode", () => {
    expect(isPerfEnabled()).toBe(true);
  });

  it("persists toggle off", () => {
    setPerfEnabled(false);
    expect(isPerfEnabled()).toBe(false);
    expect(togglePerfEnabled()).toBe(true);
    expect(isPerfEnabled()).toBe(true);
  });

  it("honors VITE_SAMPLEGRAPH_PERF", () => {
    setPerfEnabled(false);
    vi.stubEnv("VITE_SAMPLEGRAPH_PERF", "1");
    expect(isPerfEnabled()).toBe(true);
  });
});