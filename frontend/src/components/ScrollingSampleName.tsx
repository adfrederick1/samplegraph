import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";

interface Props {
  name: string;
  scrolling: boolean;
}

export function ScrollingSampleName({ name, scrolling }: Props) {
  const clipRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLSpanElement>(null);
  const [overflowPx, setOverflowPx] = useState(0);

  useLayoutEffect(() => {
    const clip = clipRef.current;
    const text = textRef.current;
    if (!clip || !text) return;

    const update = () => {
      setOverflowPx(Math.max(0, text.scrollWidth - clip.clientWidth));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(clip);
    observer.observe(text);
    return () => observer.disconnect();
  }, [name]);

  const shouldScroll = scrolling && overflowPx > 1;

  return (
    <div ref={clipRef} className="similar-sample-name-clip" title={name}>
      <span
        ref={textRef}
        className={shouldScroll ? "similar-sample-name is-scrolling" : "similar-sample-name"}
        style={
          shouldScroll
            ? ({ "--marquee-shift": `-${overflowPx}px` } as CSSProperties)
            : undefined
        }
      >
        {name}
      </span>
    </div>
  );
}