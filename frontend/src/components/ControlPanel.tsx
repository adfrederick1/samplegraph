import { PresetSelector } from "./PresetSelector";
import { EDGE_TYPES } from "../lib/constants";
import logoSrc from "../assets/logo.png";
import type {
  ColorBy,
  EdgeType,
  GraphPreset,
  GraphPresetConfig,
  LayoutMode,
  LegendEntry,
} from "../types";

interface Props {
  colorBy: ColorBy;
  onColorBy: (v: ColorBy) => void;
  activeEdges: Record<EdgeType, boolean>;
  onToggleEdge: (t: EdgeType) => void;
  legend: LegendEntry[];
  densityNote: string;
  presets: GraphPreset[];
  onPresetsReload: () => Promise<void>;
  presetConfig: GraphPresetConfig;
  onApplyPreset: (config: GraphPresetConfig) => void;
  layoutMode: LayoutMode;
  onLayoutMode: (mode: LayoutMode) => void;
}

export function ControlPanel({
  colorBy,
  onColorBy,
  activeEdges,
  onToggleEdge,
  legend,
  densityNote,
  presets,
  onPresetsReload,
  presetConfig,
  onApplyPreset,
  layoutMode,
  onLayoutMode,
}: Props) {

  return (
    <div className="panel panel-left">
      <div className="panel-left-header">
        <h2>SampleGraph</h2>
        <img src={logoSrc} alt="SampleGraph logo" className="panel-left-logo" />
      </div>
      <PresetSelector
        presets={presets}
        onPresetsReload={onPresetsReload}
        currentConfig={presetConfig}
        onApply={onApplyPreset}
      />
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
        <h3>Layout</h3>
        <div className="btn-row">
          <button
            type="button"
            className={layoutMode === "force" ? "active" : ""}
            onClick={() => onLayoutMode("force")}
          >
            Tag Connections
          </button>
          <button
            type="button"
            className={layoutMode === "projection" ? "active" : ""}
            onClick={() => onLayoutMode("projection")}
          >
            Sonic Similarity
          </button>
        </div>
      </section>
      {layoutMode === "force" && (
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
      )}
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
