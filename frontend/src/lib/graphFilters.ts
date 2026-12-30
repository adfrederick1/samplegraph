import { DEFAULT_FILTERS } from "./constants";
import type { GraphFilters } from "../types";

/** Reset all user-applied graph filters to defaults (search, hierarchy, BPM, etc.). */
export function buildClearFiltersPatch(): Partial<GraphFilters> {
  return {
    search: DEFAULT_FILTERS.search,
    keys: DEFAULT_FILTERS.keys,
    types: DEFAULT_FILTERS.types,
    bpmMin: DEFAULT_FILTERS.bpmMin,
    bpmMax: DEFAULT_FILTERS.bpmMax,
    custom: DEFAULT_FILTERS.custom,
    hierarchyTagIds: DEFAULT_FILTERS.hierarchyTagIds,
    hierarchyFilterModes: DEFAULT_FILTERS.hierarchyFilterModes,
  };
}