"""ML: similarity search, embedding status, PCA projection."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query

from samplegraph.database import Database
from samplegraph.ml.constants import CLAP_MODEL_REGISTRY_ID
from samplegraph.routes.deps import get_db

router = APIRouter(tags=["ml"])
DEFAULT_MODEL = CLAP_MODEL_REGISTRY_ID


@router.get("/embed/status")
def embed_status(db: Annotated[Database, Depends(get_db)]) -> dict:
    return {
        "total": db.count_samples(),
        "embedded": db.count_embeddings(DEFAULT_MODEL),
        "model_id": DEFAULT_MODEL,
    }


@router.get("/similar/{sample_id}")
def similar_samples(
    db: Annotated[Database, Depends(get_db)],
    sample_id: int,
    k: int = Query(default=5, ge=1, le=20),
    model_id: str = Query(default=DEFAULT_MODEL),
) -> list[dict]:
    sample = db.get_sample_by_id(sample_id)
    if sample is None:
        raise HTTPException(status_code=404, detail="Sample not found")
    neighbors = db.find_similar(sample_id, model_id, k=k)
    out: list[dict] = []
    for nid, score in neighbors:
        row = db.get_sample_by_id(nid)
        if row is None:
            continue
        name = row.filename or row.local_path.rsplit("/", 1)[-1]
        out.append(
            {
                "id": nid,
                "name": name,
                "score": score,
                "genre": row.pack_genre or "unknown",
                "path": row.local_path,
            }
        )
    return out


@router.get("/projection")
def projection(
    db: Annotated[Database, Depends(get_db)],
    model_id: str = Query(default=DEFAULT_MODEL),
) -> dict:
    positions = db.get_pca_positions(model_id)
    if not positions:
        raise HTTPException(
            status_code=404,
            detail="PCA positions not computed; run embed to refresh",
        )
    explained = db.get_pca_explained_variance(model_id) or []
    return {
        "positions": {str(sid): [x, y, z] for sid, (x, y, z) in positions.items()},
        "explained_variance": explained,
        "model_id": model_id,
    }