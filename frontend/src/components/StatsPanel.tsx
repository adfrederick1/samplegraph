interface Props {
  nodeCount: number;
  linkCount: number;
}

export function StatsPanel({ nodeCount, linkCount }: Props) {
  return (
    <div className="panel panel-stats">
      <div className="stat-value">{nodeCount}</div>
      <div className="stat-label">Samples</div>
      <div className="stat-value" style={{ marginTop: 8 }}>
        {linkCount}
      </div>
      <div className="stat-label">Connections</div>
    </div>
  );
}