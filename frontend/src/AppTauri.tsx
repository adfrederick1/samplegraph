import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ForceGraphMethods } from "react-force-graph-3d";

import { AudioPlayer } from "./components/AudioPlayer";
import { ControlPanel } from "./components/ControlPanel";
import { FilterBar } from "./components/FilterBar";
import { ForceGraphView } from "./components/ForceGraphView";
import { GraphErrorBoundary } from "./components/GraphErrorBoundary";
import { InfoPanel } from "./components/InfoPanel";
import { ProfilerHud } from "./components/ProfilerHud";
import { createCommandQueue } from "./lib/commandQueue";
import { StatsPanel } from "./components/StatsPanel";
import { bridge } from "./lib/bridge";
import { createDevApi, exportGraphPngViaBridge } from "./lib/devApi";
import { togglePerfEnabled } from "./lib/perf";
import type {
  ColorBy,
  ColorContext,
  EdgeType,
  GraphData,
  GraphFilters,
  GraphLink,
  GraphNode,
  GraphPresetConfig,
  GraphSnapshot,
  HierarchyNodeRecord,
  LayoutMode,
  SimilarNeighbor,
} from "./types";

function hierarchyChildrenMap(nodes: HierarchyNodeRecord[]): Map<string, string[]> {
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

/**
 * Convert a snapshot node into a GraphNode for D3.
 * In force mode, strip x/y/z so D3 assigns random initial positions
 * (all-zero positions cause degenerate force simulation).
 */
function snapshotNodeForD3(n: GraphNode, forceMode: boolean): GraphNode {
  const base: GraphNode = {
    ...n,
    name: n.name || n.path.split("/").pop() || String(n.id),
    fx: n.fx ?? undefined,
    fy: n.fy ?? undefined,
    fz: n.fz ?? undefined,
  };
  if (forceMode) {
    delete base.x;
    delete base.y;
    delete base.z;
  }
  return base;
}

function sparkleLinks(
  primaryId: number,
  neighbors: SimilarNeighbor[],
): GraphLink[] {
  return neighbors.map((n) => ({
    source: primaryId,
    target: n.id,
    reasons: ["similarity"],
    strength: n.score,
  }));
}

export default function AppTauri() {
  // --- Graph structure state (expensive, from Rust) ---
  const [snapshot, setSnapshot] = useState<GraphSnapshot | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [rebuilding, setRebuilding] = useState(false);

  // --- Selection state (cheap, local) ---
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [multiSelectedIds, setMultiSelectedIds] = useState<number[]>([]);
  const [playingId, setPlayingId] = useState<number | null>(null);
  const [playError, setPlayError] = useState<string | null>(null);
  const [similarNeighbors, setSimilarNeighbors] = useState<SimilarNeighbor[]>([]);
  const [hovered, setHovered] = useState<GraphNode | null>(null);

  const [redrawCounter, setRedrawCounter] = useState(0);
  const suppressClickRef = useRef(false);
  const graphApiRef = useRef<ForceGraphMethods<GraphNode, object> | undefined>(undefined);

  // Stable graph data ref: persists D3 node positions across renders.
  const stableGraphRef = useRef<{
    data: GraphData;
    generation: number;
    nodeMap: Map<number, GraphNode>;
  } | null>(null);

  const exportPng = useCallback(async () => exportGraphPngViaBridge(), []);

  // --- Helpers ---

  /** Replace the snapshot (structural change). Resets selection. */
  const applySnapshot = useCallback((s: GraphSnapshot) => {
    setSnapshot(s);
    setSelectedId(s.selection.selectedId);
    setMultiSelectedIds(s.selection.selectedIds);
    setPlayingId(s.playingId);
    setPlayError(s.playError);
    setSimilarNeighbors(s.similarNeighbors);
  }, []);

  /** Serialized command queue: latest-wins for structural ops. */
  const queueRef = useRef(
    createCommandQueue({
      onStart: () => setRebuilding(true),
      onResult: (s) => applySnapshot(s),
      onError: (e) => {
        if (import.meta.env.DEV) console.error("[SG] queue error:", e);
      },
      onEnd: () => setRebuilding(false),
    }),
  );

  /** Enqueue a structural op (filter, edge, layout, preset change). */
  const enqueueOp = useCallback(
    (op: () => Promise<GraphSnapshot>) => {
      queueRef.current.enqueue(op);
    },
    [],
  );

  // --- Initial load ---
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const presets = await bridge.getPresets();
        const def = presets.find((p) => p.is_default);
        const s = def
          ? await bridge.applyPreset(def.config)
          : await bridge.getGraphSnapshot();
        if (import.meta.env.DEV) console.log("[SG] initial snapshot:", s.nodes.length, "nodes,", s.links.length, "links, gen:", s.graphGeneration);
        if (!cancelled) applySnapshot(s);
      } catch (e) {
        if (import.meta.env.DEV) console.error("[SG] load error:", e);
        if (!cancelled) setLoadError(e instanceof Error ? e.message : "Failed to load graph");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [applySnapshot]);

  // --- Keyboard shortcuts ---
  const clearSelection = useCallback(() => {
    if (playingId != null || selectedId != null) {
      bridge.clickBackground().catch(() => {});
    }
    setSelectedId(null);
    setMultiSelectedIds([]);
    setSimilarNeighbors([]);
    setPlayingId(null);
    setPlayError(null);
  }, [playingId, selectedId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        clearSelection();
      }
      if (e.key.toLowerCase() === "p" && e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey) {
        togglePerfEnabled();
      }
      if (e.key.toLowerCase() === "s" && e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey) {
        void exportPng().then((path) => {
          if (import.meta.env.DEV) console.log("[SG] screenshot:", path);
        });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [exportPng, clearSelection]);

  // --- Global window APIs ---
  useEffect(() => {
    window.samplegraph = {
      readAudioFile: async (filePath: string) => {
        const bytes = await bridge.readAudioFile(filePath);
        return Uint8Array.from(bytes);
      },
      startDrag: (filePaths: string[]) => {
        void bridge.startFileDrag(filePaths);
      },
      exportPng,
    };
    if (import.meta.env.DEV) {
      window.__SAMPLEGRAPH_DEV__ = createDevApi({
        exportPng,
        onSnapshot: applySnapshot,
      });
    }
  }, [exportPng, applySnapshot]);

  // --- Derived selection set (for highlights) ---
  const selectedIds = useMemo(() => {
    const ids = new Set(multiSelectedIds);
    if (selectedId != null) ids.add(selectedId);
    return ids;
  }, [selectedId, multiSelectedIds]);

  // --- Graph data: ONLY changes on structural rebuild (new generation) ---
  const graphData: GraphData | null = useMemo(() => {
    if (!snapshot) return null;
    const gen = snapshot.graphGeneration;
    const isForce = snapshot.layoutMode === "force";
    const stable = stableGraphRef.current;

    if (stable && stable.generation === gen) {
      // Same generation: update colors in-place, keep same reference.
      for (const sn of snapshot.nodes) {
        const existing = stable.nodeMap.get(sn.id);
        if (existing && sn.color) {
          existing.color = sn.color;
        }
      }
      return stable.data;
    }

    // New generation: create fresh node/link objects.
    const nodes = snapshot.nodes.map((n) => snapshotNodeForD3(n, isForce));
    const links: GraphLink[] = snapshot.links.map((l) => ({
      source: l.source,
      target: l.target,
      reasons: l.reasons,
      strength: l.strength,
    }));
    const nodeMap = new Map<number, GraphNode>();
    for (const node of nodes) {
      nodeMap.set(node.id, node);
    }
    const data: GraphData = { nodes, links };
    stableGraphRef.current = { data, generation: gen, nodeMap };
    return data;
  }, [snapshot]);

  // --- Similarity sparkle links: overlay on top of stable graph ---
  const displayGraphData: GraphData | null = useMemo(() => {
    if (!graphData) return null;
    if (selectedId == null || similarNeighbors.length === 0) return graphData;
    const extra = sparkleLinks(selectedId, similarNeighbors);
    return {
      nodes: graphData.nodes,
      links: [...graphData.links, ...extra],
    };
  }, [graphData, selectedId, similarNeighbors]);

  const colorContext: ColorContext = useMemo(() => {
    if (!snapshot) return {};
    const genreSet = new Set(
      snapshot.hierarchyNodes.filter((n) => n.dimension === "genre").map((n) => n.id),
    );
    return {
      hierarchyNodes: snapshot.hierarchyNodes,
      selectedGenreIds: snapshot.filters.hierarchyTagIds.filter((id) => genreSet.has(id)),
    };
  }, [snapshot?.hierarchyNodes, snapshot?.filters.hierarchyTagIds]);

  const presetConfig: GraphPresetConfig | null = useMemo(() => {
    if (!snapshot) return null;
    return {
      colorBy: snapshot.colorBy,
      activeEdges: snapshot.activeEdges,
      filters: snapshot.filters,
    };
  }, [snapshot?.colorBy, snapshot?.activeEdges, snapshot?.filters]);

  // --- Hover ---
  const onHover = useCallback((node: GraphNode | null) => {
    setHovered(node);
  }, []);

  // --- Click handlers ---
  const handleBackgroundClick = useCallback(
    (_event: MouseEvent) => clearSelection(),
    [clearSelection],
  );

  const handleNodeClick = useCallback(
    (node: GraphNode, event: MouseEvent) => {
      if (suppressClickRef.current) {
        suppressClickRef.current = false;
        return;
      }
      if (event.shiftKey) {
        setMultiSelectedIds((prev) => {
          const idx = prev.indexOf(node.id);
          if (idx >= 0) {
            const next = [...prev];
            next.splice(idx, 1);
            return next;
          }
          return [...prev, node.id];
        });
        setSelectedId(node.id);
        // Tell Rust about shift-click (for session tracking etc.) but don't await
        bridge.shiftClickNode(node.id).catch(() => {});
        return;
      }

      const wasPlaying = playingId === node.id;
      if (wasPlaying) {
        // Toggle off
        setSelectedId(null);
        setMultiSelectedIds([]);
        setSimilarNeighbors([]);
        setPlayingId(null);
        setPlayError(null);
        bridge.clickBackground().catch(() => {});
        return;
      }

      // Select + play
      setSelectedId(node.id);
      setMultiSelectedIds([node.id]);
      setSimilarNeighbors([]);
      setPlayError(null);

      // Fire-and-forget: audio + similar neighbors
      bridge.clickNode(node.id).then((r) => {
        setPlayingId(r.snapshot.playingId);
        setPlayError(r.snapshot.playError);
        setSimilarNeighbors(r.snapshot.similarNeighbors);
      }).catch((e) => {
        setPlayError(e instanceof Error ? e.message : "playback error");
      });
    },
    [playingId],
  );

  // Track latest filters in a ref so rapid filter clicks accumulate correctly
  // even before the previous enqueueOp resolves.
  const pendingFiltersRef = useRef<GraphFilters | null>(null);
  const latestFilters = pendingFiltersRef.current ?? snapshot?.filters ?? null;

  const applyFilters = useCallback(
    (patch: Partial<GraphFilters>) => {
      const base = pendingFiltersRef.current ?? snapshot?.filters;
      if (!base) return;
      const next = { ...base, ...patch };
      pendingFiltersRef.current = next;
      enqueueOp(() =>
        bridge.setFilters(next).then((s) => {
          pendingFiltersRef.current = null;
          return s;
        }),
      );
    },
    [snapshot, enqueueOp],
  );

  const bumpGraph = useCallback(() => {
    enqueueOp(() => bridge.getGraphSnapshot());
  }, [enqueueOp]);

  // --- Render ---
  if (loading) {
    return (
      <>
        <div className="graph-status">Loading graph...</div>
        <ProfilerHud />
      </>
    );
  }
  if (loadError) {
    return (
      <>
        <div className="graph-status error">{loadError}</div>
        <ProfilerHud />
      </>
    );
  }
  if (!snapshot || !displayGraphData || !presetConfig) {
    return (
      <>
        <div className="graph-status">No graph data</div>
        <ProfilerHud />
      </>
    );
  }

  const selectedNode = selectedId != null
    ? snapshot.nodes.find((n) => n.id === selectedId) ?? null
    : null;
  const infoNode = hovered ?? selectedNode;

  return (
    <>
      {snapshot.nodes.length > 0 ? (
        <>
          <div className="graph-shell">
            {rebuilding ? <div className="rebuilding-overlay">Rebuilding graph...</div> : null}
            <GraphErrorBoundary>
              <ForceGraphView
                key={`${snapshot.layoutMode}-${snapshot.graphGeneration}-${redrawCounter}`}
                graphGeneration={snapshot.graphGeneration}
                graphData={displayGraphData}
                colorBy={snapshot.colorBy}
                onHover={onHover}
                onNodeClick={handleNodeClick}
                onBackgroundClick={handleBackgroundClick}
                playingId={playingId}
                clusterLabels={snapshot.clusterLabels}
                selectedIds={selectedIds}
                suppressClickRef={suppressClickRef}
                onSamplesDragged={(ids) => void bridge.recordDragToSession(ids)}
                onDragComplete={clearSelection}
                colorContext={colorContext}
                layoutMode={snapshot.layoutMode as LayoutMode}
                precomputedLayout={snapshot.layoutMode === "projection"}
                onGraphReady={(api) => { graphApiRef.current = api; }}
              />
            </GraphErrorBoundary>
          </div>
          <ControlPanel
            colorBy={snapshot.colorBy}
            onColorBy={(c: ColorBy) => {
              enqueueOp(() => bridge.setColorBy(c));
            }}
            activeEdges={snapshot.activeEdges}
            onToggleEdge={(t: EdgeType) => {
              const next = { ...snapshot.activeEdges, [t]: !snapshot.activeEdges[t] };
              enqueueOp(() => bridge.setActiveEdges(next));
            }}
            legend={snapshot.legend}
            densityNote={snapshot.densityNote}
            presetConfig={presetConfig}
            onApplyPreset={(cfg) => {
              enqueueOp(() => bridge.applyPreset(cfg));
            }}
            layoutMode={snapshot.layoutMode as LayoutMode}
            onLayoutMode={(mode) => {
              enqueueOp(() => bridge.setLayoutMode(mode));
            }}
          />
          <FilterBar
            data={displayGraphData}
            filters={latestFilters ?? snapshot.filters}
            onChange={applyFilters}
            hierarchyNodes={snapshot.hierarchyNodes}
            hierarchyChildrenMap={hierarchyChildrenMap(snapshot.hierarchyNodes)}
            hierarchyError={null}
            onHierarchyPlaced={bumpGraph}
            availableKeys={snapshot.availableKeys}
            availableTypes={snapshot.availableTypes}
          />
          <StatsPanel
            nodeCount={snapshot.nodes.length}
            linkCount={snapshot.links.length}
            onRedraw={() => setRedrawCounter((c) => c + 1)}
          />
          <InfoPanel
            node={infoNode}
            onTagsSaved={bumpGraph}
            useBridge
          />
          <AudioPlayer
            node={selectedNode}
            playingId={playingId}
            error={playError}
          />
        </>
      ) : (
        <div className="graph-status">No samples match filters</div>
      )}
      <ProfilerHud />
    </>
  );
}
