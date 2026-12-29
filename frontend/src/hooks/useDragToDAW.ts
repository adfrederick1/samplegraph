import { useCallback, useRef } from "react";
import * as THREE from "three";

import { pathsForDrag } from "../lib/dragToDAW";
import { SUPPRESS_CLICK_CLEAR_MS } from "../lib/orbitControlsGuard";
import type { GraphNode } from "../types";

type RuntimeNode = GraphNode & {
  x?: number;
  y?: number;
  z?: number;
  fx?: number;
  fy?: number;
  fz?: number;
  __threeObj?: THREE.Object3D;
};

interface Options {
  selectedIds: Set<number>;
  nodes: GraphNode[];
  suppressClickRef: React.RefObject<boolean>;
  onSamplesDragged?: (sampleIds: number[]) => void;
  onDragComplete?: () => void;
}

interface DragSession {
  nativeDragFired: boolean;
  origX: number;
  origY: number;
  origZ: number;
}

function pinNodeToOrigin(node: RuntimeNode, session: DragSession): void {
  node.x = node.fx = session.origX;
  node.y = node.fy = session.origY;
  node.z = node.fz = session.origZ;

  const obj = node.__threeObj;
  if (obj) {
    obj.position.set(session.origX, session.origY, session.origZ);
  }
}

export function useDragToDAW({ selectedIds, nodes, suppressClickRef, onSamplesDragged, onDragComplete }: Options) {
  const selectedRef = useRef(selectedIds);
  const nodesByIdRef = useRef<Map<number, GraphNode>>(new Map());
  const sessionRef = useRef<DragSession | null>(null);
  const suppressClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  selectedRef.current = selectedIds;
  nodesByIdRef.current = new Map(nodes.map((n) => [n.id, n]));

  const onNodeDrag = useCallback(
    (nodeObj: object) => {
      const node = nodeObj as RuntimeNode;
      if (!window.samplegraph?.startDrag) return;

      if (!sessionRef.current) {
        sessionRef.current = {
          nativeDragFired: false,
          origX: node.x ?? 0,
          origY: node.y ?? 0,
          origZ: node.z ?? 0,
        };
      }

      // Pin the node back to its original position on every drag tick.
      // The library's DragControls moves the Three.js object on each
      // pointermove; we override it here so the node stays put while the
      // OS-level file drag is in progress.
      pinNodeToOrigin(node, sessionRef.current);

      if (!sessionRef.current.nativeDragFired) {
        const paths = pathsForDrag(node, selectedRef.current, nodesByIdRef.current);
        if (paths.length > 0) {
          sessionRef.current.nativeDragFired = true;
          suppressClickRef.current = true;
          window.samplegraph.startDrag(paths);
          if (onSamplesDragged) {
            const ids =
              selectedRef.current.size > 1 && selectedRef.current.has(node.id)
                ? [...selectedRef.current]
                : [node.id];
            onSamplesDragged(ids);
          }
        }
      }
    },
    [suppressClickRef, onSamplesDragged],
  );

  const scheduleSuppressClear = useCallback(() => {
    if (suppressClearTimerRef.current) {
      clearTimeout(suppressClearTimerRef.current);
    }
    suppressClearTimerRef.current = setTimeout(() => {
      suppressClickRef.current = false;
      suppressClearTimerRef.current = null;
    }, SUPPRESS_CLICK_CLEAR_MS);
  }, [suppressClickRef]);

  const onNodeDragEnd = useCallback(
    (nodeObj: object) => {
      const node = nodeObj as RuntimeNode;
      const session = sessionRef.current;
      if (session) {
        pinNodeToOrigin(node, session);
      }
      sessionRef.current = null;
      scheduleSuppressClear();
      if (session?.nativeDragFired) {
        onDragComplete?.();
      }
    },
    [scheduleSuppressClear, onDragComplete],
  );

  return { onNodeDrag, onNodeDragEnd };
}
