import * as THREE from "three";

import { linkEndpointIds } from "./graphLinks";
import type { GraphLink, GraphNode } from "../types";

export type ArrowDirection = "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown";

const EDITABLE_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);

/** Returns true when graph shortcuts should run (not typing in a form control). */
export function isGraphShortcutTarget(activeElement: Element | null): boolean {
  if (!activeElement) return true;
  const el = activeElement as HTMLElement;
  if (EDITABLE_TAGS.has(el.tagName)) return false;
  if (el.isContentEditable) return false;
  return true;
}

export function presetIndexFromDigitKey(key: string): number | null {
  if (key.length !== 1 || key < "1" || key > "9") return null;
  return Number(key) - 1;
}

export function hasNoModifiers(e: Pick<KeyboardEvent, "metaKey" | "ctrlKey" | "altKey" | "shiftKey">): boolean {
  return !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey;
}

/** Cmd+F (macOS) or Ctrl+F (Windows/Linux): focus the filter search field. */
export function isFocusSearchShortcut(
  e: Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey">,
): boolean {
  if (e.key.toLowerCase() !== "f") return false;
  if (e.altKey || e.shiftKey) return false;
  return e.metaKey || e.ctrlKey;
}

export function neighborIdsFromLinks(selectedId: number, links: GraphLink[]): number[] {
  const neighbors = new Set<number>();
  for (const link of links) {
    const { source, target } = linkEndpointIds(link);
    if (source === selectedId) neighbors.add(target);
    if (target === selectedId) neighbors.add(source);
  }
  return [...neighbors];
}

function nodePosition(node: GraphNode): THREE.Vector3 {
  const n = node as GraphNode & { x?: number; y?: number; z?: number };
  return new THREE.Vector3(n.x ?? 0, n.y ?? 0, n.z ?? 0);
}

/**
 * Among graph neighbors, pick the one most aligned with the arrow direction in screen space.
 */
export function pickNeighborInDirection(
  selectedId: number,
  links: GraphLink[],
  nodeById: Map<number, GraphNode>,
  camera: THREE.Camera,
  direction: ArrowDirection,
): GraphNode | null {
  const neighborIds = neighborIdsFromLinks(selectedId, links);
  const originNode = nodeById.get(selectedId);
  if (!originNode || neighborIds.length === 0) return null;

  const origin = nodePosition(originNode);
  const originNdc = origin.clone().project(camera);

  let best: GraphNode | null = null;
  let bestScore = -Infinity;

  for (const nid of neighborIds) {
    const neighbor = nodeById.get(nid);
    if (!neighbor) continue;
    const ndc = nodePosition(neighbor).project(camera);
    const dx = ndc.x - originNdc.x;
    const dy = ndc.y - originNdc.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 1e-6) continue;

    let score: number;
    const margin = 0.001;
    switch (direction) {
      case "ArrowRight":
        if (dx <= margin) continue;
        score = dx;
        break;
      case "ArrowLeft":
        if (dx >= -margin) continue;
        score = -dx;
        break;
      case "ArrowUp":
        if (dy <= margin) continue;
        score = dy;
        break;
      case "ArrowDown":
        if (dy >= -margin) continue;
        score = -dy;
        break;
      default:
        continue;
    }

    if (score > bestScore) {
      bestScore = score;
      best = neighbor;
    }
  }

  return best;
}

export type SpaceToggleAction = "pause" | "resume" | "play" | "none";

/** Decide what Space should do given selection and playback state. */
export function spaceToggleAction(
  selectedId: number | null,
  playingId: number | null,
  paused = false,
): SpaceToggleAction {
  if (playingId != null && !paused) return "pause";
  if (paused && playingId != null) return "resume";
  if (selectedId != null) return "play";
  return "none";
}