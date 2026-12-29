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

/** Toggle a node and all descendants in hierarchy filter selection. */
export function toggleHierarchySelection(
  selectedIds: string[],
  id: string,
  childrenMap: Map<string, string[]>,
): string[] {
  const next = new Set(selectedIds);
  const subtree = expandHierarchySelection([id], childrenMap);
  const selecting = !next.has(id);
  if (selecting) {
    for (const nodeId of subtree) {
      next.add(nodeId);
    }
  } else {
    for (const nodeId of subtree) {
      next.delete(nodeId);
    }
  }
  return [...next];
}

/** True when some but not all descendants of id are selected. */
export function isHierarchyIndeterminate(
  id: string,
  selectedIds: Set<string>,
  childrenMap: Map<string, string[]>,
): boolean {
  const kids = childrenMap.get(id) ?? [];
  if (kids.length === 0) return false;
  const subtree = expandHierarchySelection([id], childrenMap);
  subtree.delete(id);
  if (subtree.size === 0) return false;
  let selectedCount = 0;
  for (const nodeId of subtree) {
    if (selectedIds.has(nodeId)) selectedCount++;
  }
  return selectedCount > 0 && selectedCount < subtree.size;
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