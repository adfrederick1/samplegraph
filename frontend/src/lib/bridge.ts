import { invoke } from "@tauri-apps/api/core";

import type {
  AppStatus,
  EdgeType,
  GraphFilters,
  GraphPreset,
  GraphPresetConfig,
  GraphSnapshot,
  SpliceDbInfo,
} from "../types";
import { httpInvoke } from "./httpInvoke";
import { isTauri, usesHttpSidecar } from "./tauri";

const bridgeRecent: { command: string; ms: number }[] = [];

function recordBridgeTiming(command: string, ms: number) {
  bridgeRecent.unshift({ command, ms });
  bridgeRecent.splice(12);
  if (typeof window !== "undefined") {
    (window as Window & { __SAMPLEGRAPH_BRIDGE_PERF__?: unknown }).__SAMPLEGRAPH_BRIDGE_PERF__ = {
      lastCommand: command,
      lastMs: ms,
      recent: [...bridgeRecent],
    };
    if (import.meta.env.DEV) {
      console.log(`[SG IPC] ${command} ${ms.toFixed(1)}ms`);
    }
  }
}

async function invokeCommand<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  if (!isTauri()) {
    throw new Error(`Tauri command ${command} called outside Tauri runtime`);
  }
  const t0 = performance.now();
  try {
    if (usesHttpSidecar()) {
      return await httpInvoke<T>(command, args);
    }
    return await invoke<T>(command, args);
  } finally {
    recordBridgeTiming(command, performance.now() - t0);
  }
}

export const bridge = {
  isTauri,

  getAppStatus: () => invokeCommand<AppStatus>("get_app_status"),

  discoverSpliceDb: () => invokeCommand<SpliceDbInfo | null>("discover_splice_db"),

  importSpliceCatalog: (path: string) =>
    invokeCommand<import("../types").IngestResult>("import_splice_catalog", { path }),

  markOnboardingComplete: () => invokeCommand<void>("mark_onboarding_complete"),

  getGraphSnapshot: () => invokeCommand<GraphSnapshot>("get_graph_snapshot"),

  setFilters: (filters: GraphFilters) =>
    invokeCommand<GraphSnapshot>("set_filters", { filters }),

  setColorBy: (colorBy: string) =>
    invokeCommand<GraphSnapshot>("set_color_by", { colorBy }),

  setActiveEdges: (activeEdges: Record<EdgeType, boolean>) =>
    invokeCommand<GraphSnapshot>("set_active_edges", { activeEdges }),

  setLayoutMode: (layoutMode: string) =>
    invokeCommand<GraphSnapshot>("set_layout_mode", { layoutMode }),

  clickNode: (id: number) => invokeCommand<import("../types").ClickNodeResult>("click_node", { id }),

  auditionSample: (id: number) =>
    invokeCommand<import("../types").ClickNodeResult>("audition_sample", { id }),

  pausePlayback: () =>
    invokeCommand<import("../types").PlaybackControlResult>("pause_playback"),

  resumePlayback: () =>
    invokeCommand<import("../types").PlaybackControlResult>("resume_playback"),

  clickBackground: () => invokeCommand<void>("click_background"),

  hoverNode: (id: number | null) => invokeCommand<void>("hover_node", { id }),

  shiftClickNode: (id: number) => invokeCommand<GraphSnapshot>("shift_click_node", { id }),

  getPresets: () => invokeCommand<GraphPreset[]>("get_presets"),

  savePreset: (name: string, config: GraphPresetConfig, isDefault: boolean) =>
    invokeCommand<GraphPreset[]>("save_preset", { name, config, isDefault }),

  applyPreset: (config: GraphPresetConfig) =>
    invokeCommand<GraphSnapshot>("apply_preset", { config }),

  deletePreset: (id: number) => invokeCommand<GraphPreset[]>("delete_preset", { id }),

  updateSampleTags: (sampleId: number, tags: string[]) =>
    invokeCommand<GraphSnapshot>("update_sample_tags", { sampleId, tags }),

  updateSampleFields: (
    sampleId: number,
    fields: { audio_key?: string | null; bpm?: number | null },
  ) =>
    invokeCommand<GraphSnapshot>("update_sample_fields", {
      sampleId,
      audioKey: fields.audio_key,
      bpm: fields.bpm,
    }),

  tagAutocomplete: (q: string, limit = 8) =>
    invokeCommand<string[]>("tag_autocomplete", { q, limit }),

  getDragPaths: (anchorId: number) =>
    invokeCommand<string[]>("get_drag_paths", { anchorId }),

  startFileDrag: (paths: string[]) =>
    invokeCommand<void>("start_file_drag", { paths }),

  recordDragToSession: (sampleIds: number[]) =>
    invokeCommand<void>("record_drag_to_session", { sampleIds }),

  readAudioFile: (path: string) => invokeCommand<number[]>("read_audio_file", { path }),

  getWaveform: (sampleId: number) =>
    invokeCommand<number[]>("get_waveform", { sampleId }),

  getSimilar: (sampleId: number) =>
    invokeCommand<import("../types").SimilarNeighbor[]>("get_similar", { sampleId }),

  getPlaybackPos: () =>
    invokeCommand<{ positionSecs: number; durationSecs: number }>("get_playback_pos"),

  undoEdit: (sampleId: number) =>
    invokeCommand<GraphSnapshot>("undo_edit", { sampleId }),

  saveScreenshot: (bytes: number[], filename?: string) =>
    invokeCommand<string>("save_screenshot", { bytes, filename: filename ?? null }),

  expandAudioPaths: (paths: string[]) =>
    invokeCommand<string[]>("expand_audio_paths", { paths }),

  ingestSamples: (paths: string[]) =>
    invokeCommand<import("../types").IngestResult>("ingest_samples", { paths }),

  ingestProgress: () =>
    invokeCommand<import("../types").IngestProgressResponse>("ingest_progress"),
};