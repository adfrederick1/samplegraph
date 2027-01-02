import { PlayPauseIcon } from "./PlayPauseIcon";

interface Props {
  peaks: number[];
  progress: number;
  isPlaying: boolean;
  onTogglePlay: () => void;
}

export function WaveformSkeleton() {
  return (
    <div className="waveform-row">
      <div className="waveform-play-btn skeleton-block skeleton-shimmer" />
      <div className="waveform-track waveform-track-empty skeleton-shimmer">
        <div className="skeleton-spinner" />
      </div>
    </div>
  );
}

export function WaveformDisplay({ peaks, progress, isPlaying, onTogglePlay }: Props) {
  if (peaks.length === 0) {
    return <WaveformSkeleton />;
  }

  const width = 320;
  const height = 40;
  const barW = width / peaks.length;
  const clamped = Math.max(0, Math.min(1, progress));
  const fillX = clamped * width;

  return (
    <div className="waveform-row">
      <button
        type="button"
        className="waveform-play-btn"
        onClick={onTogglePlay}
        aria-label={isPlaying ? "Pause" : "Play"}
      >
        <PlayPauseIcon playing={isPlaying} />
      </button>
      <svg
        className="waveform-track"
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        role="img"
        aria-label="Waveform"
      >
        {peaks.map((peak, i) => {
          const h = Math.max(2, peak * (height - 4));
          const x = i * barW;
          const y = (height - h) / 2;
          const barCenter = x + barW / 2;
          const filled = barCenter <= fillX;
          return (
            <rect
              key={i}
              x={x + 0.5}
              y={y}
              width={Math.max(1, barW - 1)}
              height={h}
              fill={filled ? "rgba(255,255,255,0.9)" : "rgba(255,255,255,0.2)"}
              rx={0.5}
            />
          );
        })}
      </svg>
    </div>
  );
}