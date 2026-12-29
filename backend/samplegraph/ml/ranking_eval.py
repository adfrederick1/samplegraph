"""Top-k ranking metrics for multilabel heads (fuzzy recommendation quality)."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

import numpy as np
import torch

from samplegraph.config import SAMPLEGRAPH_DB_PATH
from samplegraph.database import Database
from samplegraph.ml.constants import CLAP_MODEL_REGISTRY_ID, HEADS_DIR, METRICS_DIR, SPLIT_PATH
from samplegraph.ml.dataset import load_split
from samplegraph.ml.evaluate import _load_head
from samplegraph.tag_hierarchy import TagHierarchy


def _leaf_ids_in_dimension(hierarchy: TagHierarchy, dimension: str) -> set[str]:
    has_child: set[str] = set()
    for node in hierarchy.nodes.values():
        if node.parent_id:
            parent = hierarchy.nodes.get(node.parent_id)
            if parent and parent.dimension == dimension:
                has_child.add(node.parent_id)
    return {
        nid
        for nid, node in hierarchy.nodes.items()
        if node.dimension == dimension and nid not in has_child
    }


def _true_indices(vec: np.ndarray) -> set[int]:
    return {int(i) for i in np.flatnonzero(vec > 0)}


def _top_k_indices(scores: np.ndarray, k: int) -> set[int]:
    k = min(k, scores.shape[0])
    if k <= 0:
        return set()
    return set(np.argpartition(-scores, kth=k - 1)[:k].tolist())


def compute_topk_metrics(
    probs: np.ndarray,
    y_true: np.ndarray,
    *,
    k_values: tuple[int, ...] = (1, 3, 5),
    leaf_mask: np.ndarray | None = None,
) -> dict[str, Any]:
    """
    probs, y_true: (n_samples, n_classes).

    sample_hit@k: fraction of samples where at least one true class is in top-k.
    label_recall@k: fraction of true (sample, class) pairs recovered in top-k.
    leaf_*: same but only counting true leaf labels (when leaf_mask provided).
    """
    n = y_true.shape[0]
    out: dict[str, Any] = {"n_samples": n, "k": list(k_values)}

    for k in k_values:
        sample_hits = 0
        label_hits = 0
        label_total = 0
        leaf_sample_hits = 0
        leaf_label_hits = 0
        leaf_label_total = 0

        for i in range(n):
            topk = _top_k_indices(probs[i], k)
            true_all = _true_indices(y_true[i])
            if true_all & topk:
                sample_hits += 1
            for t in true_all:
                label_total += 1
                if t in topk:
                    label_hits += 1

            if leaf_mask is not None:
                true_leaf = {t for t in true_all if leaf_mask[t] > 0}
                if true_leaf and true_leaf & topk:
                    leaf_sample_hits += 1
                for t in true_leaf:
                    leaf_label_total += 1
                    if t in topk:
                        leaf_label_hits += 1

        out[f"sample_hit_at_{k}"] = sample_hits / n if n else 0.0
        out[f"label_recall_at_{k}"] = label_hits / label_total if label_total else 0.0
        if leaf_mask is not None:
            out[f"leaf_sample_hit_at_{k}"] = (
                leaf_sample_hits / n if n else 0.0
            )
            out[f"leaf_label_recall_at_{k}"] = (
                leaf_label_hits / leaf_label_total if leaf_label_total else 0.0
            )

    return out


def evaluate_dimension_ranking(
    db: Database,
    embeddings: dict[int, np.ndarray],
    dimension: str,
    *,
    hierarchy: TagHierarchy | None = None,
    model_dir: Path = HEADS_DIR,
    split_path: Path = SPLIT_PATH,
) -> dict[str, Any]:
    hierarchy = hierarchy or TagHierarchy.from_seed()
    canonical = db.get_canonical_tags_by_sample()
    split = load_split(split_path)
    if torch.cuda.is_available():
        device = "cuda"
    elif torch.backends.mps.is_available():
        device = "mps"
    else:
        device = "cpu"

    ckpt = model_dir / f"{dimension}.pt"
    if not ckpt.is_file():
        raise FileNotFoundError(ckpt)

    head, encoder = _load_head(ckpt, hierarchy, device)
    test_ids = [sid for sid in split.test_ids if sid in embeddings]
    labeled = [
        sid
        for sid in test_ids
        if encoder.transform_sample(canonical.get(sid, [])).sum() > 0
    ]

    x = torch.from_numpy(np.stack([embeddings[sid] for sid in labeled])).float().to(device)
    y_true = encoder.transform_many(labeled, canonical)
    with torch.no_grad():
        probs = torch.sigmoid(head(x)).cpu().numpy()

    leaf_ids = _leaf_ids_in_dimension(hierarchy, encoder.dimension)
    leaf_mask = np.array(
        [1.0 if cid in leaf_ids else 0.0 for cid in encoder.classes_],
        dtype=np.float32,
    )

    metrics = compute_topk_metrics(probs, y_true, leaf_mask=leaf_mask)
    metrics["dimension"] = dimension
    metrics["n_labeled_test"] = len(labeled)
    metrics["n_classes"] = len(encoder.classes_)
    return metrics


def main() -> int:
    db = Database(SAMPLEGRAPH_DB_PATH)
    db.create_tables()
    embeddings = db.get_all_embeddings(CLAP_MODEL_REGISTRY_ID)
    if not embeddings:
        print("No embeddings in DB", file=sys.stderr)
        return 1

    METRICS_DIR.mkdir(parents=True, exist_ok=True)
    for dim in ("genre", "instrument", "role", "fx", "character"):
        ckpt = HEADS_DIR / f"{dim}.pt"
        if not ckpt.is_file():
            continue
        m = evaluate_dimension_ranking(db, embeddings, dim)
        path = METRICS_DIR / f"{dim}_ranking.json"
        path.write_text(json.dumps(m, indent=2), encoding="utf-8")

        print(f"\n=== {dim.title()} top-k (test split, {m['n_labeled_test']} samples) ===")
        for k in (1, 3, 5):
            print(
                f"  @{k}  sample any-true-hit: {100 * m[f'sample_hit_at_{k}']:.1f}%"
                f"  |  label recall: {100 * m[f'label_recall_at_{k}']:.1f}%"
                f"  |  leaf sample hit: {100 * m[f'leaf_sample_hit_at_{k}']:.1f}%"
                f"  |  leaf label recall: {100 * m[f'leaf_label_recall_at_{k}']:.1f}%"
            )
        print(f"  (saved {path})")

    return 0


if __name__ == "__main__":
    sys.exit(main())