export const FILTER_EXPANDED_KEY = "samplegraph-filter-expanded";

export function readFilterExpanded(storage: Pick<Storage, "getItem">): boolean {
  return storage.getItem(FILTER_EXPANDED_KEY) === "1";
}

export function writeFilterExpanded(
  storage: Pick<Storage, "setItem">,
  expanded: boolean,
): void {
  storage.setItem(FILTER_EXPANDED_KEY, expanded ? "1" : "0");
}