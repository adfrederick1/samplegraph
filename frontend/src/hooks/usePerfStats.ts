import { useCallback, useEffect, useRef, useState } from "react";
import type { ForceGraphMethods } from "react-force-graph-3d";

import type { GraphNode } from "../types";

export interface PerfSnapshot {
  fps: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  warmupMs: number | null;
  engineRunning: boolean;
  lastEngineTickMs: number | null;
  nodeCount: number;
  linkCount: number;
  capturedAt: number;
}

const initial: PerfSnapshot = {
  fps: 0,
  drawCalls: 0,
  triangles: 0,
  geometries: 0,
  textures: 0,
  warmupMs: null,
  engineRunning: true,
  lastEngineTickMs: null,
  nodeCount: 0,
  linkCount: 0,
  capturedAt: 0,
};

export function usePerfStats(
  graphRef: React.RefObject<ForceGraphMethods<GraphNode, object> | undefined>,
  nodeCount: number,
  linkCount: number,
) {
  const [stats, setStats] = useState<PerfSnapshot>({ ...initial, nodeCount, linkCount });
  const warmupStartRef = useRef<number | null>(null);
  const warmupMsRef = useRef<number | null>(null);
  const engineRunningRef = useRef(true);
  const lastTickAtRef = useRef<number | null>(null);
  const lastEngineTickMsRef = useRef<number | null>(null);

  const onEngineTick = useCallback(() => {
    const now = performance.now();
    if (lastTickAtRef.current !== null) {
      lastEngineTickMsRef.current = now - lastTickAtRef.current;
    }
    lastTickAtRef.current = now;
    engineRunningRef.current = true;
    if (warmupStartRef.current === null) {
      warmupStartRef.current = now;
    }
  }, []);

  const onEngineStop = useCallback(() => {
    engineRunningRef.current = false;
    if (warmupStartRef.current !== null && warmupMsRef.current === null) {
      warmupMsRef.current = performance.now() - warmupStartRef.current;
    }
  }, []);

  useEffect(() => {
    warmupStartRef.current = performance.now();
    warmupMsRef.current = null;
    engineRunningRef.current = true;
    lastTickAtRef.current = null;
  }, [nodeCount, linkCount]);

  useEffect(() => {
    let raf = 0;
    let frameCount = 0;
    let windowStart = performance.now();

    const tick = () => {
      frameCount++;
      const now = performance.now();
      const elapsed = now - windowStart;
      if (elapsed >= 1000) {
        const fps = (frameCount * 1000) / elapsed;
        frameCount = 0;
        windowStart = now;

        let drawCalls = 0;
        let triangles = 0;
        let geometries = 0;
        let textures = 0;
        const g = graphRef.current;
        if (g) {
          try {
            const renderer = g.renderer();
            const info = renderer.info;
            drawCalls = info.render.calls;
            triangles = info.render.triangles;
            geometries = info.memory.geometries;
            textures = info.memory.textures;
          } catch {
            /* graph not ready */
          }
        }

        const snapshot: PerfSnapshot = {
          fps: Math.round(fps * 10) / 10,
          drawCalls,
          triangles,
          geometries,
          textures,
          warmupMs: warmupMsRef.current,
          engineRunning: engineRunningRef.current,
          lastEngineTickMs: lastEngineTickMsRef.current,
          nodeCount,
          linkCount,
          capturedAt: Date.now(),
        };
        setStats(snapshot);
        if (import.meta.env.DEV) {
          (window as Window & { __SAMPLEGRAPH_PERF__?: PerfSnapshot }).__SAMPLEGRAPH_PERF__ =
            snapshot;
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [graphRef, nodeCount, linkCount]);

  return { stats, onEngineTick, onEngineStop };
}