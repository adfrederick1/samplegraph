import { useCallback, useEffect, useRef } from "react";

import { api } from "../lib/api";

export function useSessionTracking() {
  const activeSessionRef = useRef<number | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const data = await api.createSession();
        activeSessionRef.current = data.id;
      } catch {
        /* session creation is optional */
      }
    })();
  }, []);

  const recordDragToSession = useCallback(async (sampleIds: number[]) => {
    const sid = activeSessionRef.current;
    if (sid == null) return;
    try {
      await api.addSessionSamples(sid, sampleIds);
    } catch {
      /* best effort */
    }
  }, []);

  return { activeSessionRef, recordDragToSession };
}