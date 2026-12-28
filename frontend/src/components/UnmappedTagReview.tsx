import { useCallback, useEffect, useState } from "react";

import type { HierarchyNodeRecord, UnmappedTagRecord } from "../types";

import "./panels.css";

interface Props {
  hierarchyNodes: HierarchyNodeRecord[];
  onPlaced: () => void;
}

export function UnmappedTagReview({ hierarchyNodes, onPlaced }: Props) {
  const [items, setItems] = useState<UnmappedTagRecord[]>([]);
  const [open, setOpen] = useState(false);

  const reload = useCallback(async () => {
    const res = await fetch("/api/tags/unmapped");
    if (res.ok) {
      setItems((await res.json()) as UnmappedTagRecord[]);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const accept = async (item: UnmappedTagRecord) => {
    const label = item.tag.replace(/\b\w/g, (c) => c.toUpperCase());
    await fetch("/api/tags/hierarchy", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        label,
        parent_id: item.suggested_parent,
        dimension: item.suggested_dimension || "genre",
        raw_aliases: [item.tag],
      }),
    });
    await reload();
    onPlaced();
  };

  const dismiss = async (tag: string) => {
    await fetch(`/api/tags/unmapped/${encodeURIComponent(tag)}/dismiss`, { method: "POST" });
    await reload();
  };

  if (items.length === 0) return null;

  return (
    <div className="unmapped-wrap">
      <button type="button" className="unmapped-badge" onClick={() => setOpen((v) => !v)}>
        {items.length} unmapped tags
      </button>
      {open && (
        <div className="unmapped-panel">
          {items.slice(0, 8).map((item) => (
            <div key={item.tag} className="unmapped-row">
              <span>
                {item.tag} ({item.sample_count})
              </span>
              <span className="unmapped-sug">
                {item.suggested_parent
                  ? hierarchyNodes.find((n) => n.id === item.suggested_parent)?.label ??
                    item.suggested_parent
                  : item.suggested_dimension}
              </span>
              <button type="button" onClick={() => void accept(item)}>
                Accept
              </button>
              <button type="button" onClick={() => void dismiss(item.tag)}>
                Dismiss
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}