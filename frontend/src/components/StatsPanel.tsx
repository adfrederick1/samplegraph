interface Props {
  nodeCount: number;
  linkCount: number;
  onRedraw?: () => void;
}

export function StatsPanel({ nodeCount, linkCount, onRedraw }: Props) {
  return (
    <div className="panel panel-stats">
      <div className="stat-value">{nodeCount}</div>
      <div className="stat-label">Samples</div>
      <div className="stat-value" style={{ marginTop: 8 }}>
        {linkCount}
      </div>
      <div className="stat-label">Connections</div>
      {onRedraw && (
        <button
          type="button"
          className="redraw-btn"
          onClick={onRedraw}
        >
          Redraw
        </button>
      )}
    </div>
  );
}