import type { GraphLink } from "../types";

export function linkEndpointIds(link: GraphLink): { source: number; target: number } {
  const source = typeof link.source === "object" ? link.source.id : link.source;
  const target = typeof link.target === "object" ? link.target.id : link.target;
  return { source, target };
}

export function linkEndpointPair(link: GraphLink): [number, number] {
  const { source, target } = linkEndpointIds(link);
  return [source, target];
}