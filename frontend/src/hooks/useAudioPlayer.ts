import { useCallback, useEffect, useRef, useState } from "react";

import { api } from "../lib/api";
import type { GraphNode } from "../types";

export function useAudioPlayer() {
  const ctxRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const [playingId, setPlayingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const stop = useCallback(() => {
    sourceRef.current?.stop();
    sourceRef.current = null;
    setPlayingId(null);
  }, []);

  useEffect(() => () => stop(), [stop]);

  const togglePlay = useCallback(
    async (node: GraphNode) => {
      if (playingId === node.id) {
        stop();
        return;
      }
      stop();
      setError(null);
      try {
        let arrayBuffer: ArrayBuffer;
        if (window.samplegraph?.readAudioFile) {
          // Electron path: read file directly via IPC
          const buf = await window.samplegraph.readAudioFile(node.path);
          if (buf instanceof ArrayBuffer) {
            arrayBuffer = buf;
          } else {
            arrayBuffer = new Uint8Array(buf).buffer;
          }
        } else {
          // Browser path: stream through backend API
          const res = await fetch(api.streamAudioUrl(node.id));
          if (!res.ok) {
            throw new Error(`Audio not available (${res.status})`);
          }
          arrayBuffer = await res.arrayBuffer();
        }
        const ctx = ctxRef.current ?? new AudioContext();
        ctxRef.current = ctx;
        const audioBuffer = await ctx.decodeAudioData(arrayBuffer.slice(0));
        const source = ctx.createBufferSource();
        source.buffer = audioBuffer;
        source.connect(ctx.destination);
        source.onended = () => setPlayingId(null);
        source.start();
        sourceRef.current = source;
        setPlayingId(node.id);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Playback failed");
      }
    },
    [playingId, stop],
  );

  return { playingId, error, togglePlay, stop };
}