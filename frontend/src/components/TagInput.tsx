import { useEffect, useMemo, useRef, useState } from "react";

import { bridge } from "../lib/bridge";
import { api } from "../lib/api";
import { isTauri } from "../lib/tauri";
import { ghostSuffix, topPrefixMatch } from "../lib/tagAutocomplete";


interface Props {
  onAdd: (tag: string) => void;
  existing: Set<string>;
}

export function TagInput({ onAdd, existing }: Props) {
  const [value, setValue] = useState("");
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const debounceRef = useRef<number | null>(null);

  useEffect(() => {
    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    if (!value.trim()) {
      setSuggestions([]);
      return;
    }
    debounceRef.current = window.setTimeout(() => {
      const load = isTauri()
        ? bridge.tagAutocomplete(value, 8)
        : api.tagAutocomplete(value, 8);
      void load.then((list) => setSuggestions(list)).catch(() => setSuggestions([]));
    }, 200);
    return () => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
    };
  }, [value]);

  const ghost = useMemo(() => {
    const match = topPrefixMatch(value, suggestions);
    return ghostSuffix(value, match);
  }, [value, suggestions]);

  const commit = (raw: string) => {
    const tag = raw.trim().toLowerCase();
    if (!tag || existing.has(tag)) return;
    onAdd(tag);
    setValue("");
    setSuggestions([]);
  };

  return (
    <div className="tag-input-wrap">
      <div className="tag-input-ghost-field">
        <span className="tag-input-mirror" aria-hidden>
          {value}
          <span className="tag-ghost">{ghost}</span>
        </span>
        <input
          type="text"
          className="tag-input-real"
          value={value}
          placeholder="Add tag..."
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Tab" && ghost) {
              e.preventDefault();
              setValue(value + ghost);
            } else if (e.key === "Enter") {
              e.preventDefault();
              commit(value);
            } else if (e.key === "Escape") {
              setSuggestions([]);
            }
          }}
        />
      </div>
      {suggestions.length > 0 && value && (
        <ul className="tag-suggest-list">
          {suggestions.map((s) => (
            <li key={s}>
              <button type="button" onClick={() => commit(s)}>
                {s}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}