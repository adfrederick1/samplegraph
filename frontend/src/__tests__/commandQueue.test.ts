import { describe, expect, it, vi } from "vitest";

import { createCommandQueue } from "../lib/commandQueue";
import type { GraphSnapshot } from "../types";

function fakeSnapshot(gen: number, nodeCount = 10): GraphSnapshot {
  return {
    nodes: Array.from({ length: nodeCount }, (_, i) => ({
      id: i + 1,
      name: `n${i + 1}`,
      key: "c",
      bpm: 120,
      type: "loop" as const,
      genre: "house",
      pack: "p",
      tags: [],
      path: `/n${i + 1}.wav`,
    })),
    links: [],
    clusterLabels: [],
    legend: [],
    selection: { selectedId: null, selectedIds: [], hoveredId: null },
    playingId: null,
    layoutMode: "force",
    colorBy: "genre",
    activeEdges: { genre: true, bpm: false, key: false, pack: false, tag: false },
    filters: {
      search: "",
      keys: [],
      types: [],
      bpmMin: 0,
      bpmMax: 300,
      custom: [],
      hierarchyTagIds: [],
      hierarchyFilterModes: {},
      sessionId: null,
    },
    densityNote: "",
    similarNeighbors: [],
    infoNode: null,
    hierarchyNodes: [],
    playError: null,
    graphGeneration: gen,
    availableKeys: [],
    availableTypes: [],
  };
}

function defer<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve };
}

describe("createCommandQueue", () => {
  it("runs a single enqueued op", async () => {
    const onResult = vi.fn();
    const onStart = vi.fn();
    const onEnd = vi.fn();
    const q = createCommandQueue({
      onStart,
      onResult,
      onError: vi.fn(),
      onEnd,
    });

    const snap = fakeSnapshot(1);
    q.enqueue(() => Promise.resolve(snap));
    // Let microtasks drain
    await new Promise((r) => setTimeout(r, 10));

    expect(onStart).toHaveBeenCalledTimes(1);
    expect(onResult).toHaveBeenCalledTimes(1);
    expect(onResult).toHaveBeenCalledWith(snap);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it("latest-wins: only the last op is applied when queued during flight", async () => {
    const onResult = vi.fn();
    const q = createCommandQueue({
      onStart: vi.fn(),
      onResult,
      onError: vi.fn(),
      onEnd: vi.fn(),
    });

    const d1 = defer<GraphSnapshot>();
    const snap1 = fakeSnapshot(1);
    const snap2 = fakeSnapshot(2);
    const snap3 = fakeSnapshot(3);

    // Start a slow op
    q.enqueue(() => d1.promise);

    // Queue two more while slow op is in flight
    q.enqueue(() => Promise.resolve(snap2));
    q.enqueue(() => Promise.resolve(snap3)); // should supersede snap2

    // Complete the slow op
    d1.resolve(snap1);
    await new Promise((r) => setTimeout(r, 50));

    // snap1 is superseded by pending, snap2 is superseded by snap3
    // Only snap3 should be applied
    expect(onResult).toHaveBeenCalledTimes(1);
    expect(onResult).toHaveBeenCalledWith(snap3);
  });

  it("calls onError when no newer op is pending", async () => {
    const onError = vi.fn();
    const q = createCommandQueue({
      onStart: vi.fn(),
      onResult: vi.fn(),
      onError,
      onEnd: vi.fn(),
    });

    q.enqueue(() => Promise.reject(new Error("boom")));
    await new Promise((r) => setTimeout(r, 10));

    expect(onError).toHaveBeenCalledTimes(1);
  });

  it("swallows error when a newer op supersedes it", async () => {
    const onError = vi.fn();
    const onResult = vi.fn();
    const q = createCommandQueue({
      onStart: vi.fn(),
      onResult,
      onError,
      onEnd: vi.fn(),
    });

    const d1 = defer<GraphSnapshot>();
    const snap2 = fakeSnapshot(2);

    q.enqueue(() => d1.promise);
    q.enqueue(() => Promise.resolve(snap2));

    d1.resolve(fakeSnapshot(1)); // first resolves but is superseded
    await new Promise((r) => setTimeout(r, 50));

    expect(onError).not.toHaveBeenCalled();
    expect(onResult).toHaveBeenCalledTimes(1);
    expect(onResult).toHaveBeenCalledWith(snap2);
  });
});
