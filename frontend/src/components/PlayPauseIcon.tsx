interface Props {
  playing: boolean;
}

export function PlayPauseIcon({ playing }: Props) {
  if (playing) {
    return (
      <svg className="play-pause-icon" viewBox="0 0 16 16" aria-hidden="true">
        <rect x="3.5" y="2.5" width="3.2" height="11" rx="0.6" fill="currentColor" />
        <rect x="9.3" y="2.5" width="3.2" height="11" rx="0.6" fill="currentColor" />
      </svg>
    );
  }
  return (
    <svg className="play-pause-icon" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M4.2 2.4v11.2L13.4 8 4.2 2.4z" fill="currentColor" />
    </svg>
  );
}