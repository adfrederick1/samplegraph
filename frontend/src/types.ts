export interface GraphNode {
  id: number;
  name: string;
  key: string;
  bpm: number;
  type: string;
  genre: string;
  pack: string;
  tags: string[];
  canonicalTags?: string[];
  path: string;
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

export interface MetadataFilter {
  field: "genre" | "key" | "type" | "pack" | "tag";
  mode: "is" | "is_not";
  value: string;
}

export interface GraphFilters {
  search: string;
  keys: string[];
  types: string[];
  bpmMin: number;
  bpmMax: number;
  custom: MetadataFilter[];
  hierarchyTagIds: string[];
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