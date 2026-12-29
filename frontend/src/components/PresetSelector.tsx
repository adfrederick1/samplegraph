import { useCallback, useEffect, useState } from "react";

import { bridge } from "../lib/bridge";
import { api } from "../lib/api";
import { isTauri } from "../lib/tauri";
import type { GraphPreset, GraphPresetConfig } from "../types";


interface Props {
  currentConfig: GraphPresetConfig;
  onApply: (config: GraphPresetConfig) => void;
}

export function PresetSelector({ currentConfig, onApply }: Props) {
  const [presets, setPresets] = useState<GraphPreset[]>([]);
  const [saving, setSaving] = useState(false);
  const [presetName, setPresetName] = useState("");

  const reload = useCallback(async () => {
    try {
      setPresets(isTauri() ? await bridge.getPresets() : await api.listPresets());
    } catch {
      setPresets([]);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const saveCurrent = async () => {
    const name = presetName.trim();
    if (!name) return;
    if (isTauri()) {
      await bridge.savePreset(name, currentConfig, false);
    } else {
      await api.savePreset(name, currentConfig, false);
    }
    setPresetName("");
    setSaving(false);
    await reload();
  };

  const deletePreset = async (id: number, e: React.MouseEvent) => {
    e.stopPropagation();
    if (isTauri()) {
      await bridge.deletePreset(id);
    } else {
      await api.deletePreset(id);
    }
    await reload();
  };

  return (
    <section>
      <h3>Presets</h3>
      <div className="preset-dropdown-wrap">
        <select
          value=""
          onChange={(e) => {
            const id = Number(e.target.value);
            const preset = presets.find((p) => p.id === id);
            if (preset) onApply(preset.config);
          }}
        >
          <option value="">Load preset...</option>
          {presets.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>
      {presets.length > 0 && (
        <ul className="preset-list">
          {presets.map((p) => (
            <li key={p.id} className="preset-list-item">
              <span className="preset-list-name">{p.name}</span>
              <button
                type="button"
                className="chip-remove"
                title="Delete preset"
                onClick={(e) => void deletePreset(p.id, e)}
              >
                x
              </button>
            </li>
          ))}
        </ul>
      )}
      {!saving ? (
        <button type="button" onClick={() => setSaving(true)} style={{ marginTop: 8 }}>
          Save Current as Preset
        </button>
      ) : (
        <div className="preset-save-row">
          <input
            type="text"
            placeholder="Preset name..."
            value={presetName}
            onChange={(e) => setPresetName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void saveCurrent();
              if (e.key === "Escape") setSaving(false);
            }}
            autoFocus
          />
          <button type="button" onClick={() => void saveCurrent()} disabled={!presetName.trim()}>
            Save
          </button>
          <button type="button" onClick={() => setSaving(false)}>
            Cancel
          </button>
        </div>
      )}
    </section>
  );
}