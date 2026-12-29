import type { EdgeType, GraphFilters } from "../types";

export const BPM_MIN = 0;
export const BPM_MAX = 999;

export const DEFAULT_EDGES: Record<EdgeType, boolean> = {
  genre: true,
  key: true,
  bpm: false,
  pack: false,
  tag: false,
};

export const EDGE_TYPES: EdgeType[] = ["genre", "key", "bpm", "pack", "tag"];

export const DEFAULT_FILTERS: GraphFilters = {
  search: "",
  keys: [],
  types: [],
  bpmMin: BPM_MIN,
  bpmMax: BPM_MAX,
  custom: [],
  hierarchyTagIds: [],
  sessionId: null,
};

export const DIMENSION_LABELS: Record<string, string> = {
  instrument: "Instrument",
  genre: "Genre",
  key: "Key",
  fx: "FX",
  role: "Role",
  character: "Character",
};

export const HIERARCHY_DIMENSION_ORDER = [
  "instrument",
  "genre",
  "key",
  "fx",
  "role",
  "character",
] as const;