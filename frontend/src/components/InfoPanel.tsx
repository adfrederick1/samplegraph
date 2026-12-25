import type { GraphNode } from "../types";

import "./panels.css";

interface Props {
  node: GraphNode | null;
}

export function InfoPanel({ node }: Props) {
  if (!node) {
    return null;
  }
  const bpm = node.bpm > 0 ? `${node.bpm} BPM  |  ` : "";
  return (
    <div className="panel panel-info">
      <h3>{node.name}</h3>
      <div className="tags">
        {node.tags.map((t) => (
          <span key={t} className="tag">
            {t}
          </span>
        ))}
      </div>
      <p className="meta">
        {node.genre}  |  {node.key || "no key"}  |  {node.type}  |  {bpm}
        {node.pack}
      </p>
    </div>
  );
}