import { useEffect, useRef } from "react";

import { GRAPH_LOADING_FADE_MS } from "../lib/introCamera";

/**
 * Controls the #boot-loader element from index.html instead of
 * rendering its own DOM. This avoids a stutter when React mounts
 * (the CSS animation continues on the same element/image).
 */

function getBootLoader(): HTMLElement | null {
  return document.getElementById("boot-loader");
}

interface Props {
  active: boolean;
  onExitComplete?: () => void;
}

export function GraphLoadingOverlay({ active, onExitComplete }: Props) {
  const exitTimer = useRef<number>(0);
  const prevActive = useRef(active);

  useEffect(() => {
    const el = getBootLoader();
    if (!el) return;

    // Show: remove fade/hidden classes.
    if (active) {
      if (exitTimer.current) {
        clearTimeout(exitTimer.current);
        exitTimer.current = 0;
      }
      el.classList.remove("boot-loader--fade", "boot-loader--hidden");
      prevActive.current = true;
      return;
    }

    // Only fade if we were previously active.
    if (!prevActive.current) return;
    prevActive.current = false;

    // Double-rAF: ensure the browser paints opacity:1 before we
    // transition to opacity:0.
    let raf1 = 0;
    let raf2 = 0;
    raf1 = requestAnimationFrame(() => {
      el.getBoundingClientRect();
      raf2 = requestAnimationFrame(() => {
        el.classList.add("boot-loader--fade");
        exitTimer.current = window.setTimeout(() => {
          exitTimer.current = 0;
          el.classList.add("boot-loader--hidden");
          el.classList.remove("boot-loader--fade");
          onExitComplete?.();
        }, GRAPH_LOADING_FADE_MS);
      });
    });

    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
  }, [active, onExitComplete]);

  // Renders nothing -- the overlay is the #boot-loader in index.html.
  return null;
}