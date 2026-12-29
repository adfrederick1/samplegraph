import type { PerfSnapshot } from "../hooks/usePerfStats";

interface Props {
  stats: PerfSnapshot;
}

export function PerfOverlay({ stats }: Props) {
  if (!import.meta.env.DEV) {
    return null;
  }

  return (
    <div className="perf-overlay" data-perf-overlay="true">
      <div>FPS {stats.fps.toFixed(1)}</div>
      <div data-perf-draw-calls>
        Draw calls {stats.drawCalls}
      </div>
      <div data-perf-triangles>
        Triangles {stats.triangles.toLocaleString()}
      </div>
      <div>
        Geo / tex {stats.geometries} / {stats.textures}
      </div>
      <div data-perf-warmup>
        Warmup {stats.warmupMs != null ? `${Math.round(stats.warmupMs)} ms` : "..."}
      </div>
      <div>Engine {stats.engineRunning ? "run" : "stop"}</div>
      <div>
        Nodes / links {stats.nodeCount} / {stats.linkCount}
      </div>
      {stats.lastEngineTickMs != null && (
        <div>Tick {stats.lastEngineTickMs.toFixed(2)} ms</div>
      )}
    </div>
  );
}