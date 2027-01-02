import type { GraphNode } from "../types";

const PITCH_ORDER = ["c", "c#", "d", "d#", "e", "f", "f#", "g", "g#", "a", "a#", "b"];

/** Filter / edge group id for a node's key (matches Rust `key_group_id`).
 *  Bare pitch (no quality) stays pitch-only so "G" is not treated as G Major. */
export function nodeKeyFilterId(node: GraphNode): string {
  if (!node.key) return "";
  if (node.keyQuality) return `${node.key}|${node.keyQuality}`;
  return node.key;
}

export function keyPitchId(id: string): string {
  return id.split("|")[0] ?? id;
}

export function formatKeyFilterLabel(id: string): string {
  const [pitch, quality] = id.split("|");
  if (!pitch) return id;
  const note = pitch.toUpperCase();
  if (quality === "major") return `${note} Major`;
  if (quality === "minor") return `${note} Minor`;
  return note;
}

export interface KeyFilterGroup {
  pitch: string;
  children: string[];
}

function pitchSortIndex(pitch: string): number {
  const idx = PITCH_ORDER.indexOf(pitch);
  return idx === -1 ? PITCH_ORDER.length : idx;
}

/** Nest major/minor ids under their pitch parent. */
export function buildKeyFilterTree(ids: string[]): KeyFilterGroup[] {
  const byPitch = new Map<string, Set<string>>();
  for (const id of ids) {
    const pitch = keyPitchId(id);
    if (!pitch) continue;
    if (!byPitch.has(pitch)) byPitch.set(pitch, new Set());
    if (id.includes("|")) {
      byPitch.get(pitch)!.add(id);
    }
  }
  return [...byPitch.entries()]
    .sort((a, b) => {
      const d = pitchSortIndex(a[0]) - pitchSortIndex(b[0]);
      return d !== 0 ? d : a[0].localeCompare(b[0]);
    })
    .map(([pitch, children]) => ({
      pitch,
      children: [...children].sort(),
    }));
}

export function keyFilterChildrenMap(groups: KeyFilterGroup[]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const group of groups) {
    map.set(group.pitch, group.children);
  }
  return map;
}

/** Parent pitch ids plus every leaf id, for Select All. */
export function allKeyFilterSelectionIds(groups: KeyFilterGroup[]): string[] {
  const ids: string[] = [];
  for (const group of groups) {
    ids.push(group.pitch);
    ids.push(...group.children);
  }
  return ids;
}

export function isKeyFilterChecked(id: string, selected: string[]): boolean {
  if (selected.includes(id)) return true;
  const pitch = keyPitchId(id);
  return id !== pitch && selected.includes(pitch);
}

export function isKeyFilterIndeterminate(
  pitch: string,
  selected: string[],
  childrenMap: Map<string, string[]>,
): boolean {
  if (selected.includes(pitch)) return false;
  const kids = childrenMap.get(pitch) ?? [];
  if (kids.length === 0) return false;
  const selectedKids = kids.filter((id) => selected.includes(id)).length;
  return selectedKids > 0 && selectedKids < kids.length;
}

/** Toggle a pitch parent or a major/minor child in the key filter. */
export function toggleKeyFilterSelection(
  selected: string[],
  id: string,
  childrenMap: Map<string, string[]>,
): string[] {
  const next = new Set(selected);
  const pitch = keyPitchId(id);
  const children = childrenMap.get(pitch) ?? [];
  if (id === pitch) {
    const selecting = !next.has(pitch);
    if (selecting) {
      next.add(pitch);
      for (const child of children) next.add(child);
    } else {
      next.delete(pitch);
      for (const child of children) next.delete(child);
    }
    return [...next];
  }
  const childOn = next.has(id) || next.has(pitch);
  if (childOn) {
    if (next.has(pitch)) {
      next.delete(pitch);
      for (const child of children) next.add(child);
    }
    next.delete(id);
  } else {
    next.add(id);
  }
  return [...next];
}
