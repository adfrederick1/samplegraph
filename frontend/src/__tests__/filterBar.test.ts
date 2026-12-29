import { describe, expect, it } from "vitest";

import {
  FILTER_EXPANDED_KEY,
  readFilterExpanded,
  writeFilterExpanded,
} from "../lib/filterExpandedStorage";

describe("filterExpandedStorage", () => {
  it("persists expanded state in session storage", () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
    };
    expect(readFilterExpanded(storage)).toBe(false);
    writeFilterExpanded(storage, true);
    expect(store.get(FILTER_EXPANDED_KEY)).toBe("1");
    expect(readFilterExpanded(storage)).toBe(true);
    writeFilterExpanded(storage, false);
    expect(readFilterExpanded(storage)).toBe(false);
  });
});