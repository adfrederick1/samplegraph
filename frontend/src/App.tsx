import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { api } from "./lib/api";

import { AudioPlayer } from "./components/AudioPlayer";
import { ControlPanel } from "./components/ControlPanel";
import { FilterBar } from "./components/FilterBar";
import { ForceGraphView } from "./components/ForceGraphView";
import { GraphErrorBoundary } from "./components/GraphErrorBoundary";
import { InfoPanel } from "./components/InfoPanel";
import { StatsPanel } from "./components/StatsPanel";
import { useAudioPlayer } from "./hooks/useAudioPlayer";
import { useDefaultPreset } from "./hooks/useDefaultPreset";
import { useFilteredGraph } from "./hooks/useFilteredGraph";
import { useGraphData } from "./hooks/useGraphData";
import { useSessionTracking } from "./hooks/useSessionTracking";
import { useTagHierarchy } from "./hooks/useTagHierarchy";
import { buildDisplayGraph } from "./lib/displayGraph";
import { computeEdgeRadius } from "./lib/palette";
import { computeClusterLabels } from "./lib/clusters";
import { DEFAULT_EDGES, DEFAULT_FILTERS } from "./lib/constants";
import { toggleMultiSelect } from "./lib/dragToDAW";
import { playbackIntent } from "./lib/playbackIntent";
import type {
  ColorBy,
  ColorContext,
  EdgeType,
  GraphData,
  GraphFilters,
  GraphNode,
  GraphPresetConfig,
  LayoutMode,
} from "./types";

export default function App() {
  const [colorBy, setColorBy] = useState<ColorBy>("genre");
  const [activeEdges, setActiveEdges] = useState(DEFAULT_EDGES);
  const [hovered, setHovered] = useState<GraphNode | null>(null);
  const [selected, setSelected] = useState<GraphNode | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(() => new Set());
  const suppressClickRef = useRef(false);
  const [filters, setFilters] = useState<GraphFilters>(DEFAULT_FILTERS);
  const [graphRefresh, setGraphRefresh] = useState(0);
  const [layoutMode, setLayoutMode] = useState<LayoutMode>("force");
  const [projectionPositions, setProjectionPositions] = useState<
    Record<number, [number, number, number]>
  >({});
  const [similarNeighbors, setSimilarNeighbors] = useState<
    { id: number; score: number }[]
  >([]);

  const { nodes: hierarchyNodes, childrenMap, error: hierarchyError, reload: reloadHierarchy } =
    useTagHierarchy();
  const { recordDragToSession } = useSessionTracking();
  const { data, loading, error, reload } = useGraphData(activeEdges, graphRefresh);
  const filtered = useFilteredGraph(data, filters, {
    hierarchyChildrenMap: childrenMap,
  });
  const {
    playingId,
    playingIdRef,
    error: playError,
    togglePlay,
    stop: stopPlayback,
  } = useAudioPlayer();

  const clearSelection = useCallback(() => {
    setSelectedIds(new Set());
    setSelected(null);
  }, []);

  const applyPreset = useCallback((config: GraphPresetConfig) => {
    if (config.colorBy) setColorBy(config.colorBy);
    if (config.activeEdges) setActiveEdges(config.activeEdges);
    if (config.filters) {
      setFilters({
        ...DEFAULT_FILTERS,
        ...config.filters,
        hierarchyTagIds: config.filters.hierarchyTagIds ?? [],
      });
    }
  }, []);

  useDefaultPreset(applyPreset);

  const presetConfig: GraphPresetConfig = useMemo(
    () => ({ colorBy, activeEdges, filters }),
    [colorBy, activeEdges, filters],
  );

  const bumpGraph = useCallback(() => {
    setGraphRefresh((k) => k + 1);
    void reload();
    void reloadHierarchy();
  }, [reload, reloadHierarchy]);

  const selectedGenreIds = useMemo(() => {
    const genreSet = new Set(
      hierarchyNodes.filter((n) => n.dimension === "genre").map((n) => n.id),
    );
    return filters.hierarchyTagIds.filter((id) => genreSet.has(id));
  }, [hierarchyNodes, filters.hierarchyTagIds]);

  const colorContext: ColorContext = useMemo(
    () => ({ hierarchyNodes, selectedGenreIds }),
    [hierarchyNodes, selectedGenreIds],
  );

  const clusterLabels = useMemo(
    () => (filtered ? computeClusterLabels(filtered) : []),
    [filtered],
  );

  const primarySelected = useMemo(() => {
    if (selected) return selected;
    if (selectedIds.size === 1) {
      const id = [...selectedIds][0];
      return filtered?.nodes.find((n) => n.id === id) ?? null;
    }
    return null;
  }, [selected, selectedIds, filtered]);

  useEffect(() => {
    if (!primarySelected) {
      setSimilarNeighbors([]);
      return;
    }
    let cancelled = false;
    void api
      .getSimilar(primarySelected.id, 5)
      .then((rows) => {
        if (!cancelled) {
          setSimilarNeighbors(rows.map((r) => ({ id: r.id, score: r.score })));
        }
      })
      .catch(() => {
        if (!cancelled) setSimilarNeighbors([]);
      });
    return () => {
      cancelled = true;
    };
  }, [primarySelected?.id]);

  useEffect(() => {
    let cancelled = false;
    void api
      .getProjection()
      .then((res) => {
        if (cancelled) return;
        const map: Record<number, [number, number, number]> = {};
        for (const [key, pos] of Object.entries(res.positions)) {
          map[Number(key)] = pos;
        }
        setProjectionPositions(map);
        if (import.meta.env.DEV) {
          (window as Window & { __SAMPLEGRAPH_PROJECTION_READY__?: boolean }).__SAMPLEGRAPH_PROJECTION_READY__ =
            Object.keys(map).length > 0;
        }
      })
      .catch(() => {
        if (!cancelled) setProjectionPositions({});
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Base graph: nodes + tag-connection links.  Only recreated when the
  // underlying filtered data, layout mode, or projection positions change.
  // Node object references stay STABLE across sparkle-edge changes so D3
  // keeps existing positions instead of restarting the simulation.
  const baseGraph: GraphData | null = useMemo(() => {
    if (!filtered) return null;
    return buildDisplayGraph({
      filtered,
      layoutMode,
      projectionPositions,
      primarySelected: null,
      similarNeighbors: [],
    });
  }, [filtered, layoutMode, projectionPositions]);

  // Append sparkle (similarity) links without recreating node objects.
  const displayGraph: GraphData | null = useMemo(() => {
    if (!baseGraph) return null;
    if (layoutMode === "projection") return baseGraph;
    if (!primarySelected || similarNeighbors.length === 0) return baseGraph;
    const sparkle = similarNeighbors.map((n) => ({
      source: primarySelected.id,
      target: n.id,
      reasons: ["similarity"],
      strength: n.score,
    }));
    return { nodes: baseGraph.nodes, links: [...baseGraph.links, ...sparkle] };
  }, [baseGraph, layoutMode, primarySelected, similarNeighbors]);

  const densityNote = useMemo(() => {
    if (!filtered) return "";
    const maxPossible = (filtered.nodes.length * (filtered.nodes.length - 1)) / 2;
    const pct = ((filtered.links.length / Math.max(maxPossible, 1)) * 100).toFixed(2);
    const radius = computeEdgeRadius(filtered.links.length, filtered.nodes.length);
    return `Density: ${pct}% -- edge radius ${radius.toFixed(2)}`;
  }, [filtered]);

  const handleBackgroundClick = useCallback(
    (_event: MouseEvent) => {
      if (playingIdRef.current === null) {
        return;
      }
      stopPlayback();
      clearSelection();
    },
    [playingIdRef, stopPlayback, clearSelection],
  );

  const handleNodeClick = (node: GraphNode, event: MouseEvent) => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    if (event.shiftKey) {
      setSelectedIds((ids) => toggleMultiSelect(ids, node.id));
      setSelected(node);
      return;
    }
    if (playbackIntent(playingIdRef.current, node.id) === "toggle_off") {
      stopPlayback();
      clearSelection();
      return;
    }
    setSelectedIds(new Set([node.id]));
    setSelected(node);
    void togglePlay(node);
  };

  const infoNode = hovered ?? selected;

  return (
    <>
      {loading && <div className="graph-status">Loading graph...</div>}
      {error && <div className="graph-status error">{error}</div>}
      {!loading && data && filtered && filtered.nodes.length > 0 && (
        <>
          <div className="graph-shell">
            <GraphErrorBoundary>
              <ForceGraphView
                key={layoutMode}
                graphData={displayGraph ?? filtered}
                colorBy={colorBy}
                onHover={setHovered}
                onNodeClick={handleNodeClick}
                onBackgroundClick={handleBackgroundClick}
                playingId={playingId}
                clusterLabels={clusterLabels}
                selectedIds={selectedIds}
                suppressClickRef={suppressClickRef}
                onSamplesDragged={(ids) => void recordDragToSession(ids)}
                colorContext={colorContext}
                layoutMode={layoutMode}
              />
            </GraphErrorBoundary>
          </div>
          <ControlPanel
            colorBy={colorBy}
            onColorBy={setColorBy}
            activeEdges={activeEdges}
            onToggleEdge={(t: EdgeType) => setActiveEdges((e) => ({ ...e, [t]: !e[t] }))}
            nodes={filtered.nodes}
            densityNote={densityNote}
            presetConfig={presetConfig}
            onApplyPreset={applyPreset}
            colorContext={colorContext}
            layoutMode={layoutMode}
            onLayoutMode={setLayoutMode}
          />
          <FilterBar
            data={data ?? filtered}
            filters={filters}
            onChange={(patch) => setFilters((f) => ({ ...f, ...patch }))}
            hierarchyNodes={hierarchyNodes}
            hierarchyChildrenMap={childrenMap}
            hierarchyError={hierarchyError}
            onHierarchyPlaced={bumpGraph}
          />
          <StatsPanel nodeCount={filtered.nodes.length} linkCount={filtered.links.length} />
          <InfoPanel node={infoNode} onTagsSaved={bumpGraph} />
          <AudioPlayer node={selected} playingId={playingId} error={playError} />
        </>
      )}
      {!loading && filtered && filtered.nodes.length === 0 && (
        <div className="graph-status">No samples match filters</div>
      )}
    </>
  );
}