import { useEffect } from "react";

import { api } from "../lib/api";
import type { GraphPresetConfig } from "../types";

export function useDefaultPreset(applyPreset: (config: GraphPresetConfig) => void) {
  useEffect(() => {
    void (async () => {
      try {
        const preset = await api.getDefaultPreset();
        applyPreset(preset.config);
      } catch {
        /* use built-in defaults */
      }
    })();
  }, [applyPreset]);
}