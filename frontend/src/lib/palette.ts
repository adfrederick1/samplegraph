import paletteShared from "../../../shared/palette.json";

import type { ColorBy, ColorContext, GraphNode, HierarchyNodeRecord } from "../types";
import { formatKeyFilterLabel, nodeKeyFilterId } from "./keyDisplay";

/** OKLCH pastels from shared/palette.json */
export const PASTEL = paletteShared.pastel;

const INSTRUMENT_TAGS = new Set(paletteShared.instrumentTags);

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

function hierarchyById(nodes: HierarchyNodeRecord[]): Map<string, HierarchyNodeRecord> {
  return new Map(nodes.map((n) => [n.id, n]));
}

function hierarchyDepth(id: string, byId: Map<string, HierarchyNodeRecord>): number {
  let depth = 0;
  let cur: HierarchyNodeRecord | undefined = byId.get(id);
  const seen = new Set<string>();
  while (cur) {
    if (seen.has(cur.id)) break;
    seen.add(cur.id);
    if (!cur.parent_id) return depth;
    depth += 1;
    cur = byId.get(cur.parent_id);
  }
  return depth;
}

function deepestLabelForDimension(
  tagIds: string[] | undefined,
  dimension: string,
  hierarchyNodes: HierarchyNodeRecord[],
): string | undefined {
  if (!tagIds?.length || hierarchyNodes.length === 0) return undefined;
  const byId = hierarchyById(hierarchyNodes);
  let bestDepth = -1;
  let bestLabel: string | undefined;
  for (const tid of tagIds) {
    const node = byId.get(tid);
    if (!node || node.dimension !== dimension) continue;
    const depth = hierarchyDepth(tid, byId);
    if (depth > bestDepth) {
      bestDepth = depth;
      bestLabel = node.label;
    }
  }
  return bestLabel;
}

export function getInstrument(
  node: GraphNode,
  hierarchyNodes: HierarchyNodeRecord[] = [],
): string {
  const fromCanon = deepestLabelForDimension(
    node.canonicalTags,
    "instrument",
    hierarchyNodes,
  );
  if (fromCanon) return fromCanon;
  for (const t of node.tags) {
    if (INSTRUMENT_TAGS.has(t)) return t;
  }
  return "other";
}

function genreColorRaw(node: GraphNode, ctx?: ColorContext): string {
  const genre = node.genre?.trim();
  if (genre && genre !== "unknown") {
    return genre.toLowerCase();
  }
  const fromCanon = deepestLabelForDimension(
    node.canonicalTags,
    "genre",
    ctx?.hierarchyNodes ?? [],
  );
  if (fromCanon) return fromCanon.toLowerCase();
  // Last resort: the classifier's best guess, even below its confidence
  // threshold. Never a filterable tag (see ADR 20).
  if (node.genreGuess) {
    const guessNode = (ctx?.hierarchyNodes ?? []).find(
      (n) => n.id === node.genreGuess,
    );
    if (guessNode) return guessNode.label.toLowerCase();
  }
  return "unknown";
}

/** Human-readable label for a raw stored tag (e.g. `instrument.drums` ->
 *  `Drums / Percussion`). Tags with no matching hierarchy node (Splice's own
 *  literal vocabulary, like `claps`) pass through unchanged. */
export function hierarchyLabelForTag(
  tag: string,
  hierarchyNodes: HierarchyNodeRecord[],
): string {
  return hierarchyNodes.find((n) => n.id === tag)?.label ?? tag;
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
  if (colorBy === "genre") {
    const raw = genreColorRaw(node, ctx);
    if (ctx?.hierarchyNodes?.length) {
      const levelMap = buildGenreLevelMap(
        ctx.hierarchyNodes,
        ctx.selectedGenreIds ?? [],
      );
      return levelMap.get(raw) ?? raw;
    }
    return raw;
  }
  switch (colorBy) {
    case "key": {
      const id = nodeKeyFilterId(node);
      return id ? formatKeyFilterLabel(id) : "NONE";
    }
    case "type":
      return node.type || "unknown";
    case "pack":
      return node.pack || "unknown";
    case "instrument":
      return getInstrument(node, ctx?.hierarchyNodes ?? []);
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

export function computeEdgeRadius(linkCount: number, nodeCount: number): number {
  const maxPossible = (nodeCount * (nodeCount - 1)) / 2;
  const density = linkCount / Math.max(maxPossible, 1);
  return Math.max(0.08, Math.min(1.5, 0.12 / Math.pow(density + 0.0005, 0.45)));
}