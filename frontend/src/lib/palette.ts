import type { ColorBy, ColorContext, GraphNode, HierarchyNodeRecord } from "../types";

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

function buildGenreLevelMap(
  hierarchyNodes: HierarchyNodeRecord[],
  selectedGenreIds: string[],
): Map<string, string> {
  const genreNodes = hierarchyNodes.filter((n) => n.dimension === "genre");
  const byId = new Map(genreNodes.map((n) => [n.id, n]));

  const getAncestorLabel = (id: string, stopDepth: number): string => {
    const chain: HierarchyNodeRecord[] = [];
    let cur: HierarchyNodeRecord | undefined = byId.get(id);
    while (cur) {
      chain.push(cur);
      if (!cur.parent_id) break;
      cur = byId.get(cur.parent_id);
    }
    const idx = Math.max(0, chain.length - 1 - stopDepth);
    return chain[idx].label;
  };

  const hasGenreFilter = selectedGenreIds.some((id) => byId.has(id));
  const depth = hasGenreFilter ? 1 : 0;

  const result = new Map<string, string>();
  for (const gn of genreNodes) {
    result.set(gn.label.toLowerCase(), getAncestorLabel(gn.id, depth));
  }
  return result;
}

function labelForNode(node: GraphNode, colorBy: ColorBy, ctx?: ColorContext): string {
  if (colorBy === "genre" && ctx?.hierarchyNodes) {
    const levelMap = buildGenreLevelMap(
      ctx.hierarchyNodes,
      ctx.selectedGenreIds ?? [],
    );
    const raw = (node.genre || "unknown").toLowerCase();
    return levelMap.get(raw) ?? raw;
  }
  switch (colorBy) {
    case "genre":
      return node.genre || "unknown";
    case "key":
      return (node.key || "none").toUpperCase();
    case "type":
      return node.type || "unknown";
    case "pack":
      return node.pack || "unknown";
    case "instrument":
      return getInstrument(node);
    default:
      return "unknown";
  }
}

export function nodeColor(
  node: GraphNode,
  colorBy: ColorBy,
  ctx?: ColorContext,
): string {
  return colorForKey(labelForNode(node, colorBy, ctx));
}

export function buildLegend(
  nodes: GraphNode[],
  colorBy: ColorBy,
  ctx?: ColorContext,
  limit = 14,
): Array<{ label: string; color: string }> {
  const counts = new Map<string, number>();

  for (const n of nodes) {
    const label = labelForNode(n, colorBy, ctx);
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