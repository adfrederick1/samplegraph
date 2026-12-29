import type { GraphNode } from "../types";

/** Filter / edge group id for a node's key (matches Rust `key_group_id`).
 *  Bare pitch (no quality) defaults to major so "G" and "G Major" are equivalent. */
export function nodeKeyFilterId(node: GraphNode): string {
  if (!node.key) return "";
  if (node.keyQuality) return `${node.key}|${node.keyQuality}`;
  return `${node.key}|major`;
}

export function formatKeyFilterLabel(id: string): string {
  const [pitch, quality] = id.split("|");
  if (!pitch) return id;
  const note = pitch.toUpperCase();
  if (quality === "major") return `${note} Major`;
  if (quality === "minor") return `${note} Minor`;
  return note;
}