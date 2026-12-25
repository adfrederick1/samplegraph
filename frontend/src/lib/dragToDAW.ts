import type { GraphNode } from "../types";

export function pathsForDrag(
  anchor: GraphNode,
  selectedIds: Set<number>,
  nodesById: Map<number, GraphNode>,
): string[] {
  if (selectedIds.has(anchor.id) && selectedIds.size > 1) {
    return [...selectedIds]
      .map((id) => nodesById.get(id)?.path)
      .filter((p): p is string => Boolean(p));
  }
  if (anchor.path) {
    return [anchor.path];
  }
  return [];
}

export function toggleMultiSelect(selectedIds: Set<number>, nodeId: number): Set<number> {
  const next = new Set(selectedIds);
  if (next.has(nodeId)) {
    next.delete(nodeId);
  } else {
    next.add(nodeId);
  }
  return next;
}