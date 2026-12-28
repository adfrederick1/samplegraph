import type { HierarchyNodeRecord } from "../types";

export function buildChildrenMap(nodes: HierarchyNodeRecord[]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const n of nodes) {
    if (n.parent_id) {
      const list = map.get(n.parent_id) ?? [];
      list.push(n.id);
      map.set(n.parent_id, list);
    }
  }
  return map;
}

export function expandHierarchySelection(
  selectedIds: string[],
  childrenMap: Map<string, string[]>,
): Set<string> {
  const expanded = new Set<string>();
  const stack = [...selectedIds];
  while (stack.length > 0) {
    const id = stack.pop()!;
    if (expanded.has(id)) continue;
    expanded.add(id);
    const kids = childrenMap.get(id) ?? [];
    for (const k of kids) stack.push(k);
  }
  return expanded;
}

export function groupNodesByDimension(
  nodes: HierarchyNodeRecord[],
): Map<string, HierarchyNodeRecord[]> {
  const byDim = new Map<string, HierarchyNodeRecord[]>();
  for (const n of nodes) {
    const list = byDim.get(n.dimension) ?? [];
    list.push(n);
    byDim.set(n.dimension, list);
  }
  return byDim;
}