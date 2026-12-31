// Calibrated from models/metrics/pipeline_benchmark.json (121 nonsplice files).
export const STAGE_WEIGHTS = {
  reading: { start: 0.0, end: 0.13 },
  embedding: { start: 0.13, end: 0.93 },
  classifying: { start: 0.93, end: 0.96 },
  integrating: { start: 0.96, end: 1.0 },
} as const;

export type IngestStageKey = keyof typeof STAGE_WEIGHTS | "done";

const STAGE_LABELS: Record<string, string> = {
  reading: "Reading audio files...",
  embedding: "Analyzing audio content...",
  classifying: "Generating genre, instrument, key labels...",
  integrating: "Placing samples in graph...",
  done: "Added samples to your graph",
};

export function stageLabel(stage: string): string {
  return STAGE_LABELS[stage] ?? "Processing...";
}

export function targetProgressPercent(
  stage: string,
  filesDone: number,
  filesTotal: number,
  previousTarget = 0,
): number {
  if (stage === "done") {
    return 100;
  }
  const key = stage as keyof typeof STAGE_WEIGHTS;
  const weights = STAGE_WEIGHTS[key];
  if (!weights || filesTotal <= 0) {
    return Math.max(previousTarget, weights?.start ?? 0);
  }
  const ratio = Math.min(1, Math.max(0, filesDone / filesTotal));
  const raw = weights.start + (weights.end - weights.start) * ratio;
  return Math.max(previousTarget, Math.min(99, raw * 100));
}

export const AUDIO_EXTENSIONS = new Set([
  ".wav",
  ".mp3",
  ".flac",
  ".aiff",
  ".aif",
  ".ogg",
]);

export function filterAudioPaths(paths: string[]): string[] {
  return paths.filter((p) => {
    const base = p.split(/[/\\]/).pop()?.toLowerCase() ?? "";
    if (base === ".ds_store" || base.startsWith("._")) {
      return false;
    }
    const lower = p.toLowerCase();
    for (const ext of AUDIO_EXTENSIONS) {
      if (lower.endsWith(ext)) {
        return true;
      }
    }
    return false;
  });
}

function normalizePathForCompare(path: string): string {
  return path.replace(/\\/g, "/").toLowerCase();
}

/**
 * Paths to import from a webview drop, omitting files from an in-app drag-to-DAW session.
 * Dropping those same files back onto the window must not re-ingest them.
 */
export function audioPathsForIngest(
  outboundDragPaths: string[] | null | undefined,
  droppedPaths: string[],
): string[] {
  const audio = filterAudioPaths(droppedPaths);
  if (!outboundDragPaths?.length) {
    return audio;
  }
  const outbound = new Set(outboundDragPaths.map(normalizePathForCompare));
  return audio.filter((p) => !outbound.has(normalizePathForCompare(p)));
}