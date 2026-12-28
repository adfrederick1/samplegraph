import { useCallback, useEffect, useMemo, useState } from "react";

import { api } from "../lib/api";
import { buildChildrenMap } from "../lib/hierarchy";
import type { HierarchyNodeRecord } from "../types";

export function useTagHierarchy() {
  const [nodes, setNodes] = useState<HierarchyNodeRecord[]>([]);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const json = await api.getTagHierarchy();
      setNodes(json);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unknown error");
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const childrenMap = useMemo(() => buildChildrenMap(nodes), [nodes]);

  return { nodes, childrenMap, error, reload };
}