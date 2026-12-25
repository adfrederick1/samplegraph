import { useMemo, useRef, useState } from "react";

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
import { computeEdgeRadius } from "./lib/palette";
import { computeClusterLabels } from "./lib/clusters";
import { toggleMultiSelect } from "./lib/dragToDAW";
import type { ColorBy, EdgeType, GraphFilters, GraphNode } from "./types";

const DEFAULT_EDGES: Record<EdgeType, boolean> = {
  genre: true,
  key: true,
  bpm: false,
  pack: false,
};

const DEFAULT_FILTERS: GraphFilters = {
  search: "",
  genre: "",
  key: "",
  type: "",
  bpmMin: 0,
  bpmMax: 999,
  custom: [],
};

export default function App() {
  const [colorBy, setColorBy] = useState<ColorBy>("genre");
  const [activeEdges, setActiveEdges] = useState(DEFAULT_EDGES);
  const [hovered, setHovered] = useState<GraphNode | null>(null);
  const [selected, setSelected] = useState<GraphNode | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(() => new Set());
  const suppressClickRef = useRef(false);
  const [filters, setFilters] = useState<GraphFilters>(DEFAULT_FILTERS);

  const { data, loading, error } = useGraphData(activeEdges);
  const filtered = useFilteredGraph(data, filters);
  const { playingId, error: playError, togglePlay } = useAudioPlayer();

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
          />
          <FilterBar
            data={data ?? filtered}
            filters={filters}
            onChange={(patch) => setFilters((f) => ({ ...f, ...patch }))}
          />
          <div className="panel panel-stats">
            <div className="stat-value">{filtered.nodes.length}</div>
            <div className="stat-label">Samples</div>
            <div className="stat-value" style={{ marginTop: 8 }}>
              {filtered.links.length}
            </div>
            <div className="stat-label">Connections</div>
          </div>
          <InfoPanel node={infoNode} />
          <AudioPlayer node={selected} playingId={playingId} error={playError} />
        </>
      )}
      {!loading && filtered && filtered.nodes.length === 0 && (
        <div className="graph-status">No samples match filters</div>
      )}
    </>
  );
}