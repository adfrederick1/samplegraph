import type { ClusterLabel, GraphData, GraphLink } from "../types";

function linkEndpoints(link: GraphLink): [number, number] {
  const source = typeof link.source === "object" ? link.source.id : link.source;
  const target = typeof link.target === "object" ? link.target.id : link.target;
  return [source, target];
}

/** Union-Find for connected component detection. */
class UnionFind {
  parent: Map<number, number> = new Map();
  rank: Map<number, number> = new Map();

  find(x: number): number {
    if (!this.parent.has(x)) {
      this.parent.set(x, x);
      this.rank.set(x, 0);
    }
    let root = x;
    while (this.parent.get(root) !== root) {
      root = this.parent.get(root)!;
    }
    // Path compression
    let cur = x;
    while (cur !== root) {
      const next = this.parent.get(cur)!;
      this.parent.set(cur, root);
      cur = next;
    }
    return root;
  }

  union(a: number, b: number): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra === rb) return;
    const rankA = this.rank.get(ra)!;
    const rankB = this.rank.get(rb)!;
    if (rankA < rankB) {
      this.parent.set(ra, rb);
    } else if (rankA > rankB) {
      this.parent.set(rb, ra);
    } else {
      this.parent.set(rb, ra);
      this.rank.set(ra, rankA + 1);
    }
  }
}

/**
 * Find connected components and label each by its dominant shared feature.
 * Only labels components with >= minSize nodes.
 */
export function computeClusterLabels(data: GraphData, minSize = 8): ClusterLabel[] {
  const uf = new UnionFind();

  // Build node id set
  for (const n of data.nodes) uf.find(n.id);

  // Connect via links
  for (const link of data.links) {
    const [s, t] = linkEndpoints(link);
    uf.union(s, t);
  }

  // Group by root
  const components = new Map<number, number[]>();
  for (const n of data.nodes) {
    const root = uf.find(n.id);
    const arr = components.get(root);
    if (arr) arr.push(n.id);
    else components.set(root, [n.id]);
  }

  // Collect edge reasons per component
  const labels: ClusterLabel[] = [];
  let labelId = 0;

  const nodeById = new Map(data.nodes.map((n) => [n.id, n]));

  for (const [, ids] of components) {
    if (ids.length < minSize) continue;

    // Find shared attributes
    const genreCounts = new Map<string, number>();
    const keyCounts = new Map<string, number>();
    const packCounts = new Map<string, number>();
    const tagCounts = new Map<string, number>();

    for (const id of ids) {
      const n = nodeById.get(id);
      if (!n) continue;
      if (n.genre) genreCounts.set(n.genre, (genreCounts.get(n.genre) ?? 0) + 1);
      if (n.key) keyCounts.set(n.key, (keyCounts.get(n.key) ?? 0) + 1);
      if (n.pack) packCounts.set(n.pack, (packCounts.get(n.pack) ?? 0) + 1);
      for (const t of n.tags) tagCounts.set(t, (tagCounts.get(t) ?? 0) + 1);
    }

    // Pick dominant feature: highest concentration (count / total in component)
    const total = ids.length;
    let bestLabel = "";
    let bestRatio = 0;

    for (const [g, c] of genreCounts) {
      const ratio = c / total;
      if (ratio > bestRatio) {
        bestRatio = ratio;
        bestLabel = g;
      }
    }
    for (const [k, c] of keyCounts) {
      const ratio = c / total;
      if (ratio > bestRatio && ratio > 0.5) {
        bestRatio = ratio;
        bestLabel = `Key: ${k}`;
      }
    }
    for (const [p, c] of packCounts) {
      const ratio = c / total;
      if (ratio > bestRatio && ratio > 0.6) {
        bestRatio = ratio;
        bestLabel = p;
      }
    }

    // If we have a secondary strong feature, append it
    let secondary = "";
    for (const [g, c] of genreCounts) {
      if (g !== bestLabel && c / total > 0.3) {
        secondary = g;
        break;
      }
    }
    for (const [t, c] of tagCounts) {
      if (t !== bestLabel && c / total > 0.4) {
        secondary = t;
        break;
      }
    }

    const label = secondary ? `${bestLabel} / ${secondary}` : bestLabel || `Cluster ${labelId}`;

    labels.push({
      id: labelId++,
      label,
      nodeIds: ids,
    });
  }

  return labels;
}