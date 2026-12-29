"""Train per-dimension classifier heads on CLAP embeddings."""

from __future__ import annotations

import logging
import random
import sys
from pathlib import Path

import numpy as np
import torch
from torch import nn
from torch.utils.data import DataLoader, TensorDataset

from samplegraph.config import SAMPLEGRAPH_DB_PATH
from samplegraph.database import Database
from samplegraph.ml.constants import (
    CLAP_MODEL_REGISTRY_ID,
    DEFAULT_EPOCHS,
    DIMENSIONS,
    HEADS_DIR,
    MAX_PER_PACK_PER_EPOCH,
    SPLIT_PATH,
    SPLIT_SEED,
)
from samplegraph.ml.dataset import (
    HierarchicalLabelEncoder,
    PackStratifiedSplitter,
    load_split,
    save_split,
    subsample_train_ids_by_pack,
)
from samplegraph.ml.heads import build_head
from samplegraph.tag_hierarchy import TagHierarchy

logger = logging.getLogger(__name__)


def _samples_by_id(samples: list) -> dict[int, object]:
    return {s.id: s for s in samples}


def _make_loader(
    sample_ids: list[int],
    embeddings: dict[int, np.ndarray],
    labels: np.ndarray,
    batch_size: int,
    shuffle: bool,
) -> DataLoader:
    x = torch.from_numpy(np.stack([embeddings[sid] for sid in sample_ids])).float()
    y = torch.from_numpy(labels).float()
    ds = TensorDataset(x, y)
    return DataLoader(ds, batch_size=batch_size, shuffle=shuffle)


def _train_one_head(
    head: nn.Module,
    train_loader: DataLoader,
    val_loader: DataLoader,
    class_weights: np.ndarray,
    *,
    epochs: int,
    lr: float,
    patience: int,
    device: str,
) -> nn.Module:
    head = head.to(device)
    weight = torch.from_numpy(class_weights).to(device)
    loss_fn = nn.BCEWithLogitsLoss(pos_weight=weight)
    optimizer = torch.optim.Adam(head.parameters(), lr=lr, weight_decay=1e-4)

    best_state = None
    best_val = float("inf")
    stale = 0

    for _epoch in range(epochs):
        head.train()
        for xb, yb in train_loader:
            xb, yb = xb.to(device), yb.to(device)
            optimizer.zero_grad()
            logits = head(xb)
            loss = loss_fn(logits, yb)
            loss.backward()
            optimizer.step()

        head.eval()
        val_loss = 0.0
        n_batches = 0
        with torch.no_grad():
            for xb, yb in val_loader:
                xb, yb = xb.to(device), yb.to(device)
                val_loss += loss_fn(head(xb), yb).item()
                n_batches += 1
        val_loss = val_loss / max(n_batches, 1)

        if val_loss < best_val:
            best_val = val_loss
            best_state = {k: v.cpu().clone() for k, v in head.state_dict().items()}
            stale = 0
        else:
            stale += 1
            if stale >= patience:
                break

    if best_state is not None:
        head.load_state_dict(best_state)
    return head


def train_heads(
    db: Database,
    embeddings: dict[int, np.ndarray],
    hierarchy: TagHierarchy | None = None,
    *,
    output_dir: Path = HEADS_DIR,
    split_path: Path = SPLIT_PATH,
    epochs: int = DEFAULT_EPOCHS,
    max_per_pack: int = MAX_PER_PACK_PER_EPOCH,
    batch_size: int = 64,
    lr: float = 1e-3,
    patience: int = 5,
    seed: int = SPLIT_SEED,
) -> dict[str, dict]:
    hierarchy = hierarchy or TagHierarchy.from_seed()
    samples = db.get_all_samples()
    samples_map = _samples_by_id(samples)
    canonical = db.get_canonical_tags_by_sample()

    if split_path.is_file():
        split = load_split(split_path)
    else:
        split = PackStratifiedSplitter(seed=seed).split(samples)
        save_split(split, split_path)

    if torch.cuda.is_available():
        device = "cuda"
    elif torch.backends.mps.is_available():
        device = "mps"
    else:
        device = "cpu"
    rng = random.Random(seed)
    metrics: dict[str, dict] = {}
    output_dir.mkdir(parents=True, exist_ok=True)

    for dimension in DIMENSIONS:
        encoder = HierarchicalLabelEncoder(hierarchy, dimension, canonical)
        if not encoder.classes_:
            logger.warning("skip dimension %s: no classes", dimension)
            continue

        train_pool = [
            sid
            for sid in split.train_ids
            if sid in embeddings and encoder.transform_sample(canonical.get(sid, [])).sum() > 0
        ]
        val_pool = [
            sid
            for sid in split.val_ids
            if sid in embeddings and encoder.transform_sample(canonical.get(sid, [])).sum() > 0
        ]
        if not train_pool or not val_pool:
            logger.warning("skip dimension %s: insufficient train/val", dimension)
            continue

        train_epoch_ids = subsample_train_ids_by_pack(
            train_pool, samples_map, max_per_pack, rng
        )
        y_train = encoder.transform_many(train_epoch_ids, canonical)
        y_val = encoder.transform_many(val_pool, canonical)

        train_loader = _make_loader(
            train_epoch_ids, embeddings, y_train, batch_size, shuffle=True
        )
        val_loader = _make_loader(val_pool, embeddings, y_val, batch_size, shuffle=False)

        head = build_head(encoder)
        head = _train_one_head(
            head,
            train_loader,
            val_loader,
            encoder.class_weights_,
            epochs=epochs,
            lr=lr,
            patience=patience,
            device=device,
        )

        ckpt_path = output_dir / f"{dimension}.pt"
        torch.save(
            {
                "state_dict": head.state_dict(),
                "label_encoder": encoder.to_dict(),
                "dimension": dimension,
            },
            ckpt_path,
        )
        metrics[dimension] = {
            "classes": len(encoder.classes_),
            "train_samples": len(train_epoch_ids),
            "val_samples": len(val_pool),
            "checkpoint": str(ckpt_path),
        }
        logger.info(
            "trained %s head: %d classes, train=%d val=%d",
            dimension,
            len(encoder.classes_),
            len(train_epoch_ids),
            len(val_pool),
        )

    return metrics


def main() -> int:
    logging.basicConfig(level=logging.INFO)
    db = Database(SAMPLEGRAPH_DB_PATH)
    db.create_tables()
    embeddings = db.get_all_embeddings(CLAP_MODEL_REGISTRY_ID)
    if not embeddings:
        print("No embeddings found. Run: make embed", file=sys.stderr)
        return 1
    if db.count_samples() != len(embeddings):
        print(
            f"Warning: {db.count_samples()} samples but {len(embeddings)} embeddings.",
            file=sys.stderr,
        )
    metrics = train_heads(db, embeddings)
    for dim, info in metrics.items():
        print(f"{dim}: {info}")
    from samplegraph.ml.projection import compute_and_store_pca

    compute_and_store_pca(db, CLAP_MODEL_REGISTRY_ID)
    return 0


if __name__ == "__main__":
    sys.exit(main())