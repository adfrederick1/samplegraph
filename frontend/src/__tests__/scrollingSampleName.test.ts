import { describe, expect, it } from "vitest";

export function shouldMarquee(scrolling: boolean, overflowPx: number): boolean {
  return scrolling && overflowPx > 1;
}

describe("sample name marquee", () => {
  it("scrolls only while playing and overflowing", () => {
    expect(shouldMarquee(true, 40)).toBe(true);
    expect(shouldMarquee(true, 0)).toBe(false);
    expect(shouldMarquee(false, 40)).toBe(false);
  });
});