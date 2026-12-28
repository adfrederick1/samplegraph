import { useMemo, useState } from "react";

import { HierarchicalFilter } from "./HierarchicalFilter";
import { UnmappedTagReview } from "./UnmappedTagReview";
import type { GraphData, GraphFilters, HierarchyNodeRecord } from "../types";

import "./panels.css";

interface Props {
  data: GraphData;
  filters: GraphFilters;
  onChange: (patch: Partial<GraphFilters>) => void;
  hierarchyNodes: HierarchyNodeRecord[];
  hierarchyChildrenMap: Map<string, string[]>;
  onHierarchyPlaced: () => void;
}

export function FilterBar({
  data,
  filters,
  onChange,
  hierarchyNodes,
  hierarchyChildrenMap,
  onHierarchyPlaced,
}: Props) {
  const [expanded, setExpanded] = useState(false);
  const [keysOpen, setKeysOpen] = useState(false);
  const [typesOpen, setTypesOpen] = useState(false);
  const [bpmOpen, setBpmOpen] = useState(false);

  const allKeys = useMemo(() => {
    const s = new Set(data.nodes.map((n) => n.key).filter(Boolean));
    return [...s].sort();
  }, [data]);

  const allTypes = useMemo(() => {
    const s = new Set(data.nodes.map((n) => n.type).filter(Boolean));
    return [...s].sort();
  }, [data]);

  const activeFilterCount = useMemo(() => {
    let c = 0;
    c += filters.keys.length;
    c += filters.types.length;
    if (filters.search) c++;
    if (filters.bpmMin > 0 || filters.bpmMax < 999) c++;
    c += filters.hierarchyTagIds.length;
    return c;
  }, [filters]);

  const clearAll = () => {
    onChange({
      search: "",
      keys: [],
      types: [],
      bpmMin: 0,
      bpmMax: 999,
      custom: [],
      hierarchyTagIds: [],
    });
  };

  const toggleKey = (k: string) => {
    const next = filters.keys.includes(k)
      ? filters.keys.filter((v) => v !== k)
      : [...filters.keys, k];
    onChange({ keys: next });
  };

  const toggleType = (t: string) => {
    const next = filters.types.includes(t)
      ? filters.types.filter((v) => v !== t)
      : [...filters.types, t];
    onChange({ types: next });
  };

  return (
    <div className="panel panel-filter">
      <div className="filter-top-row">
        <input
          type="search"
          placeholder="Search name, tags, pack..."
          value={filters.search}
          onChange={(e) => onChange({ search: e.target.value })}
        />
        <button
          type="button"
          className="filter-toggle-btn"
          onClick={() => setExpanded((v) => !v)}
        >
          Filters {activeFilterCount > 0 ? `(${activeFilterCount})` : ""}{" "}
          {expanded ? "-" : "+"}
        </button>
      </div>

      {expanded && (
        <div className="filter-expanded">
          <div className="filter-actions-row">
            <button type="button" onClick={clearAll}>
              Clear All
            </button>
            <button
              type="button"
              onClick={() => {
                onChange({
                  keys: [...allKeys],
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
          >
            <div className="hierarchy-dim-block">
              <button
                type="button"
                className="hierarchy-dim-toggle"
                onClick={() => setKeysOpen((v) => !v)}
              >
                Key {keysOpen ? "-" : "+"}
              </button>
              {keysOpen && (
                <ul className="hierarchy-tree">
                  {allKeys.map((k) => (
                    <li key={k}>
                      <label className="hierarchy-row">
                        <input
                          type="checkbox"
                          checked={filters.keys.includes(k)}
                          onChange={() => toggleKey(k)}
                        />
                        {k.toUpperCase()}
                      </label>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="hierarchy-dim-block">
              <button
                type="button"
                className="hierarchy-dim-toggle"
                onClick={() => setTypesOpen((v) => !v)}
              >
                Type {typesOpen ? "-" : "+"}
              </button>
              {typesOpen && (
                <ul className="hierarchy-tree">
                  {allTypes.map((t) => (
                    <li key={t}>
                      <label className="hierarchy-row">
                        <input
                          type="checkbox"
                          checked={filters.types.includes(t)}
                          onChange={() => toggleType(t)}
                        />
                        {t}
                      </label>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="hierarchy-dim-block">
              <button
                type="button"
                className="hierarchy-dim-toggle"
                onClick={() => setBpmOpen((v) => !v)}
              >
                BPM {bpmOpen ? "-" : "+"}
              </button>
              {bpmOpen && (
                <div className="bpm-range-row">
                  <label className="hierarchy-row">
                    Min
                    <input
                      type="number"
                      min={0}
                      max={999}
                      value={filters.bpmMin}
                      onChange={(e) =>
                        onChange({ bpmMin: Math.max(0, Number(e.target.value) || 0) })
                      }
                      className="bpm-input"
                    />
                  </label>
                  <label className="hierarchy-row">
                    Max
                    <input
                      type="number"
                      min={0}
                      max={999}
                      value={filters.bpmMax}
                      onChange={(e) =>
                        onChange({ bpmMax: Math.min(999, Number(e.target.value) || 999) })
                      }
                      className="bpm-input"
                    />
                  </label>
                </div>
              )}
            </div>
          </HierarchicalFilter>

          <UnmappedTagReview
            hierarchyNodes={hierarchyNodes}
            onPlaced={onHierarchyPlaced}
          />
        </div>
      )}
    </div>
  );
}
