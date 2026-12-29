"""Offline autotag evaluation CSV for nonsplice test samples."""

from __future__ import annotations

import csv
import sys
from pathlib import Path

import numpy as np
import torch

from samplegraph.config import REPO_ROOT
from samplegraph.ml.audio import load_audio
from samplegraph.ml.constants import CLAP_MODEL_REGISTRY_ID, HEADS_DIR, METRICS_DIR
from samplegraph.ml.embeddings import CLAPEncoder
from samplegraph.ml.evaluate import _load_head
from samplegraph.ml.ranking_eval import _leaf_ids_in_dimension
from samplegraph.tag_hierarchy import TagHierarchy

_AUDIO_SUFFIXES = {".wav", ".aif", ".aiff", ".mp3", ".flac"}


def _collect_audio_files(root: Path) -> list[tuple[Path, str]]:
    """Return (file_path, subdirectory relative to root) sorted."""
    out: list[tuple[Path, str]] = []
    for path in sorted(root.rglob("*")):
        if not path.is_file():
            continue
        if path.suffix.lower() not in _AUDIO_SUFFIXES:
            continue
        sub = str(path.parent.relative_to(root))
        if sub == ".":
            sub = ""
        out.append((path, sub))
    return out


def _is_ancestor(hierarchy: TagHierarchy, ancestor_id: str, node_id: str) -> bool:
    cur = node_id
    while cur:
        if cur == ancestor_id:
            return True
        parent = hierarchy.nodes.get(cur)
        if parent is None or parent.parent_id is None:
            break
        cur = parent.parent_id
    return False


def _top_labels(
    hierarchy: TagHierarchy,
    encoder,
    logits: np.ndarray,
    *,
    k: int,
    prefer_leaf: bool,
) -> list[str]:
    scores = logits.reshape(-1)
    order = np.argsort(-scores)
    leaf_ids = (
        _leaf_ids_in_dimension(hierarchy, encoder.dimension) if prefer_leaf else set()
    )
    chosen: list[str] = []
    chosen_ids: list[str] = []
    for idx in order:
        if len(chosen) >= k:
            break
        cid = encoder.classes_[int(idx)]
        if any(_is_ancestor(hierarchy, a, cid) for a in chosen_ids):
            continue
        if prefer_leaf and leaf_ids and cid not in leaf_ids:
            continue
        label = encoder.class_labels_[int(idx)]
        chosen.append(label)
        chosen_ids.append(cid)

    if prefer_leaf and len(chosen) < k:
        for idx in order:
            if len(chosen) >= k:
                break
            cid = encoder.classes_[int(idx)]
            if cid in chosen_ids:
                continue
            if any(_is_ancestor(hierarchy, a, cid) for a in chosen_ids):
                continue
            label = encoder.class_labels_[int(idx)]
            chosen.append(label)
            chosen_ids.append(cid)
    return chosen


def _device() -> str:
    if torch.cuda.is_available():
        return "cuda"
    if torch.backends.mps.is_available():
        return "mps"
    return "cpu"


def run_autotag_eval(
    samples_root: Path | None = None,
    output_csv: Path | None = None,
) -> Path:
    root = samples_root or (REPO_ROOT / "nonsplice_samples_test")
    out_path = output_csv or (METRICS_DIR / "autotag_eval.csv")
    out_path.parent.mkdir(parents=True, exist_ok=True)

    files = _collect_audio_files(root)
    if not files:
        raise FileNotFoundError(f"No audio files under {root}")

    hierarchy = TagHierarchy.from_seed()
    device = _device()
    encoder = CLAPEncoder()

    heads: dict[str, tuple[torch.nn.Module, object]] = {}
    for ckpt in sorted(HEADS_DIR.glob("*.pt")):
        dimension = ckpt.stem
        head, enc = _load_head(ckpt, hierarchy, device)
        heads[dimension] = (head, enc)

    batch_size = 16
    rows_out: list[dict[str, str]] = []
    wave_batch: list[torch.Tensor] = []
    meta_batch: list[tuple[str, str]] = []

    def flush_batch() -> None:
        nonlocal wave_batch, meta_batch
        if not wave_batch:
            return
        emb = encoder.encode_audio_batch(wave_batch)
        x = torch.from_numpy(emb).float().to(device)
        file_meta = list(meta_batch)
        wave_batch = []
        meta_batch = []

        preds: dict[str, list[str] | str] = {}
        for dim, (head, enc) in heads.items():
            with torch.no_grad():
                logits = head(x).cpu().numpy()
            if dim in ("genre", "instrument"):
                dim_preds: list[list[str]] = []
                for i in range(logits.shape[0]):
                    dim_preds.append(
                        _top_labels(
                            hierarchy,
                            enc,
                            logits[i],
                            k=3,
                            prefer_leaf=True,
                        )
                    )
                preds[dim] = dim_preds
            else:
                singles: list[str] = []
                for i in range(logits.shape[0]):
                    top = _top_labels(hierarchy, enc, logits[i], k=1, prefer_leaf=True)
                    singles.append(top[0] if top else "")
                preds[dim] = singles

        for i, (filename, subdir) in enumerate(file_meta):
            row: dict[str, str] = {
                "filename": filename,
                "subdirectory": subdir,
            }
            for dim in ("genre", "instrument"):
                labels = preds.get(dim)
                if isinstance(labels, list) and labels and isinstance(labels[0], list):
                    for j in range(3):
                        vals = labels[i]
                        row[f"{dim}_{j + 1}"] = vals[j] if j < len(vals) else ""
            for dim in ("role", "fx", "character"):
                singles = preds.get(dim)
                if isinstance(singles, list) and i < len(singles):
                    row[dim] = singles[i] if isinstance(singles[i], str) else ""
                else:
                    row[dim] = ""
            rows_out.append(row)

    for path, subdir in files:
        wav = load_audio(path)
        if wav is None:
            continue
        wave_batch.append(wav)
        meta_batch.append((path.name, subdir))
        if len(wave_batch) >= batch_size:
            flush_batch()
    flush_batch()

    fieldnames = [
        "filename",
        "subdirectory",
        "genre_1",
        "genre_2",
        "genre_3",
        "instrument_1",
        "instrument_2",
        "instrument_3",
        "role",
        "fx",
        "character",
    ]
    with out_path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows_out)
    return out_path


def main() -> int:
    try:
        path = run_autotag_eval()
    except FileNotFoundError as exc:
        print(str(exc), file=sys.stderr)
        return 1
    print(f"Wrote {path} ({path.stat().st_size} bytes)", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())