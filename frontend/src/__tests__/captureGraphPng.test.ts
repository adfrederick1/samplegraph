import { describe, expect, it } from "vitest";

import { dataUrlToBytes } from "../lib/captureGraphPng";

describe("captureGraphPng", () => {
  it("decodes minimal png data url", () => {
    const bytes = dataUrlToBytes("data:image/png;base64,QUJDRA==");
    expect(bytes).toEqual([65, 66, 67, 68]);
  });
});