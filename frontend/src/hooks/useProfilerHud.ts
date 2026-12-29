import { useEffect, useState } from "react";

import type { PerfSnapshot } from "./usePerfStats";
import {
  isPerfEnabled,
  readBridgePerfSnapshot,
  readGraphPerfSnapshot,
  subscribePerfEnabled,
  type BridgePerfSnapshot,
} from "../lib/perf";

export function useProfilerHud() {
  const [enabled, setEnabled] = useState(isPerfEnabled);
  const [graph, setGraph] = useState<PerfSnapshot | null>(null);
  const [bridge, setBridge] = useState<BridgePerfSnapshot | null>(null);

  useEffect(() => subscribePerfEnabled(() => setEnabled(isPerfEnabled())), []);

  useEffect(() => {
    if (!enabled) {
      setGraph(null);
      setBridge(null);
      return;
    }
    const tick = () => {
      setGraph(readGraphPerfSnapshot());
      setBridge(readBridgePerfSnapshot());
    };
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [enabled]);

  return { enabled, graph, bridge };
}