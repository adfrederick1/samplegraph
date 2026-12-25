import type { GraphNode } from "../types";

import "./panels.css";

interface Props {
  node: GraphNode | null;
  playingId: number | null;
  error: string | null;
}

export function AudioPlayer({ node, playingId, error }: Props) {
  if (!node && !error) {
    return null;
  }
  const isPlaying = node && playingId === node.id;
  return (
    <div className="panel panel-player">
      {node && (
        <p>
          {isPlaying ? "Playing" : "Selected"}: <strong>{node.name}</strong>
        </p>
      )}
      {error && <p className="player-error">{error}</p>}
      <p className="hint">Click a node to play or stop (Electron required for files)</p>
    </div>
  );
}