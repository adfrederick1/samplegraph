/**
 * Serialized command queue for Rust IPC.
 *
 * Structural changes (filter, edge, layout) are serialized so only one IPC
 * round-trip is in flight at a time.  If a new command arrives while one is
 * running, it replaces any previously queued command (latest-wins).  This
 * prevents race conditions where stale snapshot responses overwrite newer ones.
 *
 * Fire-and-forget commands (click, background-click) bypass the queue entirely
 * since they no longer replace the graph snapshot.
 */

import type { GraphSnapshot } from "../types";

export type CommandQueueListener = {
  onStart: () => void;
  onResult: (snapshot: GraphSnapshot) => void;
  onError: (err: unknown) => void;
  onEnd: () => void;
};

export function createCommandQueue(listener: CommandQueueListener) {
  let running = false;
  let pendingOp: (() => Promise<GraphSnapshot>) | null = null;
  let seqCounter = 0;

  async function drain() {
    if (running) return;
    if (!pendingOp) return;

    running = true;
    listener.onStart();

    while (pendingOp) {
      const op = pendingOp;
      pendingOp = null;
      const seq = ++seqCounter;
      try {
        const snapshot = await op();
        // Only apply if no newer op has been queued while we were awaiting.
        if (pendingOp === null) {
          listener.onResult(snapshot);
          if (import.meta.env.DEV) {
            console.log(`[SG queue] seq=${seq} applied (${snapshot.nodes.length} nodes, gen=${snapshot.graphGeneration})`);
          }
        } else if (import.meta.env.DEV) {
          console.log(`[SG queue] seq=${seq} superseded, draining next`);
        }
      } catch (err) {
        if (pendingOp === null) {
          listener.onError(err);
        }
        if (import.meta.env.DEV) {
          console.error(`[SG queue] seq=${seq} error:`, err);
        }
      }
    }

    running = false;
    listener.onEnd();
  }

  return {
    /** Enqueue a structural op.  Replaces any pending op (latest-wins). */
    enqueue(op: () => Promise<GraphSnapshot>) {
      pendingOp = op;
      void drain();
    },

    /** True when an IPC call is in flight. */
    get isRunning() {
      return running;
    },
  };
}
