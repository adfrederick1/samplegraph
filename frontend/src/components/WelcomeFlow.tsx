import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import logoSrc from "../assets/logo-transparent.png";
import { bridge } from "../lib/bridge";
import { stageLabel, targetProgressPercent } from "../lib/importProgress";
import type { GraphSnapshot, SpliceDbInfo } from "../types";

const TOUR_TIPS = [
  {
    id: "control",
    highlightClass: "welcome-tour-highlight-left",
    title: "Control panel",
    body: "Switch between Tag Connections and Sonic Similarity layouts, change color grouping, and save or load presets.",
  },
] as const;

export type WelcomeStepId = "splice" | "drag" | "tags" | "tour";

export function welcomeStepsForSampleCount(count: number): WelcomeStepId[] {
  const list: WelcomeStepId[] = ["splice", "drag"];
  if (count > 0) {
    list.push("tags");
  }
  list.push("tour");
  return list;
}

interface Props {
  librarySampleCount: number;
  ingestGeneration: number;
  onLibrarySampleCount: (count: number) => void;
  onSnapshot: (snapshot: GraphSnapshot) => void;
  onComplete: () => void;
  onSelectRandomSample: () => void;
}

export function WelcomeFlow({
  librarySampleCount,
  ingestGeneration,
  onLibrarySampleCount,
  onSnapshot,
  onComplete,
  onSelectRandomSample,
}: Props) {
  const [step, setStep] = useState<WelcomeStepId>("splice");
  const [spliceInfo, setSpliceInfo] = useState<SpliceDbInfo | null>(null);
  const [spliceSearching, setSpliceSearching] = useState(false);
  const [spliceImporting, setSpliceImporting] = useState(false);
  const [spliceMessage, setSpliceMessage] = useState<string | null>(null);
  const [localCount, setLocalCount] = useState(librarySampleCount);

  // Progress bar state for Splice import
  const [spliceTarget, setSpliceTarget] = useState(0);
  const [spliceDisplay, setSpliceDisplay] = useState(0);
  const [spliceStageLabel, setSpliceStageLabel] = useState("");
  const spliceTargetRef = useRef(0);
  const spliceAnimRef = useRef(0);

  // Smooth progress bar animation: ease display toward target
  useEffect(() => {
    if (!spliceImporting && spliceTarget === 0) return;
    let running = true;
    const tick = () => {
      if (!running) return;
      setSpliceDisplay((prev) => {
        const gap = spliceTarget - prev;
        if (Math.abs(gap) < 0.3) return spliceTarget;
        return prev + gap * 0.12;
      });
      spliceAnimRef.current = requestAnimationFrame(tick);
    };
    spliceAnimRef.current = requestAnimationFrame(tick);
    return () => {
      running = false;
      cancelAnimationFrame(spliceAnimRef.current);
    };
  }, [spliceImporting, spliceTarget]);

  useEffect(() => {
    setLocalCount(librarySampleCount);
  }, [librarySampleCount]);

  useEffect(() => {
    if (ingestGeneration > 0 && step === "drag") {
      void bridge.getAppStatus().then((st) => {
        setLocalCount(st.sampleCount);
        onLibrarySampleCount(st.sampleCount);
        setStep(st.sampleCount > 0 ? "tags" : "tour");
      });
    }
  }, [ingestGeneration, onLibrarySampleCount, step]);

  const steps = useMemo(() => welcomeStepsForSampleCount(localCount), [localCount]);
  const stepIndex = steps.indexOf(step);

  const goNext = useCallback(() => {
    const idx = steps.indexOf(step);
    if (idx < 0 || idx >= steps.length - 1) {
      return;
    }
    setStep(steps[idx + 1]!);
  }, [step, steps]);

  useEffect(() => {
    if (step === "tags") {
      onSelectRandomSample();
    }
  }, [step, onSelectRandomSample]);

  useEffect(() => {
    const body = document.body;
    const allClasses = [
      "welcome-tour-highlight-left",
      "welcome-tour-highlight-filter",
      "welcome-tour-highlight-graph",
      "welcome-tour-highlight-detail",
    ];
    body.classList.remove(...allClasses);
    if (step === "tags") {
      body.classList.add("welcome-tour-highlight-detail");
    } else if (step === "tour") {
      const tip = TOUR_TIPS[0];
      if (tip) body.classList.add(tip.highlightClass);
    }
    return () => {
      body.classList.remove(...allClasses);
    };
  }, [step]);

  const searchSplice = async () => {
    setSpliceSearching(true);
    setSpliceMessage(null);
    try {
      const found = await bridge.discoverSpliceDb();
      setSpliceInfo(found);
      if (!found) {
        setSpliceMessage("No Splice library found on this machine.");
      }
    } catch (e) {
      setSpliceMessage(e instanceof Error ? e.message : "Search failed");
    } finally {
      setSpliceSearching(false);
    }
  };

  const importSplice = async () => {
    if (!spliceInfo) return;
    setSpliceImporting(true);
    setSpliceMessage(null);
    setSpliceTarget(0);
    setSpliceDisplay(0);
    spliceTargetRef.current = 0;

    const importPromise = bridge.importSpliceCatalog(spliceInfo.path);

    // Poll backend progress at 200ms intervals
    const pollTimer = window.setInterval(async () => {
      try {
        const p = await bridge.ingestProgress();
        const stage = p.stage.toLowerCase();
        const next = targetProgressPercent(
          stage,
          p.filesDone,
          p.filesTotal,
          spliceTargetRef.current,
        );
        spliceTargetRef.current = next;
        setSpliceTarget(next);
        setSpliceStageLabel(p.stageDetail || stageLabel(stage));
      } catch {
        // ignore poll errors
      }
    }, 200);

    try {
      const result = await importPromise;
      window.clearInterval(pollTimer);
      spliceTargetRef.current = 100;
      setSpliceTarget(100);
      setSpliceStageLabel("");
      onSnapshot(result.snapshot);
      const st = await bridge.getAppStatus();
      setLocalCount(st.sampleCount);
      onLibrarySampleCount(st.sampleCount);
      setSpliceMessage(`Imported ${result.addedCount} samples from Splice.`);
      if (st.sampleCount > 0) {
        setStep("drag");
      }
    } catch (e) {
      window.clearInterval(pollTimer);
      setSpliceMessage(`Splice import failed: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setSpliceImporting(false);
    }
  };

  const finishTour = async () => {
    await bridge.markOnboardingComplete();
    onComplete();
  };

  const useSpotlight = step === "tour" || step === "tags";
  const scrimClass = useSpotlight
    ? "welcome-scrim welcome-scrim--tour"
    : "welcome-scrim";

  return (
    <div className={scrimClass} role="dialog" aria-modal="true" aria-labelledby="welcome-title">
      <div className="welcome-panel panel import-dialog">
        <div className="welcome-step-dots" aria-hidden>
          {steps.map((s, i) => (
            <span key={s} className={`welcome-step-dot${i === stepIndex ? " active" : ""}`} />
          ))}
        </div>

        {step === "splice" && (
          <>
            {!spliceInfo ? (
              <>
                <h2 id="welcome-title" className="welcome-title">
                  Welcome to SampleGraph
                </h2>
                <p className="welcome-subtitle">
                  Import your Splice library automatically. We search for Splice&apos;s local
                  database (read-only; your data is never modified).
                </p>
                {spliceMessage ? (
                  <p className={`hint${spliceMessage.toLowerCase().includes("fail") ? " error-hint" : ""}`}>
                    {spliceMessage}
                  </p>
                ) : null}
                <div className="welcome-cta-row">
                  <button
                    type="button"
                    className="welcome-cta"
                    disabled={spliceSearching}
                    onClick={() => void searchSplice()}
                  >
                    {spliceSearching ? "Searching..." : "Search for Splice library"}
                  </button>
                  <button type="button" className="welcome-skip" onClick={goNext}>
                    Skip
                  </button>
                </div>
              </>
            ) : (
              <>
                <h2 id="welcome-title" className="welcome-title">
                  Splice library found
                </h2>
                <p className="welcome-subtitle">
                  Your Splice database is read-only and never modified.
                </p>
                <p className="welcome-splice-path">{spliceInfo.path}</p>
                <p className="welcome-splice-count">
                  {spliceInfo.sampleCount.toLocaleString()} samples in catalog
                </p>
                {spliceImporting ? (
                  <div className="welcome-progress-section">
                    <div className="welcome-importing">
                      <img src={logoSrc} alt="" className="welcome-spinner" draggable={false} />
                      <span>Importing...</span>
                    </div>
                    <div className="welcome-progress-track">
                      <div
                        className="welcome-progress-bar"
                        style={{ width: `${spliceDisplay}%` }}
                      />
                    </div>
                    <div className="welcome-progress-meta">
                      <span className="welcome-progress-label">{spliceStageLabel}</span>
                      <span>{Math.round(spliceDisplay)}%</span>
                    </div>
                  </div>
                ) : spliceMessage ? (
                  <p className={`hint${spliceMessage.toLowerCase().includes("fail") ? " error-hint" : ""}`}>
                    {spliceMessage}
                  </p>
                ) : null}
                {!spliceImporting ? (
                  <div className="welcome-cta-row">
                    <button
                      type="button"
                      className="welcome-cta"
                      onClick={() => void importSplice()}
                    >
                      Import {spliceInfo.sampleCount.toLocaleString()} samples
                    </button>
                    <button type="button" className="welcome-skip" onClick={goNext}>
                      Skip
                    </button>
                  </div>
                ) : null}
              </>
            )}
          </>
        )}

        {step === "drag" && (
          <>
            <h2 id="welcome-title" className="welcome-title">
              Add your own samples
            </h2>
            <p className="welcome-subtitle">
              Drag audio files or folders from your file browser into SampleGraph.
              <br />
              Supported: WAV, AIFF, MP3, FLAC, OGG.
            </p>
            <div className="welcome-drop-zone">
              Drop files anywhere on the app window
            </div>
            <div className="welcome-cta-row">
              <span />
              <button
                type="button"
                className="welcome-skip"
                onClick={() => setStep(localCount > 0 ? "tags" : "tour")}
              >
                Skip
              </button>
            </div>
          </>
        )}

        {step === "tags" && (
          <>
            <h2 id="welcome-title" className="welcome-title">
              Editing tags
            </h2>
            <p className="welcome-subtitle">
              We selected a sample for you in the detail panel on the right. Press
              Edit to change tags, key, and BPM. When you drag in audio, SampleGraph
              auto-tags with our best guess, but you can always override.
            </p>
            <div className="welcome-cta-row">
              <button type="button" className="welcome-cta" onClick={goNext}>
                Got it
              </button>
              <span />
            </div>
          </>
        )}

        {step === "tour" && (
          <>
            <h2 id="welcome-title" className="welcome-title">
              Explore your library
            </h2>
            <p className="welcome-subtitle">
              {TOUR_TIPS[0]?.body}
            </p>
            <div className="welcome-cta-row">
              <button
                type="button"
                className="welcome-cta"
                onClick={() => void finishTour()}
              >
                Start exploring
              </button>
              <span />
            </div>
          </>
        )}
      </div>
    </div>
  );
}