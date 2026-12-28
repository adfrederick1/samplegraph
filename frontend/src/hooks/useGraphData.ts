import { useCallback, useEffect, useState } from "react";

import { api } from "../lib/api";
import type { EdgeType, GraphData } from "../types";

export function useGraphData(activeEdges: Record<EdgeType, boolean>, refreshKey = 0) {
  const [data, setData] = useState<GraphData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const edgeQuery = (Object.entries(activeEdges) as [EdgeType, boolean][])
    .filter(([, on]) => on)
    .map(([k]) => k)
    .join(",");

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const edges = edgeQuery || "genre,key";
      const json = await api.getGraph(edges);
      setData(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unknown error");
    } finally {
      setLoading(false);
    }
  }, [edgeQuery, refreshKey]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { data, loading, error, reload };
}