"""End-to-end ML pipeline on synthetic embeddings (no CLAP download)."""

from __future__ import annotations

import numpy as np

from samplegraph.ml.constants import CLAP_MODEL_REGISTRY_ID, EMBEDDING_DIM
from samplegraph.ml.dataset import PackStratifiedSplitter
from samplegraph.ml.evaluate import evaluate_heads
from samplegraph.ml.train import train_heads
from tests.conftest import sample_factory


def _seed_samples(db, n_packs: int = 5, per_pack: int = 10) -> list[int]:
    ids: list[int] = []
    tag_sets = [
        ["drums", "trap"],
        ["synth", "house"],
        ["guitar", "rock"],
        ["ambient", "pads"],
        ["vocals", "pop"],
    ]
    genres = ["trap", "house", "rock", "ambient", "pop"]
    for p in range(n_packs):
        for i in range(per_pack):
            sid = db.upsert_sample(
                **sample_factory(
                    splice_file_hash=f"h{p}_{i}",
                    local_path=f"/tmp/p{p}_{i}.wav",
                    filename=f"p{p}_{i}.wav",
                    pack_name=f"Pack {p}",
                    pack_genre=genres[p],
                    tags=tag_sets[p],
                )
            )
            ids.append(sid)
    return ids


def test_pack_stratified_split_no_pack_overlap(db):
    samples = db.get_all_samples()
    _seed_samples(db, n_packs=4, per_pack=8)
    samples = db.get_all_samples()
    split = PackStratifiedSplitter(seed=1, min_genre_for_both_splits=100).split(samples)
    train_packs = {s.pack_name for s in samples if s.id in split.train_ids}
    test_packs = {s.pack_name for s in samples if s.id in split.test_ids}
    assert train_packs.isdisjoint(test_packs)


def test_train_and_evaluate_synthetic(db, tmp_path, monkeypatch):
    monkeypatch.setenv("SAMPLEGRAPH_DATA_DIR", str(tmp_path))
    import samplegraph.ml.constants as mc

    heads_dir = tmp_path / "heads"
    metrics_dir = tmp_path / "metrics"
    split_path = heads_dir / "split.json"
    monkeypatch.setattr(mc, "HEADS_DIR", heads_dir)
    monkeypatch.setattr(mc, "METRICS_DIR", metrics_dir)
    monkeypatch.setattr(mc, "SPLIT_PATH", split_path)

    _seed_samples(db, n_packs=5, per_pack=10)
    db.ensure_model_registered(CLAP_MODEL_REGISTRY_ID, "test", EMBEDDING_DIM)
    rng = np.random.default_rng(0)
    for sample in db.get_all_samples():
        vec = rng.standard_normal(EMBEDDING_DIM).astype(np.float32)
        vec /= np.linalg.norm(vec) + 1e-8
        db.store_embedding(sample.id, CLAP_MODEL_REGISTRY_ID, vec)

    embeddings = db.get_all_embeddings(CLAP_MODEL_REGISTRY_ID)
    metrics = train_heads(
        db,
        embeddings,
        output_dir=heads_dir,
        split_path=split_path,
        epochs=1,
        max_per_pack=50,
        patience=1,
        batch_size=8,
    )
    assert metrics, "expected at least one trained head"

    for dim in metrics:
        assert (heads_dir / f"{dim}.pt").is_file()

    summary = evaluate_heads(
        db,
        embeddings,
        model_dir=heads_dir,
        output_dir=metrics_dir,
        split_path=split_path,
    )
    assert summary["dimensions"]
    assert (metrics_dir / "summary.json").is_file()
