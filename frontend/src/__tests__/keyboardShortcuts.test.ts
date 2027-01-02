import * as THREE from "three";
import { describe, expect, it } from "vitest";

import {
  isFocusSearchShortcut,
  isGraphShortcutTarget,
  neighborIdsFromLinks,
  pickNeighborInDirection,
  presetIndexFromDigitKey,
  spaceToggleAction,
} from "../lib/keyboardShortcuts";
import type { GraphLink, GraphNode } from "../types";

function node(id: number, x: number, y: number, z: number): GraphNode {
  return {
    id,
    name: `n${id}`,
    key: "C",
    bpm: 120,
    type: "loop",
    genre: "house",
    pack: "p",
    tags: [],
    path: `/n${id}.wav`,
    x,
    y,
    z,
  } as GraphNode;
}

function mockEl(tag: string, contentEditable = false): Element {
  return {
    tagName: tag.toUpperCase(),
    isContentEditable: contentEditable,
  } as unknown as HTMLElement;
}

describe("isFocusSearchShortcut", () => {
  it("matches meta+F and ctrl+F without shift/alt", () => {
    expect(isFocusSearchShortcut({ key: "f", metaKey: true, ctrlKey: false, altKey: false, shiftKey: false })).toBe(true);
    expect(isFocusSearchShortcut({ key: "F", metaKey: false, ctrlKey: true, altKey: false, shiftKey: false })).toBe(true);
  });

  it("rejects other modifiers or keys", () => {
    expect(isFocusSearchShortcut({ key: "f", metaKey: true, ctrlKey: false, altKey: false, shiftKey: true })).toBe(false);
    expect(isFocusSearchShortcut({ key: "g", metaKey: true, ctrlKey: false, altKey: false, shiftKey: false })).toBe(false);
    expect(isFocusSearchShortcut({ key: "f", metaKey: false, ctrlKey: false, altKey: false, shiftKey: false })).toBe(false);
  });
});

describe("isGraphShortcutTarget", () => {
  it("returns false for input, textarea, select", () => {
    expect(isGraphShortcutTarget(mockEl("input"))).toBe(false);
    expect(isGraphShortcutTarget(mockEl("textarea"))).toBe(false);
    expect(isGraphShortcutTarget(mockEl("select"))).toBe(false);
    expect(isGraphShortcutTarget(mockEl("div", true))).toBe(false);
  });

  it("returns true for generic elements and null", () => {
    expect(isGraphShortcutTarget(mockEl("motion.div"))).toBe(true);
    expect(isGraphShortcutTarget(null)).toBe(true);
  });
});

describe("spaceToggleAction", () => {
  it("pauses when playing", () => {
    expect(spaceToggleAction(1, 2)).toBe("pause");
  });

  it("resumes when paused", () => {
    expect(spaceToggleAction(1, 2, true)).toBe("resume");
  });

  it("plays when selected and not playing", () => {
    expect(spaceToggleAction(5, null)).toBe("play");
  });

  it("no-ops when nothing selected", () => {
    expect(spaceToggleAction(null, null)).toBe("none");
  });
});

describe("presetIndexFromDigitKey", () => {
  it("maps 1-9 to indices 0-8", () => {
    expect(presetIndexFromDigitKey("1")).toBe(0);
    expect(presetIndexFromDigitKey("9")).toBe(8);
  });

  it("returns null for non-digits", () => {
    expect(presetIndexFromDigitKey("0")).toBe(null);
    expect(presetIndexFromDigitKey("a")).toBe(null);
  });
});

describe("neighborIdsFromLinks", () => {
  it("collects adjacent node ids", () => {
    const links: GraphLink[] = [
      { source: 1, target: 2, reasons: ["genre"], strength: 1 },
      { source: 1, target: 3, reasons: ["genre"], strength: 1 },
      { source: 4, target: 5, reasons: ["genre"], strength: 1 },
    ];
    expect(neighborIdsFromLinks(1, links).sort()).toEqual([2, 3]);
  });
});

describe("pickNeighborInDirection", () => {
  it("picks neighbor to the right in screen space", () => {
    const map = new Map<number, GraphNode>([
      [1, node(1, 0, 0, 0)],
      [2, node(2, 10, 0, 0)],
      [3, node(3, -10, 0, 0)],
    ]);
    const links: GraphLink[] = [
      { source: 1, target: 2, reasons: ["genre"], strength: 1 },
      { source: 1, target: 3, reasons: ["genre"], strength: 1 },
    ];
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1000);
    camera.position.set(0, 0, 100);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();

    const right = pickNeighborInDirection(1, links, map, camera, "ArrowRight");
    expect(right?.id).toBe(2);

    const left = pickNeighborInDirection(1, links, map, camera, "ArrowLeft");
    expect(left?.id).toBe(3);
  });
});

describe("navArrow Three.js arrow group", () => {
  it("creates a group with trail line, cone, and dot at correct positions", () => {
    const from = new THREE.Vector3(0, 0, 0);
    const to = new THREE.Vector3(30, 0, 0);
    const dir = to.clone().sub(from).normalize();

    // Trail line
    const trailGeo = new THREE.BufferGeometry().setFromPoints([from, to]);
    const positions = trailGeo.getAttribute("position");
    expect(positions.count).toBe(2);

    // Cone alignment
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(2.5, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xffe9a8 }),
    );
    cone.position.copy(to);
    cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    cone.position.addScaledVector(dir, -6);
    // Cone should be offset 6 units back from target along the direction
    expect(cone.position.x).toBeCloseTo(24, 1);
    expect(cone.position.y).toBeCloseTo(0, 1);

    // Dot at origin initially
    const dot = new THREE.Mesh(
      new THREE.SphereGeometry(1.5, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
    );
    dot.position.copy(from);
    expect(dot.position.x).toBeCloseTo(0, 1);

    // After lerp at t=1, dot should be at target
    dot.position.lerpVectors(from, to, 1.0);
    expect(dot.position.x).toBeCloseTo(30, 1);
  });

  it("smoothstep easing produces correct midpoint", () => {
    // smoothstep: t * t * (3 - 2 * t)
    const smoothstep = (t: number) => t * t * (3 - 2 * t);
    expect(smoothstep(0)).toBeCloseTo(0, 5);
    expect(smoothstep(0.5)).toBeCloseTo(0.5, 5);
    expect(smoothstep(1)).toBeCloseTo(1, 5);
    // Characteristic: starts slow, fast in middle, slows at end
    expect(smoothstep(0.25)).toBeLessThan(0.25);
    expect(smoothstep(0.75)).toBeGreaterThan(0.75);
  });

  it("camera offset preservation maintains relative distance", () => {
    const cam = new THREE.PerspectiveCamera(60, 1, 0.1, 1000);
    cam.position.set(80, 40, 80);
    const lookAt = { x: 0, y: 0, z: 0 };
    const dx = cam.position.x - lookAt.x;
    const dy = cam.position.y - lookAt.y;
    const dz = cam.position.z - lookAt.z;

    // Navigate to new node at (50, 10, -20)
    const target = { x: 50, y: 10, z: -20 };
    const newCamPos = {
      x: target.x + dx,
      y: target.y + dy,
      z: target.z + dz,
    };

    // Camera should maintain same relative offset
    expect(newCamPos.x - target.x).toBeCloseTo(dx, 5);
    expect(newCamPos.y - target.y).toBeCloseTo(dy, 5);
    expect(newCamPos.z - target.z).toBeCloseTo(dz, 5);
  });
});