import { useCallback, useEffect, useRef, useState } from "react";

import { api } from "../lib/api";
import { playbackIntent } from "../lib/playbackIntent";
import type { GraphNode } from "../types";

export function useAudioPlayer() {
  const ctxRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const playingIdRef = useRef<number | null>(null);
  const loadGenRef = useRef(0);
  const [playingId, setPlayingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    playingIdRef.current = playingId;
  }, [playingId]);

  const stop = useCallback(() => {
    loadGenRef.current += 1;
    const source = sourceRef.current;
    sourceRef.current = null;
    if (source) {
      try {
        source.stop();
      } catch {
        /* already stopped */
      }
      try {
        source.disconnect();
      } catch {
        /* ignore */
      }
    }
    playingIdRef.current = null;
    setPlayingId(null);
  }, []);

  useEffect(() => () => stop(), [stop]);

  const togglePlay = useCallback(
    async (node: GraphNode) => {
      if (playbackIntent(playingIdRef.current, node.id) === "toggle_off") {
        stop();
        return;
      }
      stop();
      const gen = loadGenRef.current;
      playingIdRef.current = node.id;
      setPlayingId(node.id);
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
        if (gen !== loadGenRef.current) {
          return;
        }
        const ctx = ctxRef.current ?? new AudioContext();
        ctxRef.current = ctx;
        const audioBuffer = await ctx.decodeAudioData(arrayBuffer.slice(0));
        if (gen !== loadGenRef.current) {
          return;
        }
        const source = ctx.createBufferSource();
        source.buffer = audioBuffer;
        source.connect(ctx.destination);
        source.onended = () => {
          playingIdRef.current = null;
          setPlayingId(null);
        };
        source.start();
        sourceRef.current = source;
      } catch (e) {
        if (gen !== loadGenRef.current) {
          return;
        }
        setError(e instanceof Error ? e.message : "Playback failed");
      }
    },
    [stop],
  );

  return { playingId, playingIdRef, error, togglePlay, stop };
}