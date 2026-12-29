import type {
  GraphData,
  GraphPreset,
  GraphPresetConfig,
  HierarchyNodeRecord,
  SessionRecord,
  UnmappedTagRecord,
} from "../types";

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, init);
  if (!res.ok) {
    const detail = await res.text().catch(() => res.statusText);
    throw new Error(detail || `Request failed: ${res.status}`);
  }
  if (res.status === 204) {
    return undefined as T;
  }
  return (await res.json()) as T;
}

export const api = {
  getHealth: () => apiFetch<{ status: string }>("/api/health"),

  getGraph: (edges: string) =>
    apiFetch<GraphData>(`/api/graph?edges=${encodeURIComponent(edges)}`),

  getTagHierarchy: () => apiFetch<HierarchyNodeRecord[]>("/api/tags/hierarchy"),

  tagAutocomplete: (q: string, limit = 8) =>
    apiFetch<string[]>(`/api/tags/autocomplete?q=${encodeURIComponent(q)}&limit=${limit}`),

  getUnmappedTags: () => apiFetch<UnmappedTagRecord[]>("/api/tags/unmapped"),

  addHierarchyNode: (body: {
    label: string;
    parent_id: string | null;
    dimension: string;
    raw_aliases?: string[];
  }) =>
    apiFetch<{ id: string }>("/api/tags/hierarchy", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),

  dismissUnmappedTag: (tag: string) =>
    apiFetch<{ status: string }>(
      `/api/tags/unmapped/${encodeURIComponent(tag)}/dismiss`,
      { method: "POST" },
    ),

  updateSampleTags: (sampleId: number, tags: string[]) =>
    apiFetch<Record<string, unknown>>(`/api/samples/${sampleId}/tags`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tags }),
    }),

  updateSampleFields: (
    sampleId: number,
    fields: { audio_key?: string | null; bpm?: number | null },
  ) =>
    apiFetch<Record<string, unknown>>(`/api/samples/${sampleId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(fields),
    }),

  undoSampleEdit: (sampleId: number) =>
    apiFetch<Record<string, unknown>>(`/api/samples/${sampleId}/undo`, { method: "POST" }),

  streamAudioUrl: (sampleId: number) => `/api/audio/${sampleId}`,

  createSession: (name?: string) =>
    apiFetch<Pick<SessionRecord, "id" | "name">>("/api/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(name ? { name } : {}),
    }),

  addSessionSamples: (sessionId: number, sampleIds: number[]) =>
    apiFetch<SessionRecord>(`/api/sessions/${sessionId}/samples`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sample_ids: sampleIds }),
    }),

  listPresets: () => apiFetch<GraphPreset[]>("/api/presets"),

  getDefaultPreset: () => apiFetch<GraphPreset>("/api/presets/default"),

  savePreset: (name: string, config: GraphPresetConfig, isDefault = false) =>
    apiFetch<GraphPreset>("/api/presets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, config, is_default: isDefault }),
    }),

  deletePreset: (id: number) =>
    apiFetch<void>(`/api/presets/${id}`, { method: "DELETE" }),

  getSimilar: (sampleId: number, k = 5) =>
    apiFetch<{ id: number; name: string; score: number; genre: string; path: string }[]>(
      `/api/similar/${sampleId}?k=${k}`,
    ),

  getProjection: (modelId?: string) => {
    const q = modelId ? `?model_id=${encodeURIComponent(modelId)}` : "";
    return apiFetch<{
      positions: Record<string, [number, number, number]>;
      explained_variance: number[];
      model_id: string;
    }>(`/api/projection${q}`);
  },
};