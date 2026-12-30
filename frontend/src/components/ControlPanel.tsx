import { PresetSelector } from "./PresetSelector";
import { StatsPanel } from "./StatsPanel";
import { EDGE_TOGGLE_TYPES } from "../lib/constants";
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
  presets: GraphPreset[];
  onPresetsReload: () => Promise<void>;
  presetConfig: GraphPresetConfig;
  onApplyPreset: (config: GraphPresetConfig) => void;
  layoutMode: LayoutMode;
  onLayoutMode: (mode: LayoutMode) => void;
  nodeCount: number;
  linkCount: number;
  onRedraw?: () => void;
}

export function ControlPanel({
  colorBy,
  onColorBy,
  activeEdges,
  onToggleEdge,
  legend,
  presets,
  onPresetsReload,
  presetConfig,
  onApplyPreset,
  layoutMode,
  onLayoutMode,
  nodeCount,
  linkCount,
  onRedraw,
}: Props) {

  return (
    <div className="panel panel-left">
      <div className="panel-left-header">
        <h2>SampleGraph</h2>
        <img src={logoSrc} alt="SampleGraph logo" className="panel-left-logo" />
      </div>
      <StatsPanel
        nodeCount={nodeCount}
        linkCount={linkCount}
        layoutMode={layoutMode}
        onRedraw={onRedraw}
      />
      <PresetSelector
        presets={presets}
        onPresetsReload={onPresetsReload}
        currentConfig={presetConfig}
        onApply={onApplyPreset}
      />
      <section>
        <div className="section-header-row section-header-row--split">
          <h3 className="section-inline-label">Color By</h3>
          <select value={colorBy} onChange={(e) => onColorBy(e.target.value as ColorBy)}>
            <option value="genre">Genre</option>
            <option value="key">Key</option>
            <option value="type">Type</option>
            <option value="pack">Pack</option>
            <option value="instrument">Instrument</option>
          </select>
        </div>
      </section>
      <section>
        <h3>Layout</h3>
        <div
          className="toggle-switch toggle-switch--panel"
          data-active={layoutMode === "projection" ? "projection" : "force"}
        >
          <span className="toggle-switch-indicator" aria-hidden />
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
            {EDGE_TOGGLE_TYPES.map((t) => (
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
        </section>
      )}
      <section>
        <h3>Legend</h3>
        <div className="legend-scroll">
          {legend.map((item) => (
            <div key={item.label} className="legend-row">
              <span className="legend-dot" style={{ background: item.color }} />
              {item.label}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
