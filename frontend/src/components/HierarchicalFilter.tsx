import { useMemo, useState, type ReactElement, type ReactNode } from "react";

import { expandHierarchySelection, groupNodesByDimension } from "../lib/hierarchy";
import type { HierarchyNodeRecord } from "../types";

import "./panels.css";

interface Props {
  nodes: HierarchyNodeRecord[];
  childrenMap: Map<string, string[]>;
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  children?: ReactNode;
}

const DIMENSION_LABELS: Record<string, string> = {
  genre: "Genre",
  instrument: "Instrument",
  role: "Role",
  fx: "FX",
  character: "Character",
};

function DimTree({
  dimNodes,
  selected,
  onToggle,
}: {
  dimNodes: HierarchyNodeRecord[];
  selected: Set<string>;
  onToggle: (id: string) => void;
}) {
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
                <input type="checkbox" checked={selected.has(n.id)} onChange={() => onToggle(n.id)} />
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
              <input type="checkbox" checked={selected.has(n.id)} onChange={() => onToggle(n.id)} />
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

export function HierarchicalFilter({ nodes, childrenMap, selectedIds, onChange, children }: Props) {
  const [openDims, setOpenDims] = useState<Set<string>>(() => new Set());
  const byDim = useMemo(() => groupNodesByDimension(nodes), [nodes]);
  const selected = useMemo(() => new Set(selectedIds), [selectedIds]);
  const expanded = useMemo(
    () => expandHierarchySelection(selectedIds, childrenMap),
    [selectedIds, childrenMap],
  );

  const toggle = (id: string) => {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange([...next]);
  };

  return (
    <div className="hierarchy-filter">
      <div className="hierarchy-hint">Matching scope: {expanded.size} tag nodes</div>
      {[...byDim.entries()].map(([dim, dimNodes]) => (
        <div key={dim} className="hierarchy-dim-block">
          <button
            type="button"
            className="hierarchy-dim-toggle"
            onClick={() => {
              const next = new Set(openDims);
              if (next.has(dim)) next.delete(dim);
              else next.add(dim);
              setOpenDims(next);
            }}
          >
            {DIMENSION_LABELS[dim] ?? dim} {openDims.has(dim) ? "-" : "+"}
          </button>
          {openDims.has(dim) ? (
            <DimTree dimNodes={dimNodes} selected={selected} onToggle={toggle} />
          ) : null}
        </div>
      ))}
      {children}
    </div>
  );
}