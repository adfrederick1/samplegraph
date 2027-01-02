import { useEffect, useState } from "react";

import { bridge } from "../lib/bridge";
import { hierarchyLabelForTag } from "../lib/palette";
import type { GraphNode, HierarchyNodeRecord, SimilarNeighbor } from "../types";
import { SimilarSamplesList } from "./SimilarSamplesList";
import { TagInput } from "./TagInput";
import { WaveformDisplay } from "./WaveformDisplay";

interface Props {
  infoNode: GraphNode | null;
  selectedNode: GraphNode | null;
  selectedId: number | null;
  isLoading?: boolean;
  playingId: number | null;
  paused: boolean;
  playError: string | null;
  similarNeighbors: SimilarNeighbor[] | null;
  waveformPeaks: number[];
  playbackProgress: number;
  waveformTargetId: number | null;
  waveformCaption: string | null;
  similarHighlightId: number | null;
  hierarchyNodes?: HierarchyNodeRecord[];
  onTagsSaved?: () => void;
  onTogglePlay: () => void;
  onSimilarPlay: (id: number) => void;
  onSimilarGoTo: (id: number) => void;
}

export function SampleDetailPanel({
  infoNode,
  selectedNode,
  selectedId,
  isLoading,
  playingId,
  paused,
  playError,
  similarNeighbors,
  waveformPeaks,
  playbackProgress,
  waveformTargetId,
  waveformCaption,
  similarHighlightId,
  hierarchyNodes = [],
  onTagsSaved,
  onTogglePlay,
  onSimilarPlay,
  onSimilarGoTo,
}: Props) {
  const node = infoNode;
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
  const isSelected = isLoading || (selectedNode != null && selectedId === selectedNode.id);
  const isWaveformPlaying =
    !isLoading && waveformTargetId != null && playingId === waveformTargetId && !paused;

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await bridge.updateSampleTags(node.id, draftTags);
      const bpmNum = draftBpm.trim() ? Number(draftBpm) : null;
      if (draftKey !== (node.key || "") || bpmNum !== (node.bpm || null)) {
        await bridge.updateSampleFields(node.id, {
          audio_key: draftKey || null,
          bpm: bpmNum,
        });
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
      await bridge.undoEdit(node.id);
      onTagsSaved?.();
    } catch {
      /* ignore */
    }
  };

  return (
    <div className="panel panel-detail panel-info panel-info-wide">
      <h3>{node.name}</h3>
      {!editing ? (
        <>
          <div className="tags">
            {node.tags.map((t) => (
              <span key={t} className="tag">
                {hierarchyLabelForTag(t, hierarchyNodes)}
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
                {hierarchyLabelForTag(t, hierarchyNodes)}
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

      {isSelected && waveformTargetId != null ? (
        <>
          {waveformCaption ? <p className="hint similar-preview-caption">{waveformCaption}</p> : null}
          <WaveformDisplay
            peaks={waveformPeaks}
            progress={playbackProgress}
            isPlaying={isWaveformPlaying}
            onTogglePlay={onTogglePlay}
          />
        </>
      ) : null}

      {isSelected && playError ? (
        <p className="hint error-hint player-error-inline">{playError}</p>
      ) : null}

      {isSelected && (
        <SimilarSamplesList
          neighbors={similarNeighbors}
          highlightedId={similarHighlightId}
          playingId={playingId}
          paused={paused}
          onPlay={onSimilarPlay}
          onGoTo={onSimilarGoTo}
        />
      )}
    </div>
  );
}
