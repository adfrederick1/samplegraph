import { useMemo } from "react";

import { expandHierarchySelection } from "../lib/hierarchy";
import type { GraphData, GraphFilters, GraphLink, GraphNode, MetadataFilter } from "../types";

function linkEndpoints(link: GraphLink): { source: number; target: number } {
  const source = typeof link.source === "object" ? link.source.id : link.source;
  const target = typeof link.target === "object" ? link.target.id : link.target;
  return { source, target };
}

function getFieldValue(node: GraphNode, field: MetadataFilter["field"]): string | string[] {
  switch (field) {
    case "genre":
      return node.genre;
    case "key":
      return node.key;
    case "type":
      return node.type;
    case "pack":
      return node.pack;
    case "tag":
      return node.tags;
  }
}

function matchesCustomFilter(node: GraphNode, f: MetadataFilter): boolean {
  const val = getFieldValue(node, f.field);
  if (Array.isArray(val)) {
    const has = val.includes(f.value);
    return f.mode === "is" ? has : !has;
  }
  const match = val === f.value;
  return f.mode === "is" ? match : !match;
}

export function useFilteredGraph(
  data: GraphData | null,
  filters: GraphFilters,
  options?: {
    hierarchyChildrenMap?: Map<string, string[]>;
    sessionSampleIds?: Set<number> | null;
  },
): GraphData | null {
  return useMemo(() => {
    if (!data) {
      return null;
    }
    const search = filters.search.trim().toLowerCase();
    const visible = new Set<number>();

    const hierarchyExpanded =
      filters.hierarchyTagIds.length > 0 && options?.hierarchyChildrenMap
        ? expandHierarchySelection(filters.hierarchyTagIds, options.hierarchyChildrenMap)
        : null;

    const keySet = filters.keys.length > 0 ? new Set(filters.keys) : null;
    const typeSet = filters.types.length > 0 ? new Set(filters.types) : null;

    for (const node of data.nodes) {
      if (filters.sessionId != null && options?.sessionSampleIds) {
        if (!options.sessionSampleIds.has(node.id)) continue;
      }

      if (hierarchyExpanded && hierarchyExpanded.size > 0) {
        const canon = node.canonicalTags ?? [];
        const hit = canon.some((t) => hierarchyExpanded.has(t));
        if (!hit) continue;
      }

      if (keySet && !keySet.has(node.key)) continue;
      if (typeSet && !typeSet.has(node.type)) continue;

      const bpmFilterActive = filters.bpmMin > 0 || filters.bpmMax < 999;
      if (bpmFilterActive && node.bpm > 0) {
        if (node.bpm < filters.bpmMin || node.bpm > filters.bpmMax) continue;
      }
      if (bpmFilterActive && node.bpm <= 0) continue;

      if (search) {
        const hay = [node.name, node.pack, node.genre, ...node.tags].join(" ").toLowerCase();
        if (!hay.includes(search)) continue;
      }

      let customPass = true;
      for (const f of filters.custom) {
        if (!matchesCustomFilter(node, f)) {
          customPass = false;
          break;
        }
      }
      if (!customPass) continue;

      visible.add(node.id);
    }

    const nodes: GraphNode[] = data.nodes.filter((n) => visible.has(n.id));
    const links = data.links.filter((l) => {
      const { source, target } = linkEndpoints(l);
      return visible.has(source) && visible.has(target);
    });

    return { nodes, links };
  }, [data, filters, options?.hierarchyChildrenMap, options?.sessionSampleIds]);
}
