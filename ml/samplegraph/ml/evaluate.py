"""Evaluate trained classifier heads on the held-out test split."""

from __future__ import annotations

import json
import logging
import sys
from pathlib import Path
from typing import Any

import numpy as np
import torch
from sklearn.metrics import classification_report, f1_score

from samplegraph.config import SAMPLEGRAPH_DB_PATH
from samplegraph.database import Database
from samplegraph.ml.constants import (
    CLAP_MODEL_REGISTRY_ID,
    HEADS_DIR,
    METRICS_DIR,
    PREDICTION_THRESHOLD,
    SPLIT_PATH,
)
from samplegraph.ml.dataset import HierarchicalLabelEncoder, load_split
from samplegraph.ml.heads import build_head
from samplegraph.tag_hierarchy import TagHierarchy

logger = logging.getLogger(__name__)


def _load_head(
    path: Path, hierarchy: TagHierarchy, device: str
) -> tuple[torch.nn.Module, HierarchicalLabelEncoder]:
    payload = torch.load(path, map_location=device, weights_only=False)
    encoder = HierarchicalLabelEncoder.from_dict(payload["label_encoder"], hierarchy)
    head = build_head(encoder)
    head.load_state_dict(payload["state_dict"])
    head.eval()
    head.to(device)
    return head, encoder


def evaluate_heads(
    db: Database,
    embeddings: dict[int, np.ndarray],
    hierarchy: TagHierarchy | None = None,
    *,
    model_dir: Path = HEADS_DIR,
    output_dir: Path = METRICS_DIR,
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
    output_dir.mkdir(parents=True, exist_ok=True)

    summary: dict[str, Any] = {
        "test_sample_count": len(split.test_ids),
        "train_sample_count": len(split.train_ids),
        "within_pack_split_packs": split.within_pack_split_packs,
        "dimensions": {},
    }

    test_with_emb = [sid for sid in split.test_ids if sid in embeddings]

    for ckpt in sorted(model_dir.glob("*.pt")):
        dimension = ckpt.stem
        head, encoder = _load_head(ckpt, hierarchy, device)

        labeled = [
            sid
            for sid in test_with_emb
            if encoder.transform_sample(canonical.get(sid, [])).sum() > 0
        ]
        if not labeled:
            continue

        x = torch.from_numpy(np.stack([embeddings[sid] for sid in labeled])).float().to(device)
        y_true = encoder.transform_many(labeled, canonical)
        with torch.no_grad():
            probs = torch.sigmoid(head(x)).cpu().numpy()
        y_pred = (probs >= PREDICTION_THRESHOLD).astype(np.int32)

        report = classification_report(
            y_true,
            y_pred,
            target_names=encoder.class_labels_,
            zero_division=0,
            output_dict=True,
        )
        macro_f1 = float(f1_score(y_true, y_pred, average="macro", zero_division=0))

        report_path = output_dir / f"{dimension}.json"
        report_path.write_text(json.dumps(report, indent=2), encoding="utf-8")

        summary["dimensions"][dimension] = {
            "macro_f1": macro_f1,
            "test_samples": len(labeled),
            "num_classes": len(encoder.classes_),
            "report_path": str(report_path),
        }

        print(f"\n=== {dimension.title()} Head ({len(encoder.classes_)} classes) ===")
        print(
            classification_report(
                y_true,
                y_pred,
                target_names=encoder.class_labels_,
                zero_division=0,
            )
        )
        print(f"macro F1: {macro_f1:.3f}")

    summary_path = output_dir / "summary.json"
    summary_path.write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(f"\nSummary written to {summary_path}")
    return summary


def main() -> int:
    logging.basicConfig(level=logging.INFO)
    db = Database(SAMPLEGRAPH_DB_PATH)
    db.create_tables()
    embeddings = db.get_all_embeddings(CLAP_MODEL_REGISTRY_ID)
    if not embeddings:
        print("No embeddings found. Run: make embed && make train", file=sys.stderr)
        return 1
    if not SPLIT_PATH.is_file():
        print("No split file. Run: make train first", file=sys.stderr)
        return 1
    evaluate_heads(db, embeddings)
    return 0


if __name__ == "__main__":
    sys.exit(main())
