import { describe, expect, it, vi, beforeEach } from "vitest";

const invoke = vi.fn();

vi.mock("@tauri-apps/api/core", () => ({ invoke }));

vi.mock("../lib/tauri", () => ({
  isTauri: () => true,
  usesHttpSidecar: () => false,
}));

describe("bridge", () => {
  beforeEach(() => {
    invoke.mockReset();
    invoke.mockResolvedValue({ nodes: [], links: [] });
  });

  it("getGraphSnapshot invokes get_graph_snapshot", async () => {
    const { bridge } = await import("../lib/bridge");
    await bridge.getGraphSnapshot();
    expect(invoke).toHaveBeenCalledWith("get_graph_snapshot", undefined);
  });

  it("clickNode passes id", async () => {
    const { bridge } = await import("../lib/bridge");
    await bridge.clickNode(42);
    expect(invoke).toHaveBeenCalledWith("click_node", { id: 42 });
  });

  it("setFilters passes filters object", async () => {
    const { bridge } = await import("../lib/bridge");
    const filters = {
      search: "",
      keys: [],
      types: [],
      bpmMin: 0,
      bpmMax: 999,
      custom: [],
      hierarchyTagIds: [],
      hierarchyFilterModes: {},
      sessionId: null,
    };
    await bridge.setFilters(filters);
    expect(invoke).toHaveBeenCalledWith("set_filters", { filters });
  });
});