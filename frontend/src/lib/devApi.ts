import type { GraphSnapshot } from "../types";

import { bridge } from "./bridge";
import { dataUrlToBytes } from "./captureGraphPng";
import { readBridgePerfSnapshot, readGraphPerfSnapshot } from "./perf";

export interface SampleGraphDevApi {
  getSnapshot: (full?: boolean) => Promise<GraphSnapshot | Record<string, unknown>>;
  clickNode: (id: number) => Promise<unknown>;
  setColorBy: (colorBy: string) => Promise<GraphSnapshot>;
  setLayoutMode: (mode: string) => Promise<GraphSnapshot>;
  exportPng: () => Promise<string>;
  perf: () => { graph: unknown; bridge: unknown };
}

function graphApi() {
  return (
    window as Window & {
      __SAMPLEGRAPH_GRAPH__?: () => {
        refresh: () => void;
        renderer: () => { domElement: HTMLCanvasElement };
      };
    }
  ).__SAMPLEGRAPH_GRAPH__?.();
}

export function createDevApi(opts: {
  exportPng: () => Promise<string>;
  onSnapshot: (snapshot: GraphSnapshot) => void;
}): SampleGraphDevApi {
  return {
    async getSnapshot(full = false) {
      const s = await bridge.getGraphSnapshot();
      if (full) return s;
      return {
        nodeCount: s.nodes.length,
        linkCount: s.links.length,
        graphGeneration: s.graphGeneration,
        layoutMode: s.layoutMode,
        colorBy: s.colorBy,
        densityNote: s.densityNote,
        selectedId: s.selection.selectedId,
      };
    },
    async clickNode(id) {
      const r = await bridge.clickNode(id);
      // Don't replace the snapshot on click -- selection/playback is local
      // state now.  The snapshot in the result is only used for playingId
      // and similarNeighbors.
      return r;
    },
    async setColorBy(colorBy) {
      const s = await bridge.setColorBy(colorBy);
      opts.onSnapshot(s);
      return s;
    },
    async setLayoutMode(mode) {
      const s = await bridge.setLayoutMode(mode);
      opts.onSnapshot(s);
      return s;
    },
    exportPng: opts.exportPng,
    perf: () => ({
      graph: readGraphPerfSnapshot(),
      bridge: readBridgePerfSnapshot(),
    }),
  };
}

export async function exportGraphPngViaBridge(): Promise<string> {
  const g = graphApi();
  if (!g) throw new Error("graph not ready");
  g.refresh();
  const dataUrl = g.renderer().domElement.toDataURL("image/png");
  const bytes = dataUrlToBytes(dataUrl);
  return bridge.saveScreenshot(bytes);
}