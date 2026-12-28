"""Sample list, graph, and audio routes."""

from __future__ import annotations

import mimetypes
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import FileResponse
from pydantic import BaseModel

from samplegraph.database import Database
from samplegraph.graph import GraphService
from samplegraph.routes.deps import get_db

router = APIRouter()
graph_service = GraphService()


@router.get("/samples")
def list_samples(db: Annotated[Database, Depends(get_db)]) -> list[dict]:
    return [s.to_dict() for s in db.get_all_samples()]


@router.get("/graph")
def get_graph(
    db: Annotated[Database, Depends(get_db)],
    edges: str = Query(default="genre,key", description="Comma-separated edge types"),
) -> dict:
    edge_types = [e.strip().lower() for e in edges.split(",") if e.strip()]
    samples = db.get_all_samples()
    payload = graph_service.build_graph(samples, edge_types)
    canonical = db.get_canonical_tags_by_sample()
    for node in payload["nodes"]:
        node["canonicalTags"] = canonical.get(int(node["id"]), [])
    return payload


@router.get("/audio/{sample_id}")
def stream_audio(db: Annotated[Database, Depends(get_db)], sample_id: int):
    sample = db.get_sample_by_id(sample_id)
    if sample is None:
        raise HTTPException(status_code=404, detail="Sample not found")
    path = Path(sample.local_path)
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Audio file not on disk")
    media_type, _ = mimetypes.guess_type(str(path))
    return FileResponse(path, media_type=media_type or "audio/wav")


class TagsUpdateBody(BaseModel):
    tags: list[str]


class SampleFieldsBody(BaseModel):
    audio_key: str | None = None
    bpm: int | None = None


@router.put("/samples/{sample_id}/tags")
def update_sample_tags(
    db: Annotated[Database, Depends(get_db)],
    sample_id: int,
    body: TagsUpdateBody,
) -> dict:
    updated = db.update_sample_tags(sample_id, body.tags)
    if updated is None:
        raise HTTPException(status_code=404, detail="Sample not found")
    db.rebuild_unmapped_tags()
    return updated.to_dict()


@router.put("/samples/{sample_id}")
def update_sample(
    db: Annotated[Database, Depends(get_db)],
    sample_id: int,
    body: SampleFieldsBody,
) -> dict:
    updated = db.update_sample_fields(
        sample_id,
        audio_key=body.audio_key,
        bpm=body.bpm,
    )
    if updated is None:
        raise HTTPException(status_code=404, detail="Sample not found")
    return updated.to_dict()


@router.post("/samples/{sample_id}/undo")
def undo_sample_edit(db: Annotated[Database, Depends(get_db)], sample_id: int) -> dict:
    updated = db.undo_last_edit(sample_id)
    if updated is None:
        raise HTTPException(status_code=404, detail="Sample not found")
    db.rebuild_unmapped_tags()
    return updated.to_dict()


@router.get("/samples/canonical-tags")
def canonical_tags_map(db: Annotated[Database, Depends(get_db)]) -> dict[str, list[str]]:
    raw = db.get_canonical_tags_by_sample()
    return {str(k): v for k, v in raw.items()}
