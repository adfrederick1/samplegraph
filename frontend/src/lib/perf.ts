import type { PerfSnapshot } from "../hooks/usePerfStats";

const STORAGE_KEY = "samplegraph:perf";
const PERF_CHANGED = "samplegraph:perf-changed";

export interface BridgePerfSnapshot {
  lastCommand: string;
  lastMs: number;
  recent: { command: string; ms: number }[];
}

export function isPerfEnabled(): boolean {
  if (import.meta.env.VITE_SAMPLEGRAPH_PERF === "1") {
    return true;
  }
  if (import.meta.env.DEV) {
    if (typeof window !== "undefined") {
      try {
        if (localStorage.getItem(STORAGE_KEY) === "0") {
          return false;
        }
      } catch {
        /* ignore */
      }
    }
    return true;
  }
  if (typeof window !== "undefined") {
    try {
      if (window.location.search.includes("perf=1")) {
        return true;
      }
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored === "1") {
        return true;
      }
      if (stored === "0") {
        return false;
      }
    } catch {
      /* non-browser (tests) */
    }
  }
  return false;
}

export function setPerfEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY, enabled ? "1" : "0");
  } catch {
    /* ignore */
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(PERF_CHANGED));
  }
}

export function togglePerfEnabled(): boolean {
  const next = !isPerfEnabled();
  setPerfEnabled(next);
  return next;
}

export function subscribePerfEnabled(onChange: () => void): () => void {
  const handler = () => onChange();
  window.addEventListener(PERF_CHANGED, handler);
  return () => window.removeEventListener(PERF_CHANGED, handler);
}

export function readGraphPerfSnapshot(): PerfSnapshot | null {
  return (window as Window & { __SAMPLEGRAPH_PERF__?: PerfSnapshot }).__SAMPLEGRAPH_PERF__ ?? null;
}

export function readBridgePerfSnapshot(): BridgePerfSnapshot | null {
  return (
    (window as Window & { __SAMPLEGRAPH_BRIDGE_PERF__?: BridgePerfSnapshot })
      .__SAMPLEGRAPH_BRIDGE_PERF__ ?? null
  );
}