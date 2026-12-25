import { useMemo, useState } from "react";

import type { GraphData, GraphFilters, MetadataFilter } from "../types";

import "./panels.css";

interface Props {
  data: GraphData;
  filters: GraphFilters;
  onChange: (patch: Partial<GraphFilters>) => void;
}

const FILTER_FIELDS = [
  { value: "genre", label: "Genre" },
  { value: "key", label: "Key" },
  { value: "type", label: "Type" },
  { value: "pack", label: "Pack" },
  { value: "tag", label: "Tag" },
] as const;

export function FilterBar({ data, filters, onChange }: Props) {
  const [pendingField, setPendingField] = useState<MetadataFilter["field"]>("tag");
  const [pendingMode, setPendingMode] = useState<"is" | "is_not">("is");
  const [pendingValue, setPendingValue] = useState("");

  const genres = useMemo(() => {
    const s = new Set(data.nodes.map((n) => n.genre));
    return [...s].sort();
  }, [data]);

  const keys = useMemo(() => {
    const s = new Set(data.nodes.map((n) => n.key).filter(Boolean));
    return [...s].sort();
  }, [data]);

  const allTags = useMemo(() => {
    const s = new Set<string>();
    data.nodes.forEach((n) => n.tags.forEach((t) => s.add(t)));
    return [...s].sort();
  }, [data]);

  const valuesForField = useMemo(() => {
    switch (pendingField) {
      case "genre":
        return genres;
      case "key":
        return keys;
      case "type":
        return ["oneshot", "loop"];
      case "pack":
        return [...new Set(data.nodes.map((n) => n.pack))].sort();
      case "tag":
        return allTags;
    }
  }, [pendingField, genres, keys, allTags, data.nodes]);

  const addFilter = () => {
    if (!pendingValue) return;
    const f: MetadataFilter = { field: pendingField, mode: pendingMode, value: pendingValue };
    onChange({ custom: [...filters.custom, f] });
    setPendingValue("");
  };

  const removeFilter = (idx: number) => {
    onChange({ custom: filters.custom.filter((_, i) => i !== idx) });
  };

  return (
    <div className="panel panel-filter">
      <input
        type="search"
        placeholder="Search name, tags, pack..."
        value={filters.search}
        onChange={(e) => onChange({ search: e.target.value })}
      />
      <select value={filters.genre} onChange={(e) => onChange({ genre: e.target.value })}>
        <option value="">All genres</option>
        {genres.map((g) => (
          <option key={g} value={g}>{g}</option>
        ))}
      </select>
      <select value={filters.key} onChange={(e) => onChange({ key: e.target.value })}>
        <option value="">All keys</option>
        {keys.map((k) => (
          <option key={k} value={k}>{k}</option>
        ))}
      </select>
      <select value={filters.type} onChange={(e) => onChange({ type: e.target.value })}>
        <option value="">All types</option>
        <option value="oneshot">One-shot</option>
        <option value="loop">Loop</option>
      </select>

      {/* Custom metadata filter builder */}
      <div className="custom-filter-row">
        <select value={pendingField} onChange={(e) => { setPendingField(e.target.value as MetadataFilter["field"]); setPendingValue(""); }}>
          {FILTER_FIELDS.map((f) => (
            <option key={f.value} value={f.value}>{f.label}</option>
          ))}
        </select>
        <select value={pendingMode} onChange={(e) => setPendingMode(e.target.value as "is" | "is_not")}>
          <option value="is">is</option>
          <option value="is_not">is not</option>
        </select>
        <select value={pendingValue} onChange={(e) => setPendingValue(e.target.value)}>
          <option value="">--</option>
          {valuesForField.map((v) => (
            <option key={v} value={v}>{v}</option>
          ))}
        </select>
        <button type="button" onClick={addFilter} disabled={!pendingValue}>+</button>
      </div>

      {/* Active custom filters */}
      {filters.custom.map((f, i) => (
        <span key={i} className="filter-chip">
          {f.field} {f.mode === "is" ? "=" : "!="} {f.value}
          <button type="button" className="chip-remove" onClick={() => removeFilter(i)}>x</button>
        </span>
      ))}
    </div>
  );
}