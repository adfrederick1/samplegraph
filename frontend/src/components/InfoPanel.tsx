import { useEffect, useState } from "react";

import { TagInput } from "./TagInput";
import type { GraphNode } from "../types";

import "./panels.css";

interface Props {
  node: GraphNode | null;
  onTagsSaved?: () => void;
}

export function InfoPanel({ node, onTagsSaved }: Props) {
  const [editing, setEditing] = useState(false);
  const [draftTags, setDraftTags] = useState<string[]>([]);
  const [draftKey, setDraftKey] = useState("");
  const [draftBpm, setDraftBpm] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!node) return;
    setDraftTags([...node.tags]);
    setDraftKey(node.key || "");
    setDraftBpm(node.bpm > 0 ? String(node.bpm) : "");
    setEditing(false);
    setError(null);
  }, [node?.id, node?.tags, node?.key, node?.bpm]);

  if (!node) {
    return null;
  }

  const bpm = node.bpm > 0 ? `${node.bpm} BPM  |  ` : "";

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const tagRes = await fetch(`/api/samples/${node.id}/tags`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tags: draftTags }),
      });
      if (!tagRes.ok) throw new Error("Failed to save tags");
      const bpmNum = draftBpm.trim() ? Number(draftBpm) : null;
      if (draftKey !== (node.key || "") || bpmNum !== (node.bpm || null)) {
        const metaRes = await fetch(`/api/samples/${node.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            audio_key: draftKey || null,
            bpm: bpmNum,
          }),
        });
        if (!metaRes.ok) throw new Error("Failed to save metadata");
      }
      setEditing(false);
      onTagsSaved?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const undo = async () => {
    const res = await fetch(`/api/samples/${node.id}/undo`, { method: "POST" });
    if (res.ok) onTagsSaved?.();
  };

  return (
    <div className="panel panel-info panel-info-wide">
      <h3>{node.name}</h3>
      {!editing ? (
        <>
          <div className="tags">
            {node.tags.map((t) => (
              <span key={t} className="tag">
                {t}
              </span>
            ))}
          </div>
          <p className="meta">
            {node.genre}  |  {(node.key || "no key").toUpperCase()}  |  {node.type}  |  {bpm}
            {node.pack}
          </p>
          <button type="button" className="info-edit-btn" onClick={() => setEditing(true)}>
            Edit
          </button>
        </>
      ) : (
        <>
          <div className="tags tags-editable">
            {draftTags.map((t) => (
              <span key={t} className="tag">
                {t}
                <button
                  type="button"
                  className="chip-remove"
                  onClick={() => setDraftTags((tags) => tags.filter((x) => x !== t))}
                >
                  x
                </button>
              </span>
            ))}
          </div>
          <TagInput
            existing={new Set(draftTags)}
            onAdd={(tag) => setDraftTags((tags) => [...tags, tag])}
          />
          <div className="meta-edit-row">
            <label>
              Key
              <input value={draftKey} onChange={(e) => setDraftKey(e.target.value)} />
            </label>
            <label>
              BPM
              <input value={draftBpm} onChange={(e) => setDraftBpm(e.target.value)} />
            </label>
          </div>
          {error && <p className="hint error-hint">{error}</p>}
          <div className="btn-row">
            <button type="button" disabled={saving} onClick={() => void save()}>
              Save
            </button>
            <button type="button" onClick={() => void undo()}>
              Undo
            </button>
            <button type="button" onClick={() => setEditing(false)}>
              Cancel
            </button>
          </div>
        </>
      )}
    </div>
  );
}