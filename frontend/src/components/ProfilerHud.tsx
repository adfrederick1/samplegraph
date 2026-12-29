import { useProfilerHud } from "../hooks/useProfilerHud";
import { togglePerfEnabled } from "../lib/perf";

export function ProfilerHud() {
  const { enabled, graph, bridge } = useProfilerHud();

  if (!enabled) {
    return (
      <button
        type="button"
        className="perf-overlay perf-overlay-collapsed"
        data-perf-overlay="false"
        title="Show profiler (Shift+P)"
        onClick={() => togglePerfEnabled()}
      >
        Profiler off (Shift+P)
      </button>
    );
  }

  return (
    <div className="perf-overlay" data-perf-overlay="true">
      <div className="perf-overlay-title">
        Profiler
        <button
          type="button"
          className="perf-overlay-hide"
          title="Hide profiler (Shift+P)"
          onClick={() => togglePerfEnabled()}
        >
          hide
        </button>
      </div>
      {graph ? (
        <>
          <div>FPS {graph.fps.toFixed(1)}</div>
          <div data-perf-draw-calls>Draw calls {graph.drawCalls}</div>
          <div data-perf-triangles>Triangles {graph.triangles.toLocaleString()}</div>
          <div>
            Geo / tex {graph.geometries} / {graph.textures}
          </div>
          <div data-perf-warmup>
            Warmup {graph.warmupMs != null ? `${Math.round(graph.warmupMs)} ms` : "..."}
          </div>
          <div>Engine {graph.engineRunning ? "run" : "stop"}</div>
          <div>
            Nodes / links {graph.nodeCount} / {graph.linkCount}
          </div>
          {graph.lastEngineTickMs != null && (
            <div>Tick {graph.lastEngineTickMs.toFixed(2)} ms</div>
          )}
        </>
      ) : (
        <div>Graph metrics (waiting for render…)</div>
      )}
      {bridge && (
        <div className="perf-bridge-section">
          <div>IPC last {bridge.lastCommand || "—"}</div>
          <div data-perf-ipc-ms>
            {bridge.lastMs > 0 ? `${bridge.lastMs.toFixed(1)} ms` : "—"}
          </div>
          {bridge.recent.length > 1 && (
            <div className="perf-ipc-recent">
              {bridge.recent.slice(1, 4).map((row, i) => (
                <div key={`${row.command}-${i}`}>
                  {row.command} {row.ms.toFixed(1)} ms
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}