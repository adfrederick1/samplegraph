import type { ForceGraphMethods } from "react-force-graph-3d";

import type { GraphNode } from "../types";

export function dataUrlToBytes(dataUrl: string): number[] {
  const b64 = dataUrl.split(",")[1];
  if (!b64) {
    throw new Error("invalid png data URL");
  }
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return [...bytes];
}

export function captureGraphPngDataUrl(
  graph: ForceGraphMethods<GraphNode, object>,
): string {
  graph.refresh();
  return graph.renderer().domElement.toDataURL("image/png");
}