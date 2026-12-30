import type { LayoutMode } from "../types";

interface Props {
  nodeCount: number;
  linkCount: number;
  layoutMode: LayoutMode;
  onRedraw?: () => void;
}

export function StatsPanel({ nodeCount, linkCount, layoutMode, onRedraw }: Props) {
  return (
    <div className="panel-left-stats">
      <div className="stat-row">
        <span className="stat-label panel-section-heading">Samples</span>
        <span className="stat-value">{nodeCount}</span>
      </div>
      {layoutMode === "force" ? (
        <div className="stat-row">
          <span className="stat-label panel-section-heading">Connections</span>
          <span className="stat-value">{linkCount}</span>
        </div>
      ) : null}
      {onRedraw ? (
        <button type="button" className="redraw-btn panel-section-heading" onClick={onRedraw}>
          Redraw
        </button>
      ) : null}
    </div>
  );
}