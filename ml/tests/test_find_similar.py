"""Embedding similarity search."""

from __future__ import annotations

import numpy as np

from samplegraph.ml.constants import CLAP_MODEL_REGISTRY_ID, EMBEDDING_DIM
from tests.conftest import sample_factory


def test_find_similar_excludes_self_and_orders_by_cosine(db):
    db.ensure_model_registered(CLAP_MODEL_REGISTRY_ID, "test", EMBEDDING_DIM)
    for i in range(5):
        sid = db.upsert_sample(
            **sample_factory(
                splice_file_hash=f"sim_{i}",
                local_path=f"/tmp/sim_{i}.wav",
                filename=f"sim_{i}.wav",
            )
        )
        vec = np.zeros(EMBEDDING_DIM, dtype=np.float32)
        vec[i % EMBEDDING_DIM] = 1.0
        db.store_embedding(sid, CLAP_MODEL_REGISTRY_ID, vec)

    samples = db.get_all_samples()
    query_id = samples[0].id
    results = db.find_similar(query_id, CLAP_MODEL_REGISTRY_ID, k=3)
    assert len(results) == 3
    assert all(sid != query_id for sid, _ in results)
    scores = [s for _, s in results]
    assert scores == sorted(scores, reverse=True)


def test_pca_positions_stored(db):
    from samplegraph.ml.constants import CLAP_MODEL_REGISTRY_ID, EMBEDDING_DIM
    from samplegraph.ml.projection import compute_and_store_pca

    db.ensure_model_registered(CLAP_MODEL_REGISTRY_ID, "test", EMBEDDING_DIM)
    rng = np.random.default_rng(1)
    for i in range(6):
        sid = db.upsert_sample(
            **sample_factory(
                splice_file_hash=f"pca_{i}",
                local_path=f"/tmp/pca_{i}.wav",
                filename=f"pca_{i}.wav",
            )
        )
        vec = rng.standard_normal(EMBEDDING_DIM).astype(np.float32)
        db.store_embedding(sid, CLAP_MODEL_REGISTRY_ID, vec)
    compute_and_store_pca(db, CLAP_MODEL_REGISTRY_ID)
    pca = db.get_pca_positions(CLAP_MODEL_REGISTRY_ID)
    assert len(pca) == 6
