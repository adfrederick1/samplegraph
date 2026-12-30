# ADR 16: Staged progress UX for batch inference

## Status

Accepted

## Context

Ingesting multiple samples runs CLAP and five classifier heads per file. Wall-clock time is dominated by ONNX inference and varies with hardware; per-file progress is lumpy and often completes in bursts between polling intervals.

## Decision

- Backend reports coarse **stages** (`reading`, `embedding`, `classifying`, `integrating`, `done`) plus `files_done` / `files_total` within the active stage.
- Frontend maps stages to fixed bar ranges (`STAGE_WEIGHTS` in `frontend/src/lib/importProgress.ts`), calibrated from `models/metrics/pipeline_benchmark.json` produced by `bench_pipeline`.
- The visible bar uses `transition: width 400ms ease-out` and `Math.max(previousTarget, computed)` so it only moves forward and glides between polls.
- Stage labels are user-facing copy ("Analyzing audio content...") rather than raw percentages.

## Consequences

- Progress is theatrical but stable: users see readable stages even when a stage finishes between two polls.
- Bar ranges are pre-calibrated; unusual batches (all huge files) may finish faster or slower than the bar suggests, but stage labels remain informative.

## Alternatives considered

- Honest per-file progress: rejected (jumpy, often stays at 0% then jumps to 100%).
- Fully adaptive per-run timing: rejected (extra complexity for marginal accuracy).