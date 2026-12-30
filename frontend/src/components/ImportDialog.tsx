import { useEffect, useRef, useState } from "react";

import { bridge } from "../lib/bridge";
import { stageLabel, targetProgressPercent } from "../lib/importProgress";
import type { GraphSnapshot } from "../types";

interface Props {
  paths: string[];
  onClose: (snapshot?: GraphSnapshot) => void;
}

export function ImportDialog({ paths, onClose }: Props) {
  const [percent, setPercent] = useState(0);
  const [label, setLabel] = useState("Reading audio files...");
  const [done, setDone] = useState(false);
  const [added, setAdded] = useState(0);
  const [errors, setErrors] = useState<string[]>([]);
  const targetRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    let pollTimer: number | undefined;

    const run = async () => {
      const ingestPromise = bridge.ingestSamples(paths);
      pollTimer = window.setInterval(async () => {
        try {
          const p = await bridge.ingestProgress();
          const stage = p.stage.toLowerCase();
          const next = targetProgressPercent(
            stage,
            p.filesDone,
            p.filesTotal,
            targetRef.current,
          );
          targetRef.current = next;
          if (mountedRef.current) {
            setPercent(next);
            setLabel(p.stageDetail || stageLabel(stage));
          }
        } catch {
          // ignore poll errors while ingest runs
        }
      }, 200);

      try {
        const result = await ingestPromise;
        if (!mountedRef.current) {
          return;
        }
        targetRef.current = 100;
        setPercent(100);
        setAdded(result.addedCount);
        setErrors(result.errors);
        setLabel(`Added ${result.addedCount} samples to your graph`);
        setDone(true);
        (window as Window & { __lastIngestSnapshot?: GraphSnapshot }).__lastIngestSnapshot =
          result.snapshot;
      } catch (e) {
        if (mountedRef.current) {
          setErrors([e instanceof Error ? e.message : String(e)]);
          setLabel("Import failed");
          setDone(true);
        }
      } finally {
        if (pollTimer !== undefined) {
          window.clearInterval(pollTimer);
        }
      }
    };

    void run();
    return () => {
      mountedRef.current = false;
      if (pollTimer !== undefined) {
        window.clearInterval(pollTimer);
      }
    };
  }, [paths]);

  const handleClose = () => {
    const snap = (window as Window & { __lastIngestSnapshot?: GraphSnapshot })
      .__lastIngestSnapshot;
    onClose(snap);
  };

  return (
    <div className="import-dialog-scrim">
      <div className="import-dialog panel">
        <h2 className="import-dialog-title">Adding {paths.length} samples</h2>
        <div className="import-progress-track">
          <div className="import-progress-bar" style={{ width: `${percent}%` }} />
        </div>
        <div className="import-progress-meta">
          <span className="import-stage-label">{label}</span>
          <span>{Math.round(percent)}%</span>
        </div>
        {errors.length > 0 ? (
          <div className="import-errors">{errors.length} file(s) had errors</div>
        ) : null}
        {done ? (
          <button type="button" className="import-close-btn" onClick={handleClose}>
            Close
          </button>
        ) : null}
      </div>
    </div>
  );
}