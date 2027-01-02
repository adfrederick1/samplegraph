import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  readFilterExpanded,
  writeFilterExpanded,
} from "../lib/filterExpandedStorage";

import { CollapsibleSection } from "./CollapsibleSection";
import { HierarchicalFilter } from "./HierarchicalFilter";
import { toggleInArray } from "../lib/collections";
import {
  allKeyFilterSelectionIds,
  buildKeyFilterTree,
  formatKeyFilterLabel,
  isKeyFilterChecked,
  isKeyFilterIndeterminate,
  keyFilterChildrenMap,
  nodeKeyFilterId,
  toggleKeyFilterSelection,
} from "../lib/keyDisplay";
import { BPM_MAX, BPM_MIN } from "../lib/constants";
import { buildClearFiltersPatch } from "../lib/graphFilters";
import {
  SEARCH_FILTER_DEBOUNCE_MS,
  cancelSearchFilterApply,
  scheduleSearchFilterApply,
  type SearchDebounceHandle,
} from "../lib/searchFilterTiming";
import type { GraphData, GraphFilters, HierarchyNodeRecord } from "../types";

interface Props {
  data: GraphData;
  filters: GraphFilters;
  onChange: (patch: Partial<GraphFilters>) => void;
  hierarchyNodes: HierarchyNodeRecord[];
  hierarchyChildrenMap: Map<string, string[]>;
  hierarchyError?: string | null;
  /** All key filter IDs from the full unfiltered sample set. */
  availableKeys?: string[];
  /** All sample types from the full unfiltered sample set. */
  availableTypes?: string[];
}

export type FilterBarHandle = {
  focusSearch: () => void;
};

const SEARCH_FOCUS_FLASH_MS = 700;

export const FilterBar = forwardRef<FilterBarHandle, Props>(function FilterBar(
  {
    data,
    filters,
    onChange,
    hierarchyNodes,
    hierarchyChildrenMap,
    hierarchyError,
    availableKeys: availableKeysProp,
    availableTypes: availableTypesProp,
  },
  ref,
) {
  const [expanded, setExpanded] = useState(() => {
    if (typeof sessionStorage === "undefined") return false;
    return readFilterExpanded(sessionStorage);
  });
  const [keysOpen, setKeysOpen] = useState(false);
  const [typesOpen, setTypesOpen] = useState(false);
  const [bpmOpen, setBpmOpen] = useState(false);
  const [searchDraft, setSearchDraft] = useState(filters.search);
  const [searchFocusFlash, setSearchFocusFlash] = useState(false);
  const searchDebounceRef = useRef<SearchDebounceHandle | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchFlashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useImperativeHandle(
    ref,
    () => ({
      focusSearch() {
        const input = searchInputRef.current;
        if (!input) return;
        input.focus();
        input.select();
        if (searchFlashTimerRef.current) {
          clearTimeout(searchFlashTimerRef.current);
        }
        setSearchFocusFlash(true);
        searchFlashTimerRef.current = setTimeout(() => {
          setSearchFocusFlash(false);
          searchFlashTimerRef.current = null;
        }, SEARCH_FOCUS_FLASH_MS);
      },
    }),
    [],
  );

  useEffect(() => {
    setSearchDraft(filters.search);
  }, [filters.search]);

  useEffect(
    () => () => {
      cancelSearchFilterApply(searchDebounceRef.current);
      if (searchFlashTimerRef.current) {
        clearTimeout(searchFlashTimerRef.current);
      }
    },
    [],
  );

  const setExpandedPersist = useCallback((next: boolean | ((v: boolean) => boolean)) => {
    setExpanded((prev) => {
      const value = typeof next === "function" ? next(prev) : next;
      try {
        writeFilterExpanded(sessionStorage, value);
      } catch {
        /* ignore quota / private mode */
      }
      return value;
    });
  }, []);

  const allKeys = useMemo(() => {
    if (availableKeysProp && availableKeysProp.length > 0) return availableKeysProp;
    const s = new Set<string>();
    for (const n of data.nodes) {
      const id = nodeKeyFilterId(n);
      if (id) s.add(id);
    }
    return [...s].sort();
  }, [data, availableKeysProp]);

  const keyTree = useMemo(() => buildKeyFilterTree(allKeys), [allKeys]);
  const keyChildrenMap = useMemo(() => keyFilterChildrenMap(keyTree), [keyTree]);

  const allTypes = useMemo(() => {
    if (availableTypesProp && availableTypesProp.length > 0) return availableTypesProp;
    const s = new Set(data.nodes.map((n) => n.type).filter(Boolean));
    return [...s].sort();
  }, [data, availableTypesProp]);

  const activeFilterCount = useMemo(() => {
    let c = 0;
    c += filters.keys.length;
    c += filters.types.length;
    if (searchDraft) c++;
    if (filters.bpmMin > BPM_MIN || filters.bpmMax < BPM_MAX) c++;
    c += filters.hierarchyTagIds.length;
    return c;
  }, [filters, searchDraft]);

  const onSearchDraftChange = useCallback(
    (value: string) => {
      setSearchDraft(value);
      searchDebounceRef.current = scheduleSearchFilterApply(
        SEARCH_FILTER_DEBOUNCE_MS,
        searchDebounceRef.current,
        () => {
          searchDebounceRef.current = null;
          onChange({ search: value });
        },
      );
    },
    [onChange],
  );

  const clearAll = () => {
    cancelSearchFilterApply(searchDebounceRef.current);
    searchDebounceRef.current = null;
    setSearchDraft("");
    onChange(buildClearFiltersPatch());
  };

  return (
    <div className="panel panel-filter">
      <div className="filter-top-row">
        <input
          ref={searchInputRef}
          type="search"
          className={searchFocusFlash ? "filter-search-input filter-search-focus-flash" : "filter-search-input"}
          placeholder="Search"
          value={searchDraft}
          onChange={(e) => onSearchDraftChange(e.target.value)}
        />
        <button
          type="button"
          className="filter-toggle-btn"
          onClick={() => setExpandedPersist((v) => !v)}
        >
          Filters {activeFilterCount > 0 ? `(${activeFilterCount})` : ""}{" "}
          {expanded ? "-" : "+"}
        </button>
      </div>

      {expanded && (
        <div
          className="filter-expanded"
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
        >
          {hierarchyError ? <div className="error-hint">{hierarchyError}</div> : null}
          <div className="filter-actions-row">
            <button type="button" onClick={clearAll}>
              Clear All
            </button>
            <button
              type="button"
              onClick={() => {
                onChange({
                  keys: allKeyFilterSelectionIds(keyTree),
                  types: [...allTypes],
                });
              }}
            >
              Select All
            </button>
          </div>

          <HierarchicalFilter
            nodes={hierarchyNodes}
            childrenMap={hierarchyChildrenMap}
            selectedIds={filters.hierarchyTagIds}
            onChange={(ids) => onChange({ hierarchyTagIds: ids })}
            filterModes={filters.hierarchyFilterModes ?? {}}
            onFilterModeChange={(dimension, mode) =>
              onChange({
                hierarchyFilterModes: {
                  ...(filters.hierarchyFilterModes ?? {}),
                  [dimension]: mode,
                },
              })
            }
          >
            <CollapsibleSection
              title="Key"
              open={keysOpen}
              onToggle={() => setKeysOpen((v) => !v)}
            >
              <ul className="hierarchy-tree">
                {keyTree.map((group) => (
                  <li key={group.pitch}>
                    <label className="hierarchy-row">
                      <input
                        type="checkbox"
                        ref={(el) => {
                          if (el) {
                            el.indeterminate = isKeyFilterIndeterminate(
                              group.pitch,
                              filters.keys,
                              keyChildrenMap,
                            );
                          }
                        }}
                        checked={filters.keys.includes(group.pitch)}
                        onChange={() =>
                          onChange({
                            keys: toggleKeyFilterSelection(
                              filters.keys,
                              group.pitch,
                              keyChildrenMap,
                            ),
                          })
                        }
                      />
                      {formatKeyFilterLabel(group.pitch)}
                    </label>
                    {group.children.length > 0 ? (
                      <ul className="hierarchy-tree" style={{ paddingLeft: 12 }}>
                        {group.children.map((child) => (
                          <li key={child}>
                            <label className="hierarchy-row">
                              <input
                                type="checkbox"
                                checked={isKeyFilterChecked(child, filters.keys)}
                                onChange={() =>
                                  onChange({
                                    keys: toggleKeyFilterSelection(
                                      filters.keys,
                                      child,
                                      keyChildrenMap,
                                    ),
                                  })
                                }
                              />
                              {formatKeyFilterLabel(child)}
                            </label>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </li>
                ))}
              </ul>
            </CollapsibleSection>

            <CollapsibleSection
              title="Type"
              open={typesOpen}
              onToggle={() => setTypesOpen((v) => !v)}
            >
              <ul className="hierarchy-tree">
                {allTypes.map((t) => (
                  <li key={t}>
                    <label className="hierarchy-row">
                      <input
                        type="checkbox"
                        checked={filters.types.includes(t)}
                        onChange={() => onChange({ types: toggleInArray(filters.types, t) })}
                      />
                      {t}
                    </label>
                  </li>
                ))}
              </ul>
            </CollapsibleSection>

            <CollapsibleSection title="BPM" open={bpmOpen} onToggle={() => setBpmOpen((v) => !v)}>
              <div className="bpm-range-row">
                <label className="hierarchy-row">
                  Min
                  <input
                    type="number"
                    min={BPM_MIN}
                    max={BPM_MAX}
                    value={filters.bpmMin}
                    onChange={(e) =>
                      onChange({ bpmMin: Math.max(BPM_MIN, Number(e.target.value) || BPM_MIN) })
                    }
                    className="bpm-input"
                  />
                </label>
                <label className="hierarchy-row">
                  Max
                  <input
                    type="number"
                    min={BPM_MIN}
                    max={BPM_MAX}
                    value={filters.bpmMax}
                    onChange={(e) =>
                      onChange({ bpmMax: Math.min(BPM_MAX, Number(e.target.value) || BPM_MAX) })
                    }
                    className="bpm-input"
                  />
                </label>
              </div>
            </CollapsibleSection>
          </HierarchicalFilter>
        </div>
      )}
    </div>
  );
});