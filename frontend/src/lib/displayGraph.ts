import { linkEndpointIds } from "./graphLinks";
import type { GraphData, GraphLink, GraphNode, LayoutMode } from "../types";

export type LayoutNode = GraphNode;

export interface DisplayGraphInput {
  filtered: GraphData;
  layoutMode: LayoutMode;
  projectionPositions: Record<number, [number, number, number]>;
  primarySelected: GraphNode | null;
}

/**
 * D3 mutates link.source / link.target from numeric IDs to node-object
 * references.  We must return fresh copies with numeric IDs so the new
 * simulation can resolve them against the new node copies.
 */
function freshenLink(link: GraphLink): GraphLink {
  const { source, target } = linkEndpointIds(link);
  return { ...link, source, target };
}

export function buildDisplayGraph(input: DisplayGraphInput): GraphData {
  const {
    filtered,
    layoutMode,
    projectionPositions,
  } = input;

  if (layoutMode === "projection") {
    const nodes: LayoutNode[] = filtered.nodes.map((n) => {
      const pos = projectionPositions[n.id];
      return pos ? { ...n, fx: pos[0], fy: pos[1], fz: pos[2] } : { ...n };
    });
    return { nodes, links: [] };
  }

  const links = filtered.links.map(freshenLink);
  const nodes: LayoutNode[] = filtered.nodes.map((n) => ({ ...n }));
  return { nodes, links };
}
