import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { AudioPlayer } from "./components/AudioPlayer";
import { ControlPanel } from "./components/ControlPanel";
import { FilterBar } from "./components/FilterBar";
import { ForceGraphView } from "./components/ForceGraphView";
import { GraphErrorBoundary } from "./components/GraphErrorBoundary";
import { InfoPanel } from "./components/InfoPanel";
import "./components/panels.css";
import { useAudioPlayer } from "./hooks/useAudioPlayer";
import { useFilteredGraph } from "./hooks/useFilteredGraph";
import { useGraphData } from "./hooks/useGraphData";
import { useTagHierarchy } from "./hooks/useTagHierarchy";
import { computeEdgeRadius } from "./lib/palette";
import { computeClusterLabels } from "./lib/clusters";
import { toggleMultiSelect } from "./lib/dragToDAW";
import type {
  ColorBy,
  ColorContext,
  EdgeType,
  GraphFilters,
  GraphNode,
  GraphPresetConfig,
} from "./types";

const DEFAULT_EDGES: Record<EdgeType, boolean> = {
  genre: true,
  key: true,
  bpm: false,
  pack: false,
  tag: false,
};

const DEFAULT_FILTERS: GraphFilters = {
  search: "",
  keys: [],
  types: [],
  bpmMin: 0,
  bpmMax: 999,
  custom: [],
  hierarchyTagIds: [],
  sessionId: null,
};

export default function App() {
  const [colorBy, setColorBy] = useState<ColorBy>("genre");
  const [activeEdges, setActiveEdges] = useState(DEFAULT_EDGES);
  const [hovered, setHovered] = useState<GraphNode | null>(null);
  const [selected, setSelected] = useState<GraphNode | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(() => new Set());
  const suppressClickRef = useRef(false);
  const [filters, setFilters] = useState<GraphFilters>(DEFAULT_FILTERS);
  const [graphRefresh, setGraphRefresh] = useState(0);
  const activeSessionRef = useRef<number | null>(null);

  const { nodes: hierarchyNodes, childrenMap, reload: reloadHierarchy } = useTagHierarchy();
  const { data, loading, error, reload } = useGraphData(activeEdges, graphRefresh);
  const filtered = useFilteredGraph(data, filters, {
    hierarchyChildrenMap: childrenMap,
  });
  const { playingId, error: playError, togglePlay } = useAudioPlayer();

  // Auto-create a session on load (invisible to user)
  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch("/api/sessions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        });
        if (res.ok) {
          const data = (await res.json()) as { id: number };
          activeSessionRef.current = data.id;
        }
      } catch {
        /* session creation is optional */
      }
    })();
  }, []);

  // Load default preset on mount
  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch("/api/presets/default");
        if (!res.ok) return;
        const preset = (await res.json()) as { config: GraphPresetConfig };
        applyPreset(preset.config);
      } catch {
        /* use built-in defaults */
      }
    })();
  }, []);

  const presetConfig: GraphPresetConfig = useMemo(
    () => ({ colorBy, activeEdges, filters }),
    [colorBy, activeEdges, filters],
  );

  const applyPreset = (config: GraphPresetConfig) => {
    if (config.colorBy) setColorBy(config.colorBy);
    if (config.activeEdges) setActiveEdges(config.activeEdges);
    if (config.filters) {
      setFilters({
        ...DEFAULT_FILTERS,
        ...config.filters,
        hierarchyTagIds: config.filters.hierarchyTagIds ?? [],
      });
    }
  };

  const bumpGraph = useCallback(() => {
    setGraphRefresh((k) => k + 1);
    void reload();
    void reloadHierarchy();
  }, [reload, reloadHierarchy]);

  const recordDragToSession = useCallback(
    async (sampleIds: number[]) => {
      const sid = activeSessionRef.current;
      if (sid == null) return;
      await fetch(`/api/sessions/${sid}/samples`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sample_ids: sampleIds }),
      });
    },
    [],
  );

  // Genre IDs selected in the hierarchy filter (genre dimension only)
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

  const densityNote = useMemo(() => {
    if (!filtered) return "";
    const maxPossible = (filtered.nodes.length * (filtered.nodes.length - 1)) / 2;
    const pct = ((filtered.links.length / Math.max(maxPossible, 1)) * 100).toFixed(2);
    const radius = computeEdgeRadius(filtered.links.length, filtered.nodes.length);
    return `Density: ${pct}% -- edge radius ${radius.toFixed(2)}`;
  }, [filtered]);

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
                key={colorBy}
                graphData={filtered}
                colorBy={colorBy}
                onHover={setHovered}
                onNodeClick={handleNodeClick}
                playingId={playingId}
                clusterLabels={clusterLabels}
                selectedIds={selectedIds}
                suppressClickRef={suppressClickRef}
                onSamplesDragged={(ids) => void recordDragToSession(ids)}
                colorContext={colorContext}
              />
            </GraphErrorBoundary>
          </div>
          <ControlPanel
            colorBy={colorBy}
            onColorBy={setColorBy}
            activeEdges={activeEdges}
            onToggleEdge={(t) => setActiveEdges((e) => ({ ...e, [t]: !e[t] }))}
            nodes={filtered.nodes}
            densityNote={densityNote}
            presetConfig={presetConfig}
            onApplyPreset={applyPreset}
            colorContext={colorContext}
          />
          <FilterBar
            data={data ?? filtered}
            filters={filters}
            onChange={(patch) => setFilters((f) => ({ ...f, ...patch }))}
            hierarchyNodes={hierarchyNodes}
            hierarchyChildrenMap={childrenMap}
            onHierarchyPlaced={bumpGraph}
          />
          <div className="panel panel-stats">
            <div className="stat-value">{filtered.nodes.length}</div>
            <div className="stat-label">Samples</div>
            <div className="stat-value" style={{ marginTop: 8 }}>
              {filtered.links.length}
            </div>
            <div className="stat-label">Connections</div>
          </div>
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