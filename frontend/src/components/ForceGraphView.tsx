import { memo, useCallback, useEffect, useMemo, useRef, type RefObject } from "react";
import ForceGraph3D, { type ForceGraphMethods } from "react-force-graph-3d";
import * as THREE from "three";

import { useDragToDAW } from "../hooks/useDragToDAW";
import { usePerfStats } from "../hooks/usePerfStats";
import {
  shouldReenableOrbitControls,
  SUPPRESS_CLICK_CLEAR_MS,
} from "../lib/orbitControlsGuard";
import { INTRO_CAMERA_SWEEP_MS } from "../lib/introCamera";
import { selectionPulseEmissive, selectionPulseScale } from "../lib/nodeSelectionPulse";
import { computeEdgeRadius, nodeColor } from "../lib/palette";

/** Adaptive orbit speed: mice produce small movementX/Y deltas while trackpads
 *  produce large ones due to macOS acceleration.  We detect which device is
 *  driving rotation from early drag events and pick the matching speed. */
const ORBIT_SPEED_MOUSE = 8.0;
const ORBIT_SPEED_TRACKPAD = 1.35;
const DELTA_THRESHOLD = 10;
import type {
  ClusterLabel,
  ColorBy,
  ColorContext,
  GraphData,
  GraphNode,
  LayoutMode,
} from "../types";

const sphereGeoSmall = new THREE.SphereGeometry(2, 16, 12);
const sphereGeoBig = new THREE.SphereGeometry(3.5, 16, 12);

const materialCache = new Map<string, THREE.MeshStandardMaterial>();

function getSharedMaterial(hex: string): THREE.MeshStandardMaterial {
  let mat = materialCache.get(hex);
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({
      color: hex,
      emissive: hex,
      emissiveIntensity: 0.35,
      roughness: 0.4,
      metalness: 0.05,
      transparent: true,
      opacity: 0.92,
    });
    materialCache.set(hex, mat);
  }
  return mat;
}

function ensureHighlightMaterial(mesh: THREE.Mesh, baseHex: string): THREE.MeshStandardMaterial {
  if (materialCache.get(baseHex) === mesh.material) {
    mesh.material = (mesh.material as THREE.MeshStandardMaterial).clone();
  }
  return mesh.material as THREE.MeshStandardMaterial;
}

function applyNodeHighlight(
  mesh: THREE.Mesh,
  playing: boolean,
  selected: boolean,
  baseHex: string,
): void {
  if (playing) {
    const mat = ensureHighlightMaterial(mesh, baseHex);
    mesh.scale.setScalar(1.4);
    mat.emissiveIntensity = 0.7;
  } else if (selected) {
    ensureHighlightMaterial(mesh, baseHex);
  } else {
    mesh.scale.setScalar(1);
    mesh.material = getSharedMaterial(baseHex);
  }
}

interface Props {
  graphData: GraphData;
  colorBy: ColorBy;
  onHover: (node: GraphNode | null) => void;
  onNodeClick: (node: GraphNode, event: MouseEvent) => void;
  onBackgroundClick?: (event: MouseEvent) => void;
  onContextMenu?: () => void;
  playingId: number | null;
  clusterLabels: ClusterLabel[];
  selectedIds: Set<number>;
  suppressClickRef: RefObject<boolean>;
  onSamplesDragged?: (sampleIds: number[]) => void;
  onDragComplete?: () => void;
  colorContext?: ColorContext;
  layoutMode?: LayoutMode;
  /** Positions and colors come from the Rust graph snapshot; skip D3 warmup. */
  precomputedLayout?: boolean;
  /** Bumps when Rust rebuilds graph structure (edges, filters, layout). */
  graphGeneration?: number;
  onGraphReady?: (api: ForceGraphMethods<GraphNode, object> | undefined) => void;
  /** Fires once when the force layout engine stops (fallback if graph mount is slow). */
  onLayoutSettled?: () => void;
  /** Increment after the loading overlay finishes its exit transition to run the intro camera sweep. */
  introSweepSignal?: number;
  /** Arrow navigation indicator: animated arrow from one node to another. */
  navArrow?: { from: GraphNode; to: GraphNode } | null;
}

export const ForceGraphView = memo(function ForceGraphView({
  graphData,
  colorBy,
  onHover,
  onNodeClick,
  onBackgroundClick,
  onContextMenu,
  playingId,
  clusterLabels,
  selectedIds,
  suppressClickRef,
  onSamplesDragged,
  onDragComplete,
  colorContext,
  layoutMode = "force",
  precomputedLayout = false,
  graphGeneration: _graphGeneration = 0,
  onGraphReady,
  onLayoutSettled,
  introSweepSignal = 0,
  navArrow,
}: Props) {
  const ref = useRef<ForceGraphMethods<GraphNode, object> | undefined>(undefined);
  const labelsRef = useRef<THREE.Group | null>(null);
  const meshMap = useRef<Map<number, { mesh: THREE.Mesh; hex: string }>>(new Map());
  const selectionPulseRafRef = useRef<number | null>(null);
  const didInitialWarmup = useRef(false);

  // Keep refs in sync for imperative effects so memo can skip re-renders
  // when only playingId/selectedIds change.
  const playingIdRef = useRef(playingId);
  playingIdRef.current = playingId;
  const selectedIdsRef = useRef(selectedIds);
  selectedIdsRef.current = selectedIds;

  const selectedKey = useMemo(
    () => [...selectedIds].sort((a, b) => a - b).join(","),
    [selectedIds],
  );

  const { onEngineTick, onEngineStop: onEngineStopPerf } = usePerfStats(
    ref,
    graphData.nodes.length,
    graphData.links.length,
  );
  const layoutSettledRef = useRef(false);
  useEffect(() => {
    layoutSettledRef.current = false;
  }, [_graphGeneration, graphData.nodes.length]);

  const onEngineStop = useCallback(() => {
    onEngineStopPerf();
    if (!layoutSettledRef.current && onLayoutSettled) {
      layoutSettledRef.current = true;
      onLayoutSettled();
    }
  }, [onEngineStopPerf, onLayoutSettled]);

  const { onNodeDrag, onNodeDragEnd } = useDragToDAW({
    selectedIds,
    nodes: graphData.nodes,
    suppressClickRef,
    onSamplesDragged,
    onDragComplete,
  });

  const edgeRadius = useMemo(
    () => computeEdgeRadius(graphData.links.length, graphData.nodes.length),
    [graphData],
  );

  const linkColorFn = useCallback(
    () => "rgba(255,255,255,0.12)",
    [],
  );

  const linkWidthFn = useCallback(
    () => edgeRadius,
    [edgeRadius],
  );

  const onNodeHoverFn = useCallback(
    (node: object | null) => onHover((node as GraphNode | null) ?? null),
    [onHover],
  );

  const onNodeClickFn = useCallback(
    (node: object, event: MouseEvent) => {
      onNodeClick(node as GraphNode, event);
      // Force-recover orbit controls after click -- the library sometimes
      // leaves DragControls in a bad state after a click-without-drag.
      requestAnimationFrame(() => {
        const g = ref.current;
        if (!g) return;
        const controls = g.controls() as { enabled?: boolean } | undefined;
        if (controls && controls.enabled === false) {
          controls.enabled = true;
        }
      });
    },
    [onNodeClick],
  );

  const onBackgroundClickFn = useCallback(
    (event: MouseEvent) => {
      suppressClickRef.current = false;
      const g = ref.current;
      if (g) {
        const controls = g.controls() as { enabled?: boolean } | undefined;
        if (controls) controls.enabled = true;
      }
      onHover(null);
      onBackgroundClick?.(event);
    },
    [onHover, onBackgroundClick, suppressClickRef],
  );

  const onNodeDragFn = useCallback(
    (node: object) => onNodeDrag(node),
    [onNodeDrag],
  );

  const onNodeDragEndFn = useCallback(
    (node: object) => {
      onNodeDragEnd(node);
      // Recover orbit controls after library drag-end
      requestAnimationFrame(() => {
        const g = ref.current;
        if (!g) return;
        const controls = g.controls() as { enabled?: boolean } | undefined;
        if (controls && controls.enabled === false) {
          controls.enabled = true;
        }
      });
    },
    [onNodeDragEnd],
  );

  // Keep refs so makeNode callback identity is stable across renders.
  const colorByRef = useRef(colorBy);
  colorByRef.current = colorBy;
  const colorContextRef = useRef(colorContext);
  colorContextRef.current = colorContext;

  const makeNode = useCallback(
    (node: object) => {
      const n = node as GraphNode;
      const color = n.color ?? nodeColor(n, colorByRef.current, colorContextRef.current);
      const geo = n.type === "loop" ? sphereGeoBig : sphereGeoSmall;
      const mat = getSharedMaterial(color);
      const mesh = new THREE.Mesh(geo, mat);
      meshMap.current.set(n.id, { mesh, hex: color });
      return mesh;
    },
    [], // stable -- reads latest values from refs
  );

  // Sync mesh materials when colors change (same generation, in-place update).
  useEffect(() => {
    for (const nd of graphData.nodes) {
      const n = nd as GraphNode;
      const entry = meshMap.current.get(n.id);
      if (!entry) continue;
      const want = n.color ?? nodeColor(n, colorByRef.current, colorContextRef.current);
      if (entry.hex !== want) {
        entry.mesh.material = getSharedMaterial(want);
        entry.hex = want;
      }
    }
  }, [graphData, colorBy]);

  // Apply highlight effects (selection/playback glow).
  useEffect(() => {
    if (selectionPulseRafRef.current != null) {
      cancelAnimationFrame(selectionPulseRafRef.current);
      selectionPulseRafRef.current = null;
    }

    const pulsingIds = new Set<number>();
    for (const [id, entry] of meshMap.current) {
      const playing = id === playingId;
      const selected = selectedIds.has(id);
      applyNodeHighlight(entry.mesh, playing, selected, entry.hex);
      if (selected && !playing) {
        pulsingIds.add(id);
      }
    }

    if (pulsingIds.size === 0) {
      return;
    }

    const tick = () => {
      const now = Date.now();
      const emissive = selectionPulseEmissive(now);
      const scale = selectionPulseScale(now);
      for (const id of pulsingIds) {
        const entry = meshMap.current.get(id);
        if (!entry || id === playingIdRef.current || !selectedIdsRef.current.has(id)) {
          continue;
        }
        const mat = entry.mesh.material as THREE.MeshStandardMaterial;
        mat.emissiveIntensity = emissive;
        entry.mesh.scale.setScalar(scale);
      }
      selectionPulseRafRef.current = requestAnimationFrame(tick);
    };
    selectionPulseRafRef.current = requestAnimationFrame(tick);

    return () => {
      if (selectionPulseRafRef.current != null) {
        cancelAnimationFrame(selectionPulseRafRef.current);
        selectionPulseRafRef.current = null;
      }
    };
  }, [playingId, selectedKey, selectedIds]);

  // After the first render's warmup, disable warmup for subsequent data changes.
  useEffect(() => {
    if (!didInitialWarmup.current && graphData.nodes.length > 0) {
      const timer = setTimeout(() => {
        didInitialWarmup.current = true;
      }, 500);
      return () => clearTimeout(timer);
    }
  }, [graphData]);

  // Keep TrackballControls screen dimensions in sync with actual canvas size.
  useEffect(() => {
    const g = ref.current;
    if (!g) return;
    const controls = g.controls() as { handleResize?: () => void; rotateSpeed?: number } | undefined;
    if (!controls?.handleResize) return;

    const onResize = () => controls.handleResize!();
    window.addEventListener("resize", onResize);
    // Also call it now in case graphData change re-created the controls
    controls.handleResize();
    if (typeof controls.rotateSpeed === "number") {
      controls.rotateSpeed = ORBIT_SPEED_TRACKPAD;
    }
    return () => window.removeEventListener("resize", onResize);
  }, [graphData]);

  // Guard: re-enable orbit controls whenever they get stuck disabled.
  // The library sets controls.enabled = false during a node drag and
  // re-enables on dragend. If the cleanup doesn't fire, orbit gets stuck.
  useEffect(() => {
    const g = ref.current;
    if (!g) return;
    const controls = g.controls() as { enabled?: boolean } | undefined;
    if (!controls) return;

    const canvas = g.renderer().domElement;
    let pointersDown = 0;

    const onPointerDown = () => { pointersDown++; };
    const onPointerUp = () => {
      pointersDown = Math.max(0, pointersDown - 1);
      if (shouldReenableOrbitControls(pointersDown, controls.enabled === false)) {
        controls.enabled = true;
      }
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, SUPPRESS_CLICK_CLEAR_MS);
    };

    // If the pointer moves and no buttons are held, force controls enabled.
    // This catches edge cases where DragControls reconstruction leaves orbit
    // disabled even though the user has released all pointers.
    const onPointerMove = (e: PointerEvent) => {
      if (e.buttons === 0 && pointersDown === 0 && controls.enabled === false) {
        controls.enabled = true;
      }
    };

    canvas.addEventListener("pointerdown", onPointerDown, true);
    canvas.addEventListener("pointerup", onPointerUp, true);
    canvas.addEventListener("pointercancel", onPointerUp, true);
    canvas.addEventListener("pointerleave", onPointerUp, true);
    canvas.addEventListener("pointermove", onPointerMove, true);

    // Also force-enable on graphData change (this effect re-runs).
    if (controls.enabled === false) {
      controls.enabled = true;
    }

    return () => {
      canvas.removeEventListener("pointerdown", onPointerDown, true);
      canvas.removeEventListener("pointerup", onPointerUp, true);
      canvas.removeEventListener("pointercancel", onPointerUp, true);
      canvas.removeEventListener("pointerleave", onPointerUp, true);
      canvas.removeEventListener("pointermove", onPointerMove, true);
    };
  }, [graphData, suppressClickRef]);

  // RAF watchdog: recover if controls stay disabled without an active pointer.
  // Also adaptively sets rotateSpeed based on input device (mouse vs trackpad).
  useEffect(() => {
    const g = ref.current;
    if (!g) return;
    let raf = 0;
    let pointersDown = 0;
    let targetSpeed = ORBIT_SPEED_TRACKPAD;
    let dragMoveCount = 0;
    const canvas = g.renderer().domElement;
    const onDown = () => {
      pointersDown++;
      dragMoveCount = 0;
    };
    const onUp = () => {
      pointersDown = Math.max(0, pointersDown - 1);
    };
    const onMove = (e: PointerEvent) => {
      if (pointersDown === 0) return;
      dragMoveCount++;
      if (dragMoveCount > 3) return;
      const delta = Math.sqrt(e.movementX ** 2 + e.movementY ** 2);
      if (delta < DELTA_THRESHOLD) {
        targetSpeed = ORBIT_SPEED_MOUSE;
      } else {
        targetSpeed = ORBIT_SPEED_TRACKPAD;
      }
    };
    canvas.addEventListener("pointerdown", onDown, true);
    canvas.addEventListener("pointerup", onUp, true);
    canvas.addEventListener("pointercancel", onUp, true);
    canvas.addEventListener("pointermove", onMove, true);

    const tick = () => {
      const controls = g.controls() as { enabled?: boolean; rotateSpeed?: number } | undefined;
      if (controls) {
        if (shouldReenableOrbitControls(pointersDown, controls.enabled === false)) {
          controls.enabled = true;
        }
        if (typeof controls.rotateSpeed === "number" && controls.rotateSpeed !== targetSpeed) {
          controls.rotateSpeed = targetSpeed;
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      canvas.removeEventListener("pointerdown", onDown, true);
      canvas.removeEventListener("pointerup", onUp, true);
      canvas.removeEventListener("pointercancel", onUp, true);
      canvas.removeEventListener("pointermove", onMove, true);
    };
  }, [graphData]);

  // Graph structure changes (edge toggles, filters) are handled by remounting
  // the ForceGraph3D component via the `key` prop that includes graphGeneration.
  // We intentionally do NOT call g.d3ReheatSimulation() because the library's
  // internal state.resetCountdown() is undefined with cooldownTicks=0.

  // Scene setup
  useEffect(() => {
    const g = ref.current;
    if (!g) return;
    const scene = g.scene();
    if (!scene.getObjectByName("sg-ambient")) {
      const amb = new THREE.AmbientLight(0x444466, 1.5);
      amb.name = "sg-ambient";
      scene.add(amb);
      const dl = new THREE.DirectionalLight(0xffffff, 0.7);
      dl.position.set(100, 200, 100);
      scene.add(dl);
      scene.add(new THREE.PointLight(0x4466aa, 1.0, 600));
    }
    // Fix TrackballControls screen dimensions.  The controls are created
    // by three-render-objects before the renderer calls setSize(), so
    // handleResize() reads the default 300x150 canvas dimensions.
    // We call it again after the renderer has the correct viewport.
    const controls = g.controls() as {
      handleResize?: () => void;
      rotateSpeed?: number;
    } | undefined;
    if (controls) {
      if (controls.handleResize) {
        controls.handleResize();
      }
      if (typeof controls.rotateSpeed === "number") {
        controls.rotateSpeed = ORBIT_SPEED_TRACKPAD;
      }
    }
  }, []);

  useEffect(() => {
    if (introSweepSignal <= 0) return;
    let cancelled = false;
    const id = requestAnimationFrame(() => {
      if (cancelled) return;
      const g = ref.current;
      if (!g || typeof g.cameraPosition !== "function") return;
      try {
        g.cameraPosition(
          { x: 300, y: 150, z: 300 },
          { x: 0, y: 0, z: 0 },
          INTRO_CAMERA_SWEEP_MS,
        );
      } catch (err) {
        if (import.meta.env.DEV) {
          console.warn("[SG] intro camera sweep failed", err);
        }
      }
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(id);
    };
  }, [introSweepSignal]);

  // Cluster labels as floating 3D text sprites
  useEffect(() => {
    const g = ref.current;
    if (!g) return;
    const scene = g.scene();

    if (labelsRef.current) {
      scene.remove(labelsRef.current);
      labelsRef.current = null;
    }

    if (clusterLabels.length === 0) return;

    const nodeById = new Map(graphData.nodes.map((nd) => [nd.id, nd]));

    const timer = setTimeout(() => {
      const group = new THREE.Group();
      group.name = "sg-cluster-labels";

      for (const cl of clusterLabels) {
        let cx = 0,
          cy = 0,
          cz = 0,
          count = 0;
        for (const nodeId of cl.nodeIds) {
          const n = nodeById.get(nodeId) as
            | (GraphNode & { x?: number; y?: number; z?: number })
            | undefined;
          if (n && n.x !== undefined) {
            cx += n.x;
            cy += n.y ?? 0;
            cz += n.z ?? 0;
            count++;
          }
        }
        if (count === 0) continue;
        cx /= count;
        cy /= count;
        cz /= count;

        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d")!;
        const text = cl.label;
        const fontSize = 42;
        ctx.font = `600 ${fontSize}px -apple-system, sans-serif`;
        const metrics = ctx.measureText(text);
        canvas.width = Math.ceil(metrics.width) + 24;
        canvas.height = fontSize + 16;
        ctx.font = `600 ${fontSize}px -apple-system, sans-serif`;
        ctx.fillStyle = "rgba(255,255,255,0.7)";
        ctx.shadowColor = "rgba(255,255,255,0.6)";
        ctx.shadowBlur = 8;
        ctx.fillText(text, 12, fontSize);

        const texture = new THREE.CanvasTexture(canvas);
        texture.needsUpdate = true;
        const mat = new THREE.SpriteMaterial({
          map: texture,
          transparent: true,
          depthWrite: false,
        });
        const sprite = new THREE.Sprite(mat);
        sprite.position.set(cx, cy + 15, cz);
        const spriteScale = canvas.width / canvas.height;
        sprite.scale.set(spriteScale * 18, 18, 1);
        group.add(sprite);
      }

      scene.add(group);
      labelsRef.current = group;
    }, 4000);

    return () => clearTimeout(timer);
  }, [clusterLabels, graphData.nodes]);

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    (window as Window & { __SAMPLEGRAPH_GRAPH__?: () => typeof ref.current }).__SAMPLEGRAPH_GRAPH__ =
      () => ref.current;
    return () => {
      delete (window as Window & { __SAMPLEGRAPH_GRAPH__?: () => typeof ref.current })
        .__SAMPLEGRAPH_GRAPH__;
    };
  }, []);

  useEffect(() => {
    if (!onGraphReady) return;
    const id = requestAnimationFrame(() => {
      onGraphReady(ref.current);
    });
    return () => cancelAnimationFrame(id);
  }, [graphData, onGraphReady]);

  // Right-click anywhere on the canvas clears selection
  useEffect(() => {
    const g = ref.current;
    if (!g || !onContextMenu) return;
    const canvas = g.renderer().domElement;
    const handler = (e: MouseEvent) => {
      e.preventDefault();
      suppressClickRef.current = false;
      const controls = g.controls() as { enabled?: boolean } | undefined;
      if (controls) controls.enabled = true;
      onHover(null);
      onContextMenu();
    };
    canvas.addEventListener("contextmenu", handler);
    return () => canvas.removeEventListener("contextmenu", handler);
  }, [onContextMenu, onHover, suppressClickRef]);

  // After any click that could cause state changes, force-recover controls
  // on the next frame. This catches cases where the library's DragControls
  // reconstruction leaves TrackballControls stuck disabled.
  const prevPlayingRef = useRef(playingId);
  useEffect(() => {
    if (prevPlayingRef.current === playingId) return;
    prevPlayingRef.current = playingId;
    const g = ref.current;
    if (!g) return;
    requestAnimationFrame(() => {
      const controls = g.controls() as { enabled?: boolean } | undefined;
      if (controls && controls.enabled === false) {
        controls.enabled = true;
      }
    });
  }, [playingId]);

  // Navigation arrow: animated arrow+trail from one node to another
  useEffect(() => {
    const g = ref.current;
    if (!g || !navArrow) return;
    const scene = g.scene();
    const group = new THREE.Group();
    group.name = "sg-nav-arrow";

    const fNode = navArrow.from as GraphNode & { x?: number; y?: number; z?: number };
    const tNode = navArrow.to as GraphNode & { x?: number; y?: number; z?: number };
    const from = new THREE.Vector3(fNode.x ?? 0, fNode.y ?? 0, fNode.z ?? 0);
    const to = new THREE.Vector3(tNode.x ?? 0, tNode.y ?? 0, tNode.z ?? 0);
    const dir = to.clone().sub(from);
    const length = dir.length();
    if (length < 0.01) return;

    // Trail line
    const trailGeo = new THREE.BufferGeometry().setFromPoints([from, to]);
    const trailMat = new THREE.LineBasicMaterial({
      color: 0xffe9a8,
      transparent: true,
      opacity: 0.6,
    });
    const trail = new THREE.Line(trailGeo, trailMat);
    group.add(trail);

    // Arrow cone at destination
    const coneGeo = new THREE.ConeGeometry(2.5, 8, 8);
    const coneMat = new THREE.MeshBasicMaterial({
      color: 0xffe9a8,
      transparent: true,
      opacity: 0.9,
    });
    const cone = new THREE.Mesh(coneGeo, coneMat);
    cone.position.copy(to);
    cone.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      dir.clone().normalize(),
    );
    // Offset the cone back a bit so it points at the target node
    cone.position.addScaledVector(dir.clone().normalize(), -6);
    group.add(cone);

    // Animated particle traveling along the edge
    const dotGeo = new THREE.SphereGeometry(1.5, 8, 8);
    const dotMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 1.0,
    });
    const dot = new THREE.Mesh(dotGeo, dotMat);
    group.add(dot);

    scene.add(group);

    // Animate: particle slides from -> to, then whole group fades out
    const duration = 2000;
    const fadeOut = 600;
    const start = performance.now();
    let raf = 0;

    const tick = () => {
      const elapsed = performance.now() - start;

      if (elapsed < duration) {
        // Slide particle along the edge
        const t = Math.min(elapsed / duration, 1);
        const eased = t * t * (3 - 2 * t); // smoothstep
        dot.position.lerpVectors(from, to, eased);
        dot.material.opacity = 1.0;
      } else if (elapsed < duration + fadeOut) {
        // Fade everything out
        dot.position.copy(to);
        const fadeT = (elapsed - duration) / fadeOut;
        const alpha = 1 - fadeT;
        trailMat.opacity = 0.6 * alpha;
        coneMat.opacity = 0.9 * alpha;
        dotMat.opacity = alpha;
      } else {
        // Cleanup
        scene.remove(group);
        group.traverse((obj) => {
          if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) {
            obj.geometry.dispose();
            if (Array.isArray(obj.material)) {
              obj.material.forEach((m) => m.dispose());
            } else {
              obj.material.dispose();
            }
          }
        });
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      if (scene.getObjectByName("sg-nav-arrow")) {
        scene.remove(group);
      }
      group.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material.dispose();
          }
        }
      });
    };
  }, [navArrow]);

  return (
    <>
      <ForceGraph3D
        ref={ref}
        width={typeof window !== "undefined" ? window.innerWidth : 1400}
        height={typeof window !== "undefined" ? window.innerHeight : 900}
        graphData={graphData}
        backgroundColor="#0a0a12"
        showNavInfo={false}
        nodeLabel=""
        linkColor={linkColorFn}
        linkOpacity={0.35}
        linkWidth={linkWidthFn}
        d3AlphaDecay={precomputedLayout ? 1 : 0.03}
        d3VelocityDecay={precomputedLayout ? 1 : 0.35}
        warmupTicks={
          precomputedLayout || didInitialWarmup.current
            ? 0
            : layoutMode === "force"
              ? 120
              : 0
        }
        cooldownTicks={0}
        cooldownTime={0}
        onEngineTick={onEngineTick}
        onEngineStop={onEngineStop}
        enableNodeDrag={true}
        onNodeDrag={onNodeDragFn}
        onNodeDragEnd={onNodeDragEndFn}
        onNodeHover={onNodeHoverFn}
        onNodeClick={onNodeClickFn}
        onBackgroundClick={onBackgroundClick ? onBackgroundClickFn : undefined}
        nodeThreeObject={makeNode}
      />
    </>
  );
});