"""PCA storage on embeddings."""

from __future__ import annotations

import numpy as np

from samplegraph.ml.constants import CLAP_MODEL_REGISTRY_ID, EMBEDDING_DIM
from samplegraph.ml.projection import compute_and_store_pca
from tests.conftest import sample_factory


def test_compute_and_store_pca(db):
    db.ensure_model_registered(CLAP_MODEL_REGISTRY_ID, "test", EMBEDDING_DIM)
    rng = np.random.default_rng(0)
    for i in range(10):
        sid = db.upsert_sample(
            **sample_factory(
                splice_file_hash=f"pca_{i}",
                local_path=f"/tmp/pca_{i}.wav",
                filename=f"pca_{i}.wav",
            )
        )
        vec = rng.standard_normal(EMBEDDING_DIM).astype(np.float32)
        db.store_embedding(sid, CLAP_MODEL_REGISTRY_ID, vec)

    info = compute_and_store_pca(db, CLAP_MODEL_REGISTRY_ID)
    assert info["count"] == 10
    assert len(info["explained_variance"]) == 3
    positions = db.get_pca_positions(CLAP_MODEL_REGISTRY_ID)
    assert len(positions) == 10
    for coords in positions.values():
        assert len(coords) == 3
