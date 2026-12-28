import { PresetSelector } from "./PresetSelector";
import { buildLegend } from "../lib/palette";
import type { ColorBy, ColorContext, EdgeType, GraphNode, GraphPresetConfig } from "../types";


import "./panels.css";

interface Props {
  colorBy: ColorBy;
  onColorBy: (v: ColorBy) => void;
  activeEdges: Record<EdgeType, boolean>;
  onToggleEdge: (t: EdgeType) => void;
  nodes: GraphNode[];
  densityNote: string;
  presetConfig: GraphPresetConfig;
  onApplyPreset: (config: GraphPresetConfig) => void;
  colorContext?: ColorContext;
}

const EDGE_TYPES: EdgeType[] = ["genre", "key", "bpm", "pack", "tag"];

export function ControlPanel({
  colorBy,
  onColorBy,
  activeEdges,
  onToggleEdge,
  nodes,
  densityNote,
  presetConfig,
  onApplyPreset,
  colorContext,
}: Props) {
  const legend = buildLegend(nodes, colorBy, colorContext);

  return (
    <div className="panel panel-left">
      <h2>SampleGraph</h2>
      <PresetSelector currentConfig={presetConfig} onApply={onApplyPreset} />
      <section>
        <h3>Color By</h3>
        <label className="row">
          Attribute
          <select value={colorBy} onChange={(e) => onColorBy(e.target.value as ColorBy)}>
            <option value="genre">Genre</option>
            <option value="key">Key</option>
            <option value="type">Type</option>
            <option value="pack">Pack</option>
            <option value="instrument">Instrument</option>
          </select>
        </label>
      </section>
      <section>
        <h3>Edges Show</h3>
        <div className="btn-row">
          {EDGE_TYPES.map((t) => (
            <button
              key={t}
              type="button"
              className={activeEdges[t] ? "active" : ""}
              onClick={() => onToggleEdge(t)}
            >
              {t === "bpm" ? "BPM" : t.charAt(0).toUpperCase() + t.slice(1)}
            </button>
          ))}
        </div>
        <p className="hint">{densityNote}</p>
      </section>
      <section>
        <h3>Legend</h3>
        {legend.map((item) => (
          <div key={item.label} className="legend-row">
            <span className="legend-dot" style={{ background: item.color }} />
            {item.label}
          </div>
        ))}
      </section>
    </div>
  );
}
