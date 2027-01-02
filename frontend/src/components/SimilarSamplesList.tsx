import type { SimilarNeighbor } from "../types";
import { PlayPauseIcon } from "./PlayPauseIcon";
import { ScrollingSampleName } from "./ScrollingSampleName";

interface Props {
  /** null while loading; empty when there are no matches. */
  neighbors: SimilarNeighbor[] | null;
  highlightedId: number | null;
  playingId: number | null;
  paused: boolean;
  onPlay: (id: number) => void;
  onGoTo: (id: number) => void;
}

function metaLine(n: SimilarNeighbor): string {
  const bpm = n.bpm > 0 ? `${n.bpm} BPM` : "";
  const key = (n.key || "No Key").toUpperCase();
  const parts = [n.genre, key, n.type, bpm, n.pack].filter(Boolean);
  return parts.join("  |  ");
}

const SKELETON_ROWS = 5;

export function SimilarSamplesSkeleton() {
  return (
    <div className="similar-samples">
      <div className="similar-samples-heading-row">
        <h4 className="similar-samples-heading">Similar samples</h4>
        <div className="skeleton-spinner skeleton-spinner-sm" />
      </div>
      <ul className="similar-samples-list">
        {Array.from({ length: SKELETON_ROWS }, (_, i) => (
          <li key={i}>
            <div className="similar-sample-row similar-sample-skeleton">
              <span className="skeleton-bar skeleton-shimmer" style={{ width: "60%" }} />
              <span className="skeleton-bar skeleton-bar-short skeleton-shimmer" style={{ width: "80%" }} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function SimilarSamplesList({
  neighbors,
  highlightedId,
  playingId,
  paused,
  onPlay,
  onGoTo,
}: Props) {
  if (neighbors === null) {
    return <SimilarSamplesSkeleton />;
  }
  if (neighbors.length === 0) {
    return (
      <div className="similar-samples">
        <h4 className="similar-samples-heading">Similar samples</h4>
        <p className="hint">No similar samples found</p>
      </div>
    );
  }

  return (
    <div className="similar-samples">
      <h4 className="similar-samples-heading">Similar samples</h4>
      <ul className="similar-samples-list">
        {neighbors.map((n) => {
          const active = highlightedId === n.id;
          const playing = playingId === n.id && !paused;
          return (
            <li key={n.id}>
              <div
                className={
                  active
                    ? "similar-sample-row similar-sample-row-active"
                    : "similar-sample-row"
                }
              >
                <button
                  type="button"
                  className={playing ? "similar-sample-play-btn is-playing" : "similar-sample-play-btn"}
                  aria-label={playing ? `Pause ${n.name}` : `Play ${n.name}`}
                  onClick={() => onPlay(n.id)}
                >
                  <PlayPauseIcon playing={playing} />
                </button>
                <div className="similar-sample-label">
                  <ScrollingSampleName name={n.name} scrolling={playing} />
                  <span className="similar-sample-meta">{metaLine(n)}</span>
                </div>
                <button
                  type="button"
                  className="similar-sample-goto-btn"
                  onClick={() => onGoTo(n.id)}
                >
                  Go to
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}