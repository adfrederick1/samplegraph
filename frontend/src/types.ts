export interface GraphNode {
  id: number;
  name: string;
  key: string;
  keyQuality?: string;
  bpm: number;
  type: string;
  genre: string;
  pack: string;
  tags: string[];
  canonicalTags?: string[];
  /** Classifier's best-guess genre tag id regardless of confidence threshold
   *  (see ADR 20). Only a fallback for color/edge grouping. */
  genreGuess?: string;
  path: string;
  color?: string;
  x?: number;
  y?: number;
  z?: number;
  fx?: number;
  fy?: number;
  fz?: number;
  durationMs?: number;
}

export interface SnapshotLink {
  source: number;
  target: number;
  reasons: string[];
  strength: number;
}

export interface LegendEntry {
  label: string;
  color: string;
}

export interface SelectionState {
  selectedId: number | null;
  selectedIds: number[];
  hoveredId: number | null;
}

export interface SimilarNeighbor {
  id: number;
  score: number;
  name: string;
  genre: string;
  key: string;
  type: string;
  bpm: number;
  pack: string;
}

export interface GraphSnapshot {
  nodes: GraphNode[];
  links: SnapshotLink[];
  clusterLabels: ClusterLabel[];
  legend: LegendEntry[];
  selection: SelectionState;
  playingId: number | null;
  layoutMode: LayoutMode;
  colorBy: ColorBy;
  activeEdges: Record<EdgeType, boolean>;
  filters: GraphFilters;
  densityNote: string;
  similarNeighbors: SimilarNeighbor[];
  infoNode: GraphNode | null;
  hierarchyNodes: HierarchyNodeRecord[];
  playError: string | null;
  /** Increments when graph structure changes; stable across color/selection changes. */
  graphGeneration: number;
  /** All key filter IDs from the full (unfiltered) sample set. */
  availableKeys: string[];
  /** All sample types from the full (unfiltered) sample set. */
  availableTypes: string[];
}

export interface IngestProgressResponse {
  stage: string;
  filesTotal: number;
  filesDone: number;
  stageDetail: string;
}

export interface AppStatus {
  sampleCount: number;
  isFirstRun: boolean;
}

export interface SpliceDbInfo {
  path: string;
  sampleCount: number;
}

export interface IngestResult {
  addedCount: number;
  errors: string[];
  snapshot: GraphSnapshot;
}

export interface ClickNodeResult {
  action: "play" | "stop";
  playingId: number | null;
  paused: boolean;
  playError: string | null;
  selection: {
    selectedId: number | null;
    selectedIds: number[];
    hoveredId: number | null;
  };
}

export interface PlaybackControlResult {
  playingId: number | null;
  paused: boolean;
}

export interface HierarchyNodeRecord {
  id: string;
  label: string;
  parent_id: string | null;
  dimension: string;
}

export interface GraphPreset {
  id: number;
  name: string;
  config: GraphPresetConfig;
  is_default: boolean;
}

export interface GraphPresetConfig {
  colorBy: ColorBy;
  activeEdges: Record<EdgeType, boolean>;
  filters: Partial<GraphFilters>;
}

export interface SessionRecord {
  id: number;
  name: string;
  created_at: string;
  sample_count: number;
  sample_ids?: number[];
}

export interface UnmappedTagRecord {
  tag: string;
  sample_count: number;
  suggested_parent: string | null;
  suggested_dimension: string | null;
  reviewed: number;
}

export interface GraphLink {
  source: number | GraphNode;
  target: number | GraphNode;
  reasons: string[];
  strength: number;
}

export interface GraphData {
  nodes: GraphNode[];
  links: GraphLink[];
}

/** Full sample row from GET /api/samples; used when list/detail API is wired in the UI. */
export interface SampleRecord {
  id: number;
  local_path: string;
  filename: string | null;
  audio_key: string | null;
  bpm: number | null;
  duration_ms: number | null;
  sample_type: string;
  pack_name: string | null;
  pack_genre: string | null;
  tags: string[];
}

export type ColorBy = "genre" | "key" | "type" | "pack" | "instrument";

export type EdgeType = "genre" | "key" | "bpm" | "pack" | "tag";

export type LayoutMode = "force" | "projection";

export interface MetadataFilter {
  field: "genre" | "key" | "type" | "pack" | "tag";
  mode: "is" | "is_not";
  value: string;
}

/** How hierarchy tag selections combine within a dimension. */
export type HierarchyFilterMode = "any" | "all" | "none";

export interface GraphFilters {
  search: string;
  keys: string[];
  types: string[];
  bpmMin: number;
  bpmMax: number;
  /** Phase 5: faceted search UI will populate structured metadata filters. */
  custom: MetadataFilter[];
  hierarchyTagIds: string[];
  /** Per-dimension hierarchy match mode; omitted dimensions use "any". */
  hierarchyFilterModes: Partial<Record<string, HierarchyFilterMode>>;
  /** Reserved for session-scoped graph filter UI; hook support exists in useFilteredGraph. */
  sessionId: number | null;
}

export interface ColorContext {
  hierarchyNodes?: HierarchyNodeRecord[];
  selectedGenreIds?: string[];
}

export interface ClusterLabel {
  id: number;
  label: string;
  nodeIds: number[];
}