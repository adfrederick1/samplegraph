/** Pick the first suggestion that starts with the typed prefix (case-insensitive). */
export function topPrefixMatch(query: string, suggestions: string[]): string | null {
  const q = query.trim().toLowerCase();
  if (!q) return null;
  for (const s of suggestions) {
    if (s.toLowerCase().startsWith(q) && s.toLowerCase() !== q) {
      return s;
    }
  }
  return null;
}

export function ghostSuffix(query: string, completion: string | null): string {
  if (!completion) return "";
  const q = query;
  if (!completion.toLowerCase().startsWith(q.toLowerCase())) return "";
  return completion.slice(q.length);
}