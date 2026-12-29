import { describe, expect, it } from "vitest";

import { pathsForDrag, toggleMultiSelect } from "../lib/dragToDAW";
import type { GraphNode } from "../types";

function node(id: number, path: string): GraphNode {
  return {
    id,
    name: `s${id}`,
    key: "c",
    bpm: 120,
    type: "oneshot",
    genre: "trap",
    pack: "p",
    tags: [],
    path,
  };
}

describe("dragToDAW", () => {
  it("returns a single path for ungrouped drag", () => {
    const anchor = node(1, "/a.wav");
    const byId = new Map([[1, anchor]]);
    expect(pathsForDrag(anchor, new Set(), byId)).toEqual(["/a.wav"]);
  });

  it("returns all selected paths when dragging a selected node", () => {
    const n1 = node(1, "/a.wav");
    const n2 = node(2, "/b.wav");
    const n3 = node(3, "/c.wav");
    const byId = new Map([
      [1, n1],
      [2, n2],
      [3, n3],
    ]);
    const selected = new Set([1, 2, 3]);
    const paths = pathsForDrag(n2, selected, byId);
    expect(paths.sort()).toEqual(["/a.wav", "/b.wav", "/c.wav"]);
  });

  it("returns only anchor path when selection does not include anchor", () => {
    const n1 = node(1, "/a.wav");
    const n2 = node(2, "/b.wav");
    const byId = new Map([
      [1, n1],
      [2, n2],
    ]);
    const selected = new Set([1]);
    expect(pathsForDrag(n2, selected, byId)).toEqual(["/b.wav"]);
  });

  it("startDrag hook can be wired to invoke file drag", () => {
    const calls: string[][] = [];
    const g = globalThis as typeof globalThis & {
      samplegraph?: { startDrag: (paths: string[]) => void };
    };
    g.samplegraph = {
      startDrag: (paths) => {
        calls.push(paths);
      },
    };
    g.samplegraph.startDrag(["/a.wav"]);
    expect(calls).toEqual([["/a.wav"]]);
    delete g.samplegraph;
  });

  it("toggles ids in multi-select", () => {
    expect([...toggleMultiSelect(new Set([1, 2]), 3)]).toEqual([1, 2, 3]);
    expect([...toggleMultiSelect(new Set([1, 2]), 2)]).toEqual([1]);
    expect([...toggleMultiSelect(new Set(), 5)]).toEqual([5]);
  });
});
