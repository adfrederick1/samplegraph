"""HTTP API routes."""

from __future__ import annotations

import mimetypes
from pathlib import Path

from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.responses import FileResponse

from samplegraph.database import Database
from samplegraph.graph import GraphService
from samplegraph.ingest import IngestService

router = APIRouter(prefix="/api")
graph_service = GraphService()


def _get_db(request: Request) -> Database:
    db = getattr(request.app.state, "db", None)
    if db is None:
        raise HTTPException(status_code=503, detail="Database not initialized")
    return db


@router.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@router.get("/samples")
def list_samples(request: Request) -> list[dict]:
    db = _get_db(request)
    return [s.to_dict() for s in db.get_all_samples()]


@router.get("/graph")
def get_graph(
    request: Request,
    edges: str = Query(default="genre,key", description="Comma-separated edge types"),
) -> dict:
    db = _get_db(request)
    edge_types = [e.strip().lower() for e in edges.split(",") if e.strip()]
    samples = db.get_all_samples()
    return graph_service.build_graph(samples, edge_types)


@router.get("/audio/{sample_id}")
def stream_audio(request: Request, sample_id: int):
    """Serve a sample audio file by its DB id."""
    db = _get_db(request)
    sample = db.get_sample_by_id(sample_id)
    if sample is None:
        raise HTTPException(status_code=404, detail="Sample not found")
    path = Path(sample.local_path)
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Audio file not on disk")
    media_type, _ = mimetypes.guess_type(str(path))
    return FileResponse(path, media_type=media_type or "audio/wav")


@router.post("/ingest")
def ingest(request: Request) -> dict:
    db = _get_db(request)
    result = IngestService(db).sync_from_splice()
    return {
        "synced": result.synced,
        "splice_source": result.splice_source,
        "total_samples": db.count_samples(),
    }
