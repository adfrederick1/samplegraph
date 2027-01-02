import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { ForceGraphMethods } from "react-force-graph-3d";

import { ControlPanel } from "./components/ControlPanel";
import { FilterBar, type FilterBarHandle } from "./components/FilterBar";
import { ForceGraphView } from "./components/ForceGraphView";
import { GraphErrorBoundary } from "./components/GraphErrorBoundary";
import { GraphLoadingOverlay } from "./components/GraphLoadingOverlay";
import { ImportDialog } from "./components/ImportDialog";
import { WelcomeFlow } from "./components/WelcomeFlow";
import { SampleDetailPanel } from "./components/SampleDetailPanel";
import { ProfilerHud } from "./components/ProfilerHud";
import { createCommandQueue } from "./lib/commandQueue";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { bridge } from "./lib/bridge";
import { usesHttpSidecar } from "./lib/tauri";
import { dropCandidatePaths } from "./lib/importProgress";
import { createDevApi, exportGraphPngViaBridge } from "./lib/devApi";
import {
  hasNoModifiers,
  isFocusSearchShortcut,
  isGraphShortcutTarget,
  presetIndexFromDigitKey,
  spaceToggleAction,
} from "./lib/keyboardShortcuts";
import {
  similarNeighborIdAtIndex,
  stepSimilarHighlightIndex,
  type SimilarStepDirection,
} from "./lib/similarNeighborKeyboard";
import { shouldDeselectOnGraphClick } from "./lib/sampleSelection";
import { buildClearFiltersPatch } from "./lib/graphFilters";
import { isFilterEmpty, isLibraryEmpty } from "./lib/emptyLibrary";
import { shouldShowGraphLoadingOverlay } from "./lib/graphLoadingState";
import { togglePerfEnabled } from "./lib/perf";
import type {
  ClickNodeResult,
  ColorBy,
  ColorContext,
  EdgeType,
  GraphData,
  GraphFilters,
  GraphLink,
  GraphNode,
  GraphPreset,
  GraphPresetConfig,
  GraphSnapshot,
  HierarchyNodeRecord,
  LayoutMode,
  SimilarNeighbor,
} from "./types";

function hierarchyChildrenMap(nodes: HierarchyNodeRecord[]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const n of nodes) {
    if (n.parent_id) {
      const list = map.get(n.parent_id) ?? [];
      list.push(n.id);
      map.set(n.parent_id, list);
    }
  }
  return map;
}

/**
 * Convert a snapshot node into a GraphNode for D3.
 * In force mode, strip x/y/z so D3 assigns random initial positions
 * (all-zero positions cause degenerate force simulation).
 */
function snapshotNodeForD3(n: GraphNode, forceMode: boolean): GraphNode {
  const base: GraphNode = {
    ...n,
    name: n.name || n.path.split("/").pop() || String(n.id),
    fx: n.fx ?? undefined,
    fy: n.fy ?? undefined,
    fz: n.fz ?? undefined,
  };
  if (forceMode) {
    delete base.x;
    delete base.y;
    delete base.z;
  }
  return base;
}

export default function AppTauri() {
  // --- Graph structure state (expensive, from Rust) ---
  const [snapshot, setSnapshot] = useState<GraphSnapshot | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [rebuilding, setRebuilding] = useState(false);
  const [graphReady, setGraphReady] = useState(false);
  const [introSweepSignal, setIntroSweepSignal] = useState(0);
  const graphReadyRef = useRef(false);

  // --- Selection state (cheap, local) ---
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [multiSelectedIds, setMultiSelectedIds] = useState<number[]>([]);
  const [playingId, setPlayingId] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const [playError, setPlayError] = useState<string | null>(null);
  const [hovered, setHovered] = useState<GraphNode | null>(null);
  const [presets, setPresets] = useState<GraphPreset[]>([]);
  const [navArrow, setNavArrow] = useState<{ from: GraphNode; to: GraphNode } | null>(null);
  const [waveformPeaks, setWaveformPeaks] = useState<number[]>([]);
  const [playbackProgress, setPlaybackProgress] = useState(0);
  const [panelNodeOverride, setPanelNodeOverride] = useState<GraphNode | null>(null);
  const HOVER_CACHE_MAX = 64;
  const waveformCacheRef = useRef(new Map<number, number[]>());
  const waveformInflightRef = useRef(new Set<number>());
  const similarCacheRef = useRef(new Map<number, SimilarNeighbor[]>());
  const similarInflightRef = useRef(new Set<number>());
  const [cachedSimilar, setCachedSimilar] = useState<SimilarNeighbor[] | null>(null);
  const [auditionId, setAuditionId] = useState<number | null>(null);
  const [similarHighlightIndex, setSimilarHighlightIndex] = useState<number | null>(null);
  const [ingestPaths, setIngestPaths] = useState<string[] | null>(null);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [showWelcome, setShowWelcome] = useState(false);
  const [librarySampleCount, setLibrarySampleCount] = useState(0);
  const [welcomeIngestGeneration, setWelcomeIngestGeneration] = useState(0);
  const showWelcomeRef = useRef(false);
  showWelcomeRef.current = showWelcome;

  const [redrawCounter, setRedrawCounter] = useState(0);
  const suppressClickRef = useRef(false);
  const clickSeqRef = useRef(0);
  const auditionSeqRef = useRef(0);
  const playingIdRef = useRef<number | null>(null);
  const pausedRef = useRef(false);
  const selectedIdRef = useRef<number | null>(null);
  const cachedSimilarRef = useRef<SimilarNeighbor[] | null>(null);
  const similarHighlightIndexRef = useRef<number | null>(null);
  const graphApiRef = useRef<ForceGraphMethods<GraphNode, object> | undefined>(undefined);
  const filterBarRef = useRef<FilterBarHandle>(null);
  /** Paths passed to start_file_drag; drop events echo these when released over the webview. */
  const outboundDragPathsRef = useRef<string[] | null>(null);
  const outboundDragClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  selectedIdRef.current = selectedId;
  pausedRef.current = paused;
  cachedSimilarRef.current = cachedSimilar;
  similarHighlightIndexRef.current = similarHighlightIndex;

  const clearOutboundDragSession = useCallback(() => {
    if (outboundDragClearTimerRef.current) {
      clearTimeout(outboundDragClearTimerRef.current);
      outboundDragClearTimerRef.current = null;
    }
    outboundDragPathsRef.current = null;
  }, []);

  const scheduleOutboundDragSessionClear = useCallback(() => {
    if (outboundDragClearTimerRef.current) {
      clearTimeout(outboundDragClearTimerRef.current);
    }
    outboundDragClearTimerRef.current = setTimeout(() => {
      outboundDragPathsRef.current = null;
      outboundDragClearTimerRef.current = null;
    }, 500);
  }, []);

  // Stable graph data ref: persists D3 node positions across renders.
  const stableGraphRef = useRef<{
    data: GraphData;
    generation: number;
    nodeMap: Map<number, GraphNode>;
  } | null>(null);

  const exportPng = useCallback(async () => exportGraphPngViaBridge(), []);

  useEffect(() => {
    if (!bridge.isTauri() || usesHttpSidecar()) {
      return;
    }
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void getCurrentWebview()
      .onDragDropEvent((event) => {
        const payload = event.payload;
        const outbound = outboundDragPathsRef.current;
        if (payload.type === "enter") {
          setIsDraggingOver(dropCandidatePaths(outbound, payload.paths).length > 0);
        } else if (payload.type === "over") {
          if (!outbound) {
            setIsDraggingOver(true);
          }
        } else if (payload.type === "leave") {
          setIsDraggingOver(false);
        } else if (payload.type === "drop") {
          setIsDraggingOver(false);
          const candidates = dropCandidatePaths(outbound, payload.paths);
          clearOutboundDragSession();
          if (candidates.length > 0) {
            void bridge
              .expandAudioPaths(candidates)
              .then((audio) => {
                if (audio.length > 0) {
                  setIngestPaths(audio);
                }
              })
              .catch((e) => {
                if (import.meta.env.DEV) {
                  console.error("[SG] expandAudioPaths:", e);
                }
              });
          }
        }
      })
      .then((fn) => {
        if (disposed) {
          fn();
        } else {
          unlisten = fn;
        }
      });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [clearOutboundDragSession]);

  // --- Helpers ---

  const appliedGenerationRef = useRef<number | null>(null);

  /** Replace the snapshot (structural change). Resets selection. */
  const applySnapshot = useCallback((s: GraphSnapshot) => {
    if (
      appliedGenerationRef.current !== null &&
      appliedGenerationRef.current !== s.graphGeneration
    ) {
      graphReadyRef.current = false;
      setGraphReady(false);
      // Neighbors may have changed, e.g. after an import or filter.
      similarCacheRef.current.clear();
      setCachedSimilar(null);
    }
    appliedGenerationRef.current = s.graphGeneration;
    setSnapshot(s);
    setSelectedId(s.selection.selectedId);
    setMultiSelectedIds(s.selection.selectedIds);
    setPlayingId(s.playingId);
    playingIdRef.current = s.playingId;
    if (s.playingId == null) {
      setPaused(false);
      pausedRef.current = false;
    }
    setPlayError(s.playError);
  }, []);

  /** Serialized command queue: latest-wins for structural ops. */
  const queueRef = useRef(
    createCommandQueue({
      onStart: () => setRebuilding(true),
      onResult: (s) => applySnapshot(s),
      onError: (e) => {
        if (import.meta.env.DEV) console.error("[SG] queue error:", e);
      },
      onEnd: () => setRebuilding(false),
    }),
  );

  const beginGraphReloadVisual = useCallback(() => {
    graphReadyRef.current = false;
    setGraphReady(false);
    setRebuilding(true);
  }, []);

  /** Enqueue a structural op (filter, edge, layout, preset change). */
  const enqueueOp = useCallback(
    (op: () => Promise<GraphSnapshot>) => {
      flushSync(beginGraphReloadVisual);
      queueRef.current.enqueue(op);
    },
    [beginGraphReloadVisual],
  );

  const triggerGraphRedraw = useCallback(() => {
    flushSync(() => {
      graphReadyRef.current = false;
      setGraphReady(false);
    });
    setRedrawCounter((c) => c + 1);
  }, []);

  const reloadPresets = useCallback(async () => {
    try {
      setPresets(await bridge.getPresets());
    } catch {
      setPresets([]);
    }
  }, []);

  const applyClickPlayback = useCallback((r: ClickNodeResult) => {
    setPlayingId(r.playingId);
    playingIdRef.current = r.playingId;
    const nextPaused = Boolean(r.paused) && r.playingId != null;
    setPaused(nextPaused);
    pausedRef.current = nextPaused;
    if (r.playError) setPlayError(r.playError);
  }, []);

  /** Select a sample, keep it playing if it is already loaded, otherwise start playback. */
  const selectAndPlaySample = useCallback((id: number) => {
    const stable = stableGraphRef.current;
    const node = stable?.nodeMap.get(id) ?? null;
    flushSync(() => {
      if (node) setPanelNodeOverride(node);
      setWaveformPeaks([]);
      setCachedSimilar(null);
      setPlaybackProgress(0);
      setPlayError(null);
    });
    setHovered(null);
    setAuditionId(null);
    setSimilarHighlightIndex(null);
    setSelectedId(id);
    setMultiSelectedIds([id]);
    const seq = ++clickSeqRef.current;
    bridge
      .clickNode(id)
      .then((r) => {
        if (clickSeqRef.current !== seq) return;
        setPanelNodeOverride(null);
        applyClickPlayback(r);
      })
      .catch((e) => {
        if (clickSeqRef.current !== seq) return;
        setPlayError(e instanceof Error ? e.message : "playback error");
      });
  }, [applyClickPlayback]);

  const lruInsert = useCallback(<T,>(cache: Map<number, T>, key: number, value: T) => {
    while (cache.size >= HOVER_CACHE_MAX) {
      const oldest = cache.keys().next().value;
      if (oldest != null) cache.delete(oldest);
      else break;
    }
    cache.set(key, value);
  }, [HOVER_CACHE_MAX]);

  const lruTouch = useCallback(<T,>(cache: Map<number, T>, key: number) => {
    const v = cache.get(key);
    if (v !== undefined) {
      cache.delete(key);
      cache.set(key, v);
    }
  }, []);

  const prefetchForNode = useCallback((id: number) => {
    // -- waveform --
    const wCache = waveformCacheRef.current;
    if (wCache.has(id)) {
      lruTouch(wCache, id);
    } else if (!waveformInflightRef.current.has(id)) {
      waveformInflightRef.current.add(id);
      bridge
        .getWaveform(id)
        .then((peaks) => {
          waveformInflightRef.current.delete(id);
          lruInsert(wCache, id, peaks);
        })
        .catch(() => { waveformInflightRef.current.delete(id); });
    }
    // -- similar neighbors --
    const sCache = similarCacheRef.current;
    if (sCache.has(id)) {
      lruTouch(sCache, id);
    } else if (!similarInflightRef.current.has(id)) {
      similarInflightRef.current.add(id);
      bridge
        .getSimilar(id)
        .then((neighbors) => {
          similarInflightRef.current.delete(id);
          lruInsert(sCache, id, neighbors);
        })
        .catch((e) => {
          similarInflightRef.current.delete(id);
          console.error("[SG] get_similar failed:", e);
        });
    }
  }, [lruInsert, lruTouch]);

  const waveformTargetId = auditionId ?? selectedId;

  const playAuditionById = useCallback(
    (id: number) => {
      setAuditionId(id);
      const neighbors = cachedSimilarRef.current;
      if (neighbors) {
        const idx = neighbors.findIndex((n) => n.id === id);
        if (idx >= 0) setSimilarHighlightIndex(idx);
      }
      setPlaybackProgress(0);
      setPlayError(null);
      prefetchForNode(id);
      const seq = ++auditionSeqRef.current;
      bridge
        .auditionSample(id)
        .then((r) => {
          if (auditionSeqRef.current !== seq) return;
          applyClickPlayback(r);
        })
        .catch((e) => {
          if (auditionSeqRef.current !== seq) return;
          setPlayError(e instanceof Error ? e.message : "playback error");
        });
    },
    [prefetchForNode, applyClickPlayback],
  );

  const pauseCurrentPlayback = useCallback(() => {
    bridge.pausePlayback().then((r) => {
      setPlayingId(r.playingId);
      playingIdRef.current = r.playingId;
      setPaused(r.paused);
      pausedRef.current = r.paused;
    }).catch(() => {});
  }, []);

  const resumeCurrentPlayback = useCallback(() => {
    bridge.resumePlayback().then((r) => {
      setPlayingId(r.playingId);
      playingIdRef.current = r.playingId;
      setPaused(r.paused);
      pausedRef.current = r.paused;
    }).catch(() => {});
  }, []);

  const handleTogglePlaySelected = useCallback(() => {
    const targetId = auditionId ?? selectedId;
    if (targetId == null) return;
    if (playingId === targetId && !paused) {
      pauseCurrentPlayback();
      return;
    }
    if (paused && playingId === targetId) {
      resumeCurrentPlayback();
      return;
    }
    if (auditionId != null) {
      playAuditionById(auditionId);
    } else if (selectedId != null) {
      selectAndPlaySample(selectedId);
    }
  }, [
    auditionId,
    selectedId,
    playingId,
    paused,
    selectAndPlaySample,
    playAuditionById,
    pauseCurrentPlayback,
    resumeCurrentPlayback,
  ]);

  // Waveform: poll cache until prefetch delivers data.
  // Click handler already clears waveformPeaks to [] so skeleton
  // renders on the same frame as the click.
  useEffect(() => {
    if (selectedId == null) {
      setAuditionId(null);
      setSimilarHighlightIndex(null);
    }
  }, [selectedId]);

  useEffect(() => {
    if (waveformTargetId == null) {
      setWaveformPeaks([]);
      setPlaybackProgress(0);
      return;
    }
    prefetchForNode(waveformTargetId);
    let cancelled = false;
    const iv = window.setInterval(() => {
      if (cancelled) return;
      const cached = waveformCacheRef.current.get(waveformTargetId);
      if (cached) {
        setWaveformPeaks(cached);
        window.clearInterval(iv);
      }
    }, 40);
    return () => { cancelled = true; window.clearInterval(iv); };
  }, [waveformTargetId, prefetchForNode]);

  // Similar neighbors: same poll pattern.
  useEffect(() => {
    if (selectedId == null) {
      setCachedSimilar(null);
      return;
    }
    prefetchForNode(selectedId);
    const cachedNow = similarCacheRef.current.get(selectedId);
    if (cachedNow) {
      setCachedSimilar(cachedNow);
      return;
    }
    let cancelled = false;
    const iv = window.setInterval(() => {
      if (cancelled) return;
      const cached = similarCacheRef.current.get(selectedId);
      if (cached) {
        setCachedSimilar(cached);
        window.clearInterval(iv);
      }
    }, 40);
    return () => { cancelled = true; window.clearInterval(iv); };
  }, [selectedId, prefetchForNode, snapshot?.graphGeneration]);

  useEffect(() => {
    if (playingId == null) {
      setPlaybackProgress(0);
      return;
    }
    const tick = () => {
      bridge
        .getPlaybackPos()
        .then(({ positionSecs, durationSecs }) => {
          if (durationSecs > 0) {
            setPlaybackProgress(positionSecs / durationSecs);
          } else {
            setPlaybackProgress(0);
          }
        })
        .catch(() => {});
    };
    tick();
    const id = window.setInterval(tick, 100);
    return () => window.clearInterval(id);
  }, [playingId]);

  const flyCameraToNode = useCallback((node: GraphNode) => {
    const g = graphApiRef.current;
    if (!g) return;
    const cam = g.camera();
    if (!cam) return;
    const n = node as GraphNode & { x?: number; y?: number; z?: number };
    const tx = n.x ?? 0;
    const ty = n.y ?? 0;
    const tz = n.z ?? 0;
    const camPos = cam.position;
    const ctrl = g.controls() as { target?: { x: number; y: number; z: number } } | undefined;
    const lookAt = ctrl?.target ?? { x: 0, y: 0, z: 0 };
    const dx = camPos.x - lookAt.x;
    const dy = camPos.y - lookAt.y;
    const dz = camPos.z - lookAt.z;
    g.cameraPosition(
      { x: tx + dx, y: ty + dy, z: tz + dz },
      { x: tx, y: ty, z: tz },
      2000,
    );
  }, []);

  const handleSimilarPlay = useCallback(
    (id: number) => {
      if (playingIdRef.current === id && !pausedRef.current) {
        pauseCurrentPlayback();
        return;
      }
      if (pausedRef.current && playingIdRef.current === id) {
        resumeCurrentPlayback();
        return;
      }
      playAuditionById(id);
    },
    [playAuditionById, pauseCurrentPlayback, resumeCurrentPlayback],
  );

  const handleSimilarGoTo = useCallback(
    (id: number) => {
      setAuditionId(null);
      setSimilarHighlightIndex(null);
      const stable = stableGraphRef.current;
      const node = stable?.nodeMap.get(id);
      selectAndPlaySample(id);
      if (node) flyCameraToNode(node);
    },
    [selectAndPlaySample, flyCameraToNode],
  );

  const refreshLibrarySampleCount = useCallback(async () => {
    const st = await bridge.getAppStatus();
    setLibrarySampleCount(st.sampleCount);
    return st;
  }, []);

  // --- Initial load ---
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const status = await bridge.getAppStatus();
        if (cancelled) return;
        setLibrarySampleCount(status.sampleCount);
        setShowWelcome(status.isFirstRun);
        const presetList = await bridge.getPresets();
        if (!cancelled) setPresets(presetList);
        const def = presetList.find((p) => p.is_default);
        const s = def
          ? await bridge.applyPreset(def.config)
          : await bridge.getGraphSnapshot();
        if (import.meta.env.DEV) console.log("[SG] initial snapshot:", s.nodes.length, "nodes,", s.links.length, "links, gen:", s.graphGeneration);
        if (!cancelled) applySnapshot(s);
      } catch (e) {
        if (import.meta.env.DEV) console.error("[SG] load error:", e);
        if (!cancelled) setLoadError(e instanceof Error ? e.message : "Failed to load graph");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [applySnapshot]);

  const selectRandomSample = useCallback(() => {
    const snap = snapshot;
    if (!snap || snap.nodes.length === 0) return;
    const idx = Math.floor(Math.random() * snap.nodes.length);
    const node = snap.nodes[idx]!;
    setSelectedId(node.id);
    setMultiSelectedIds([node.id]);
    setHovered(null);
    setPanelNodeOverride(null);
  }, [snapshot]);

  const handleEmptySpliceImport = useCallback(async () => {
    const info = await bridge.discoverSpliceDb();
    if (!info) return;
    const result = await bridge.importSpliceCatalog(info.path);
    applySnapshot(result.snapshot);
    await refreshLibrarySampleCount();
  }, [applySnapshot, refreshLibrarySampleCount]);

  // --- Keyboard shortcuts ---
  const clearSelection = useCallback(() => {
    ++clickSeqRef.current;
    bridge.clickBackground().catch(() => {});
    setPanelNodeOverride(null);
    setSelectedId(null);
    setMultiSelectedIds([]);
    setPlayingId(null);
    playingIdRef.current = null;
    setPaused(false);
    pausedRef.current = false;
    setPlayError(null);
    setHovered(null);
    setNavArrow(null);
    setAuditionId(null);
    setSimilarHighlightIndex(null);
    suppressClickRef.current = false;
    // Force-recover orbit controls from any stuck state
    const g = graphApiRef.current;
    if (g) {
      const controls = g.controls() as { enabled?: boolean } | undefined;
      if (controls) controls.enabled = true;
    }
  }, []);

  const handleDragToDawComplete = useCallback(() => {
    scheduleOutboundDragSessionClear();
    clearSelection();
  }, [scheduleOutboundDragSessionClear, clearSelection]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isFocusSearchShortcut(e)) {
        e.preventDefault();
        filterBarRef.current?.focusSearch();
        return;
      }
      if (e.key === "Escape") {
        clearSelection();
        return;
      }
      if (e.key.toLowerCase() === "p" && e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey) {
        togglePerfEnabled();
        return;
      }
      if (e.key.toLowerCase() === "s" && e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey) {
        void exportPng().then((path) => {
          if (import.meta.env.DEV) console.log("[SG] screenshot:", path);
        });
        return;
      }

      if (!isGraphShortcutTarget(document.activeElement)) return;
      if (!hasNoModifiers(e)) return;

      if (e.key === " ") {
        const action = spaceToggleAction(
          selectedIdRef.current,
          playingIdRef.current,
          pausedRef.current,
        );
        if (action === "none") return;
        e.preventDefault();
        if (action === "pause") {
          pauseCurrentPlayback();
        } else if (action === "resume") {
          resumeCurrentPlayback();
        } else {
          const audition = auditionId;
          if (audition != null) playAuditionById(audition);
          else {
            const id = selectedIdRef.current;
            if (id != null) selectAndPlaySample(id);
          }
        }
        return;
      }

      const presetIdx = presetIndexFromDigitKey(e.key);
      if (presetIdx != null) {
        const preset = presets[presetIdx];
        if (!preset) return;
        e.preventDefault();
        enqueueOp(() => bridge.applyPreset(preset.config));
        return;
      }

      if (e.key === "Enter") {
        const sid = selectedIdRef.current;
        if (sid == null) return;
        const neighbors = cachedSimilarRef.current;
        if (!neighbors?.length) return;
        const goId = similarNeighborIdAtIndex(neighbors, similarHighlightIndexRef.current);
        if (goId == null) return;
        e.preventDefault();
        handleSimilarGoTo(goId);
        return;
      }

      if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        const sid = selectedIdRef.current;
        if (sid == null) return;
        const neighbors = cachedSimilarRef.current;
        if (!neighbors?.length) return;
        const direction: SimilarStepDirection = e.key === "ArrowDown" ? "down" : "up";
        const nextIndex = stepSimilarHighlightIndex(
          similarHighlightIndexRef.current,
          direction,
          neighbors.length,
        );
        if (nextIndex == null) return;
        const playId = similarNeighborIdAtIndex(neighbors, nextIndex);
        if (playId == null) return;
        e.preventDefault();
        setSimilarHighlightIndex(nextIndex);
        playAuditionById(playId);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    exportPng,
    clearSelection,
    selectAndPlaySample,
    playAuditionById,
    handleSimilarGoTo,
    pauseCurrentPlayback,
    resumeCurrentPlayback,
    auditionId,
    enqueueOp,
    presets,
  ]);

  // --- Global window APIs ---
  useEffect(() => {
    window.samplegraph = {
      readAudioFile: async (filePath: string) => {
        const bytes = await bridge.readAudioFile(filePath);
        return Uint8Array.from(bytes);
      },
      startDrag: (filePaths: string[]) => {
        outboundDragPathsRef.current = [...filePaths];
        void bridge.startFileDrag(filePaths);
      },
      exportPng,
    };
    if (import.meta.env.DEV) {
      window.__SAMPLEGRAPH_DEV__ = createDevApi({
        exportPng,
        onSnapshot: applySnapshot,
      });
    }
  }, [exportPng, applySnapshot]);

  // --- Derived selection set (for highlights) ---
  const selectedIds = useMemo(() => {
    const ids = new Set(multiSelectedIds);
    if (selectedId != null) ids.add(selectedId);
    return ids;
  }, [selectedId, multiSelectedIds]);

  // --- Graph data: ONLY changes on structural rebuild (new generation) ---
  const graphData: GraphData | null = useMemo(() => {
    if (!snapshot) return null;
    const gen = snapshot.graphGeneration;
    const isForce = snapshot.layoutMode === "force";
    const stable = stableGraphRef.current;

    if (stable && stable.generation === gen) {
      // Same generation: update colors in-place, keep same reference.
      for (const sn of snapshot.nodes) {
        const existing = stable.nodeMap.get(sn.id);
        if (existing && sn.color) {
          existing.color = sn.color;
        }
      }
      return stable.data;
    }

    // New generation: create fresh node/link objects.
    const nodes = snapshot.nodes.map((n) => snapshotNodeForD3(n, isForce));
    const links: GraphLink[] = snapshot.links.map((l) => ({
      source: l.source,
      target: l.target,
      reasons: l.reasons,
      strength: l.strength,
    }));
    const nodeMap = new Map<number, GraphNode>();
    for (const node of nodes) {
      nodeMap.set(node.id, node);
    }
    const data: GraphData = { nodes, links };
    stableGraphRef.current = { data, generation: gen, nodeMap };
    return data;
  }, [snapshot]);


  const colorContext: ColorContext = useMemo(() => {
    if (!snapshot) return {};
    const genreSet = new Set(
      snapshot.hierarchyNodes.filter((n) => n.dimension === "genre").map((n) => n.id),
    );
    return {
      hierarchyNodes: snapshot.hierarchyNodes,
      selectedGenreIds: snapshot.filters.hierarchyTagIds.filter((id) => genreSet.has(id)),
    };
  }, [snapshot?.hierarchyNodes, snapshot?.filters.hierarchyTagIds]);

  const presetConfig: GraphPresetConfig | null = useMemo(() => {
    if (!snapshot) return null;
    return {
      colorBy: snapshot.colorBy,
      activeEdges: snapshot.activeEdges,
      filters: snapshot.filters,
    };
  }, [snapshot?.colorBy, snapshot?.activeEdges, snapshot?.filters]);

  // --- Hover ---
  const onHover = useCallback((node: GraphNode | null) => {
    setHovered(node);
    if (node) prefetchForNode(node.id);
  }, [prefetchForNode]);

  // --- Click handlers ---
  const handleBackgroundClick = useCallback(
    (_event: MouseEvent) => clearSelection(),
    [clearSelection],
  );

  const handleNodeClick = useCallback(
    (node: GraphNode, event: MouseEvent) => {
      if (suppressClickRef.current) {
        suppressClickRef.current = false;
        return;
      }
      if (event.shiftKey) {
        setMultiSelectedIds((prev) => {
          const idx = prev.indexOf(node.id);
          if (idx >= 0) {
            const next = [...prev];
            next.splice(idx, 1);
            return next;
          }
          return [...prev, node.id];
        });
        setSelectedId(node.id);
        bridge.shiftClickNode(node.id).catch(() => {});
        return;
      }

      if (shouldDeselectOnGraphClick(node.id, selectedIdRef.current, playingIdRef.current)) {
        setPanelNodeOverride(null);
        setSelectedId(null);
        setMultiSelectedIds([]);
        setPlayingId(null);
        playingIdRef.current = null;
        setPaused(false);
        pausedRef.current = false;
        setPlayError(null);
        setHovered(null);
        setAuditionId(null);
        setSimilarHighlightIndex(null);
        bridge.clickBackground().catch(() => {});
        return;
      }

      selectAndPlaySample(node.id);
    },
    [selectAndPlaySample],
  );

  // Track latest filters in a ref so rapid filter clicks accumulate correctly
  // even before the previous enqueueOp resolves.
  const pendingFiltersRef = useRef<GraphFilters | null>(null);
  const latestFilters = pendingFiltersRef.current ?? snapshot?.filters ?? null;

  const applyFilters = useCallback(
    (patch: Partial<GraphFilters>) => {
      const base = pendingFiltersRef.current ?? snapshot?.filters;
      if (!base) return;
      const next = { ...base, ...patch };
      pendingFiltersRef.current = next;
      enqueueOp(() =>
        bridge.setFilters(next).then((s) => {
          pendingFiltersRef.current = null;
          return s;
        }),
      );
    },
    [snapshot, enqueueOp],
  );

  const bumpGraph = useCallback(() => {
    enqueueOp(() => bridge.getGraphSnapshot());
  }, [enqueueOp]);

  const handleGraphError = useCallback(() => {
    graphReadyRef.current = true;
    setGraphReady(true);
  }, []);

  const markGraphCanvasReady = useCallback(
    (api?: ForceGraphMethods<GraphNode, object> | undefined) => {
      if (api) graphApiRef.current = api;
      if (!graphReadyRef.current) {
        graphReadyRef.current = true;
        setIntroSweepSignal((n) => n + 1);
      }
      setGraphReady(true);
    },
    [],
  );

  useEffect(() => {
    const nodeCount = snapshot?.nodes.length ?? 0;
    if (loading || rebuilding || nodeCount === 0 || graphReady) return;
    const timer = window.setTimeout(() => markGraphCanvasReady(), 8000);
    return () => window.clearTimeout(timer);
  }, [
    loading,
    rebuilding,
    graphReady,
    snapshot?.nodes.length,
    snapshot?.graphGeneration,
    markGraphCanvasReady,
  ]);

  // --- Render ---
  const dataReady = !loading && !loadError && snapshot && graphData && presetConfig;

  const selectedNode = dataReady && selectedId != null
    ? snapshot.nodes.find((n) => n.id === selectedId) ?? null
    : null;
  const infoNode = dataReady
    ? panelNodeOverride ?? hovered ?? selectedNode
    : null;

  const visibleNodeCount = snapshot ? snapshot.nodes.length : 0;
  const hasVisibleNodes = visibleNodeCount > 0;
  const libraryEmpty = isLibraryEmpty(librarySampleCount);
  const filterEmpty = snapshot ? isFilterEmpty(visibleNodeCount, librarySampleCount) : false;

  const graphLoadingOverlayActive =
    loading || shouldShowGraphLoadingOverlay(rebuilding, hasVisibleNodes, graphReady);

  const similarHighlightId = similarNeighborIdAtIndex(cachedSimilar ?? [], similarHighlightIndex);
  const auditionNeighbor =
    auditionId != null ? cachedSimilar?.find((n) => n.id === auditionId) : undefined;
  const waveformCaption =
    auditionId != null &&
    selectedId != null &&
    auditionId !== selectedId &&
    auditionNeighbor
      ? `Preview: ${auditionNeighbor.name}`
      : null;

  return (
    <>
      {loadError ? (
        <div className="graph-status error">{loadError}</div>
      ) : null}
      {dataReady ? (
        <>
          <div className={`graph-shell${isDraggingOver ? " graph-shell-dragover" : ""}`}>
            {libraryEmpty ? (
              <div className="graph-empty-library">
                <p>Your library is empty. Drag audio files or folders here to get started.</p>
                <button type="button" onClick={() => void handleEmptySpliceImport()}>
                  Import Splice library
                </button>
              </div>
            ) : hasVisibleNodes ? (
              <GraphErrorBoundary onError={handleGraphError}>
                <ForceGraphView
                  key={`${snapshot.layoutMode}-${snapshot.graphGeneration}-${redrawCounter}`}
                  graphGeneration={snapshot.graphGeneration}
                  graphData={graphData}
                  colorBy={snapshot.colorBy}
                  onHover={onHover}
                  onNodeClick={handleNodeClick}
                  onBackgroundClick={handleBackgroundClick}
                  onContextMenu={clearSelection}
                  playingId={paused ? null : playingId}
                  clusterLabels={snapshot.clusterLabels}
                  selectedIds={selectedIds}
                  suppressClickRef={suppressClickRef}
                  onSamplesDragged={(ids) => void bridge.recordDragToSession(ids)}
                  onDragComplete={handleDragToDawComplete}
                  colorContext={colorContext}
                  layoutMode={snapshot.layoutMode as LayoutMode}
                  precomputedLayout={snapshot.layoutMode === "projection"}
                  onGraphReady={markGraphCanvasReady}
                  onLayoutSettled={() => markGraphCanvasReady()}
                  introSweepSignal={introSweepSignal}
                  navArrow={navArrow}
                />
              </GraphErrorBoundary>
            ) : filterEmpty ? (
              <div className="graph-empty-filters">
                <p>No samples match current filters</p>
                <button
                  type="button"
                  onClick={() => applyFilters(buildClearFiltersPatch())}
                >
                  Clear filters
                </button>
              </div>
            ) : null}
          </div>
          <ControlPanel
            colorBy={snapshot.colorBy}
            onColorBy={(c: ColorBy) => {
              enqueueOp(() => bridge.setColorBy(c));
            }}
            activeEdges={snapshot.activeEdges}
            onToggleEdge={(t: EdgeType) => {
              const next = { ...snapshot.activeEdges, [t]: !snapshot.activeEdges[t] };
              enqueueOp(() => bridge.setActiveEdges(next));
            }}
            legend={snapshot.legend}
            presets={presets}
            onPresetsReload={reloadPresets}
            presetConfig={presetConfig}
            onApplyPreset={(cfg) => {
              enqueueOp(() => bridge.applyPreset(cfg));
            }}
            layoutMode={snapshot.layoutMode as LayoutMode}
            onLayoutMode={(mode) => {
              enqueueOp(() => bridge.setLayoutMode(mode));
            }}
            nodeCount={snapshot.nodes.length}
            linkCount={snapshot.links.length}
            onRedraw={triggerGraphRedraw}
          />
          <FilterBar
            ref={filterBarRef}
            data={graphData}
            filters={latestFilters ?? snapshot.filters}
            onChange={applyFilters}
            hierarchyNodes={snapshot.hierarchyNodes}
            hierarchyChildrenMap={hierarchyChildrenMap(snapshot.hierarchyNodes)}
            hierarchyError={null}
            availableKeys={snapshot.availableKeys}
            availableTypes={snapshot.availableTypes}
          />
          {hasVisibleNodes ? (
            <SampleDetailPanel
              infoNode={infoNode}
              selectedNode={selectedNode}
              selectedId={selectedId}
              isLoading={panelNodeOverride != null}
              playingId={playingId}
              paused={paused}
              playError={playError}
              similarNeighbors={cachedSimilar}
              waveformPeaks={waveformPeaks}
              playbackProgress={playbackProgress}
              waveformTargetId={waveformTargetId}
              waveformCaption={waveformCaption}
              similarHighlightId={similarHighlightId}
              hierarchyNodes={snapshot.hierarchyNodes}
              onTagsSaved={bumpGraph}
              onTogglePlay={handleTogglePlaySelected}
              onSimilarPlay={handleSimilarPlay}
              onSimilarGoTo={handleSimilarGoTo}
            />
          ) : null}
          {ingestPaths ? (
            <ImportDialog
              paths={ingestPaths}
              onClose={(snap) => {
                setIngestPaths(null);
                if (snap) {
                  applySnapshot(snap);
                  void refreshLibrarySampleCount();
                  if (showWelcomeRef.current) {
                    setWelcomeIngestGeneration((g) => g + 1);
                  }
                }
              }}
            />
          ) : null}
          {showWelcome ? (
            <WelcomeFlow
              librarySampleCount={librarySampleCount}
              ingestGeneration={welcomeIngestGeneration}
              onLibrarySampleCount={setLibrarySampleCount}
              onSnapshot={applySnapshot}
              onComplete={() => {
                setShowWelcome(false);
                void refreshLibrarySampleCount();
              }}
              onSelectRandomSample={selectRandomSample}
            />
          ) : null}
        </>
      ) : null}
      <GraphLoadingOverlay active={graphLoadingOverlayActive} />
      {import.meta.env.DEV ? <ProfilerHud /> : null}
    </>
  );
}
