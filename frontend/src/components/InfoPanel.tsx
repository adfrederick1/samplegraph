import { useEffect, useState } from "react";

import { TagInput } from "./TagInput";
import { bridge } from "../lib/bridge";
import { api } from "../lib/api";
import type { GraphNode } from "../types";


interface Props {
  node: GraphNode | null;
  onTagsSaved?: () => void;
  useBridge?: boolean;
}

export function InfoPanel({ node, onTagsSaved, useBridge = false }: Props) {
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
      if (useBridge) {
        await bridge.updateSampleTags(node.id, draftTags);
        const bpmNum = draftBpm.trim() ? Number(draftBpm) : null;
        if (draftKey !== (node.key || "") || bpmNum !== (node.bpm || null)) {
          await bridge.updateSampleFields(node.id, {
            audio_key: draftKey || null,
            bpm: bpmNum,
          });
        }
      } else {
        await api.updateSampleTags(node.id, draftTags);
        const bpmNum = draftBpm.trim() ? Number(draftBpm) : null;
        if (draftKey !== (node.key || "") || bpmNum !== (node.bpm || null)) {
          await api.updateSampleFields(node.id, {
            audio_key: draftKey || null,
            bpm: bpmNum,
          });
        }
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
    try {
      if (useBridge) {
        await bridge.undoEdit(node.id);
      } else {
        await api.undoSampleEdit(node.id);
      }
      onTagsSaved?.();
    } catch {
      /* ignore */
    }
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