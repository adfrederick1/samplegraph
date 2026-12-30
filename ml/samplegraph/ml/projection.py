"""PCA projection of CLAP embeddings into 3D layout coordinates."""

from __future__ import annotations

from typing import Any

import numpy as np
from sklearn.decomposition import PCA

import json

from samplegraph.database import Database

PCA_SCENE_SCALE = 400.0
PCA_METADATA_KEY = "pca_transform"


def compute_and_store_pca(db: Database, model_id: str) -> dict[str, Any]:
    """Fit PCA on all embeddings for model_id and persist x/y/z on each row."""
    embeddings = db.get_all_embeddings(model_id)
    if len(embeddings) < 3:
        return {"count": len(embeddings), "explained_variance": []}

    ids = sorted(embeddings.keys())
    matrix = np.stack([embeddings[sid] for sid in ids], axis=0).astype(np.float64)
    pca = PCA(n_components=3)
    coords = pca.fit_transform(matrix)
    max_abs = float(np.max(np.abs(coords))) or 1.0
    scale = PCA_SCENE_SCALE / max_abs
    coords = coords * scale

    positions = {
        sid: (float(coords[i, 0]), float(coords[i, 1]), float(coords[i, 2]))
        for i, sid in enumerate(ids)
    }
    db.store_pca_positions(model_id, positions)
    ratios = [float(x) for x in pca.explained_variance_ratio_.tolist()]
    db.set_pca_explained_variance(model_id, ratios)

    transform = {
        "components": pca.components_.tolist(),
        "mean": pca.mean_.tolist(),
        "sample_count_at_fit": len(ids),
        "scene_scale": scale,
    }
    db.set_app_metadata(PCA_METADATA_KEY, json.dumps(transform))

    return {
        "count": len(ids),
        "explained_variance": ratios,
    }
