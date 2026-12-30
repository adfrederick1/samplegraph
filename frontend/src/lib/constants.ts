import type { EdgeType, GraphFilters } from "../types";

import { BPM_MAX, BPM_MIN } from "./repoDefaults";

export { BPM_MIN, BPM_MAX };

/** UI bootstrap only; authoritative defaults come from the Rust snapshot on load. */
export const DEFAULT_EDGES: Record<EdgeType, boolean> = {
  genre: true,
  key: true,
  bpm: false,
  pack: false,
  tag: false,
};

export const EDGE_TYPES: EdgeType[] = ["genre", "key", "bpm", "pack", "tag"];

/** Edge types exposed in the control panel (tag edges remain in the graph model). */
export const EDGE_TOGGLE_TYPES: EdgeType[] = ["genre", "key", "bpm", "pack"];

export const DEFAULT_FILTERS: GraphFilters = {
  search: "",
  keys: [],
  types: [],
  bpmMin: BPM_MIN,
  bpmMax: BPM_MAX,
  custom: [],
  hierarchyTagIds: [],
  hierarchyFilterModes: {},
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