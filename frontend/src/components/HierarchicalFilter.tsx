import { useMemo, useState, type ReactElement, type ReactNode } from "react";

import { CollapsibleSection } from "./CollapsibleSection";
import { DIMENSION_LABELS, HIERARCHY_DIMENSION_ORDER } from "../lib/constants";
import {
  expandHierarchySelection,
  groupNodesByDimension,
  isHierarchyIndeterminate,
  toggleHierarchySelection,
} from "../lib/hierarchy";
import type { HierarchyFilterMode, HierarchyNodeRecord } from "../types";

interface Props {
  nodes: HierarchyNodeRecord[];
  childrenMap: Map<string, string[]>;
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  filterModes: Partial<Record<string, HierarchyFilterMode>>;
  onFilterModeChange: (dimension: string, mode: HierarchyFilterMode) => void;
  children?: ReactNode;
}

function DimTree({
  dimNodes,
  selected,
  childrenMap,
  onToggle,
}: {
  dimNodes: HierarchyNodeRecord[];
  selected: Set<string>;
  childrenMap: Map<string, string[]>;
  onToggle: (id: string) => void;
}) {
  const checkboxRef = (id: string, el: HTMLInputElement | null) => {
    if (!el) return;
    el.indeterminate = isHierarchyIndeterminate(id, selected, childrenMap);
  };
  const idsInDim = useMemo(() => new Set(dimNodes.map((n) => n.id)), [dimNodes]);

  const renderChildren = (parentId: string | null, depth: number): ReactElement | null => {
    const level = dimNodes.filter(
      (n) =>
        (parentId === null && (!n.parent_id || !idsInDim.has(n.parent_id))) ||
        n.parent_id === parentId,
    );
    if (parentId !== null) {
      const direct = dimNodes.filter((n) => n.parent_id === parentId);
      if (direct.length === 0) return null;
      return (
        <ul className="hierarchy-tree" style={{ paddingLeft: depth ? 12 : 0 }}>
          {direct.map((n) => (
            <li key={n.id}>
              <label className="hierarchy-row">
                <input
                  type="checkbox"
                  ref={(el) => checkboxRef(n.id, el)}
                  checked={selected.has(n.id)}
                  onChange={() => onToggle(n.id)}
                />
                {n.label}
              </label>
              {renderChildren(n.id, depth + 1)}
            </li>
          ))}
        </ul>
      );
    }
    return (
      <ul className="hierarchy-tree">
        {level.map((n) => (
          <li key={n.id}>
            <label className="hierarchy-row">
              <input
                type="checkbox"
                ref={(el) => checkboxRef(n.id, el)}
                checked={selected.has(n.id)}
                onChange={() => onToggle(n.id)}
              />
              {n.label}
            </label>
            {renderChildren(n.id, 1)}
          </li>
        ))}
      </ul>
    );
  };

  return <>{renderChildren(null, 0)}</>;
}

export function HierarchicalFilter({
  nodes,
  childrenMap,
  selectedIds,
  onChange,
  filterModes,
  onFilterModeChange,
  children,
}: Props) {
  const [openDims, setOpenDims] = useState<Set<string>>(() => new Set());
  const byDim = useMemo(() => groupNodesByDimension(nodes), [nodes]);
  const selected = useMemo(() => new Set(selectedIds), [selectedIds]);
  const expanded = useMemo(
    () => expandHierarchySelection(selectedIds, childrenMap),
    [selectedIds, childrenMap],
  );

  const toggle = (id: string) => {
    onChange(toggleHierarchySelection(selectedIds, id, childrenMap));
  };

  return (
    <div className="hierarchy-filter">
      <div className="hierarchy-hint">Matching scope: {expanded.size} tag nodes</div>
      {[
        ...HIERARCHY_DIMENSION_ORDER.filter((d) => byDim.has(d)),
        ...[...byDim.keys()].filter(
          (d) => !(HIERARCHY_DIMENSION_ORDER as readonly string[]).includes(d),
        ),
      ].map((dim) => {
        const dimNodes = byDim.get(dim);
        if (!dimNodes) return null;
        return (
          <CollapsibleSection
            key={dim}
            title={DIMENSION_LABELS[dim] ?? dim}
            open={openDims.has(dim)}
            onToggle={() => {
              const next = new Set(openDims);
              if (next.has(dim)) next.delete(dim);
              else next.add(dim);
              setOpenDims(next);
            }}
          >
            <label className="hierarchy-mode-row">
              Match tags
              <select
                value={filterModes[dim] ?? "any"}
                onChange={(e) =>
                  onFilterModeChange(dim, e.target.value as HierarchyFilterMode)
                }
                onClick={(e) => e.stopPropagation()}
                onPointerDown={(e) => e.stopPropagation()}
              >
                <option value="any">Any (OR)</option>
                <option value="all">All (AND)</option>
                <option value="none">None (NOT)</option>
              </select>
            </label>
            <DimTree
              dimNodes={dimNodes}
              selected={selected}
              childrenMap={childrenMap}
              onToggle={toggle}
            />
          </CollapsibleSection>
        );
      })}
      {children}
    </div>
  );
}