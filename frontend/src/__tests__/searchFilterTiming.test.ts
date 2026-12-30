import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  SEARCH_FILTER_DEBOUNCE_MS,
  cancelSearchFilterApply,
  scheduleSearchFilterApply,
} from "../lib/searchFilterTiming";

describe("search filter debounce", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("exports a tunable default debounce interval", () => {
    expect(SEARCH_FILTER_DEBOUNCE_MS).toBeGreaterThan(0);
  });

  it("applies only after the delay and resets on rapid input", () => {
    const apply = vi.fn();
    let handle = scheduleSearchFilterApply(1500, null, apply);
    vi.advanceTimersByTime(1000);
    handle = scheduleSearchFilterApply(1500, handle, apply);
    vi.advanceTimersByTime(1000);
    expect(apply).not.toHaveBeenCalled();
    vi.advanceTimersByTime(500);
    expect(apply).toHaveBeenCalledTimes(1);
    cancelSearchFilterApply(handle);
  });
});