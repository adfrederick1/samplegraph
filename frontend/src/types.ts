export interface GraphNode {
  id: number;
  name: string;
  key: string;
  bpm: number;
  type: string;
  genre: string;
  pack: string;
  tags: string[];
  path: string;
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

export type EdgeType = "genre" | "key" | "bpm" | "pack";

export interface MetadataFilter {
  field: "genre" | "key" | "type" | "pack" | "tag";
  mode: "is" | "is_not";
  value: string;
}

export interface GraphFilters {
  search: string;
  genre: string;
  key: string;
  type: string;
  bpmMin: number;
  bpmMax: number;
  custom: MetadataFilter[];
}

export interface ClusterLabel {
  id: number;
  label: string;
  nodeIds: number[];
}