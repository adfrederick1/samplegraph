import { isMockTauri } from "./mockTauri";

export function isTauri(): boolean {
  if (typeof window === "undefined") return false;
  if ("__TAURI_INTERNALS__" in window) return true;
  return isMockTauri();
}

export function usesHttpSidecar(): boolean {
  return isMockTauri();
}