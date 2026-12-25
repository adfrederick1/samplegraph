import type { ColorBy, GraphNode } from "../types";

/** OKLCH pastels L=0.9, golden-angle hue spacing */
export const PASTEL = [
  "#ffc1db",
  "#b6f29f",
  "#c9d9ff",
  "#ffc68e",
  "#83f5ed",
  "#ffc0ff",
  "#e8e28f",
  "#90e8ff",
  "#ffc2c1",
  "#92f7be",
  "#e3d1ff",
  "#ffd17c",
  "#82f1ff",
  "#ffbced",
  "#ceeb9d",
  "#b2deff",
  "#ffc7a9",
  "#73f9dd",
  "#f9c9ff",
  "#fbdc78",
  "#91ebff",
  "#ffbbcf",
] as const;

const INSTRUMENT_TAGS = new Set([
  "drums", "snares", "synth", "percussion", "hats", "kicks", "claps",
  "bass", "cymbals", "fills", "tops", "vocals", "fx", "keys", "guitar",
  "pad", "melody", "chords", "808",
]);

const colorCache = new Map<string, string>();

function colorForKey(key: string): string {
  const existing = colorCache.get(key);
  if (existing) {
    return existing;
  }
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  const color = PASTEL[hash % PASTEL.length];
  colorCache.set(key, color);
  return color;
}

export function getInstrument(node: GraphNode): string {
  for (const t of node.tags) {
    if (INSTRUMENT_TAGS.has(t)) return t;
  }
  return "other";
}

export function nodeColor(node: GraphNode, colorBy: ColorBy): string {
  switch (colorBy) {
    case "genre":
      return colorForKey(node.genre || "unknown");
    case "key":
      return colorForKey(node.key || "none");
    case "type":
      return colorForKey(node.type || "unknown");
    case "pack":
      return colorForKey(node.pack || "unknown");
    case "instrument":
      return colorForKey(getInstrument(node));
    default:
      return PASTEL[0];
  }
}

export function buildLegend(
  nodes: GraphNode[],
  colorBy: ColorBy,
  limit = 14,
): Array<{ label: string; color: string }> {
  const counts = new Map<string, number>();
  for (const n of nodes) {
    let label = "";
    switch (colorBy) {
      case "genre":
        label = n.genre;
        break;
      case "key":
        label = n.key || "none";
        break;
      case "type":
        label = n.type;
        break;
      case "pack":
        label = n.pack;
        break;
      case "instrument":
        label = getInstrument(n);
        break;
    }
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([label]) => ({
      label,
      color: colorForKey(label),
    }));
}

export function computeEdgeRadius(linkCount: number, nodeCount: number): number {
  const maxPossible = (nodeCount * (nodeCount - 1)) / 2;
  const density = linkCount / Math.max(maxPossible, 1);
  return Math.max(0.08, Math.min(1.5, 0.12 / Math.pow(density + 0.0005, 0.45)));
}