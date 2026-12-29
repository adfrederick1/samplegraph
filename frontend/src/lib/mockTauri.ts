export function isMockTauri(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (window.location.search.includes("mock-tauri=1")) return true;
    return localStorage.getItem("samplegraph:mock-tauri") === "1";
  } catch {
    return false;
  }
}