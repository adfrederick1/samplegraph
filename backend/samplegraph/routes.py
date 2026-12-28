"""HTTP API routes."""

from __future__ import annotations

import mimetypes
from pathlib import Path
from typing import Any

from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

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
    payload = graph_service.build_graph(samples, edge_types)
    canonical = db.get_canonical_tags_by_sample()
    for node in payload["nodes"]:
        node["canonicalTags"] = canonical.get(int(node["id"]), [])
    return payload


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


class HierarchyNodeBody(BaseModel):
    id: str | None = None
    label: str
    parent_id: str | None = None
    dimension: str
    raw_aliases: list[str] = Field(default_factory=list)


@router.get("/tags/hierarchy")
def get_tag_hierarchy(request: Request) -> list[dict[str, Any]]:
    db = _get_db(request)
    return db.list_hierarchy_nodes()


@router.post("/tags/hierarchy")
def add_tag_hierarchy_node(request: Request, body: HierarchyNodeBody) -> dict[str, Any]:
    db = _get_db(request)
    aliases = body.raw_aliases or [body.label.lower()]
    node_id = db.add_hierarchy_node(
        node_id=body.id,
        label=body.label,
        parent_id=body.parent_id,
        dimension=body.dimension,
        raw_aliases=aliases,
    )
    return {"id": node_id}


@router.get("/tags/unmapped")
def get_unmapped_tags(request: Request) -> list[dict[str, Any]]:
    db = _get_db(request)
    return db.list_unmapped_tags(reviewed_only=False)


@router.post("/tags/unmapped/{tag}/dismiss")
def dismiss_unmapped_tag(request: Request, tag: str) -> dict[str, str]:
    db = _get_db(request)
    db.dismiss_unmapped_tag(tag)
    return {"status": "ok"}


@router.get("/tags/autocomplete")
def tags_autocomplete(
    request: Request,
    q: str = Query(default=""),
    limit: int = Query(default=20, ge=1, le=50),
) -> list[str]:
    db = _get_db(request)
    return db.autocomplete_tags(q, limit=limit)


class TagsUpdateBody(BaseModel):
    tags: list[str]


class SampleFieldsBody(BaseModel):
    audio_key: str | None = None
    bpm: int | None = None


@router.put("/samples/{sample_id}/tags")
def update_sample_tags(request: Request, sample_id: int, body: TagsUpdateBody) -> dict:
    db = _get_db(request)
    updated = db.update_sample_tags(sample_id, body.tags)
    if updated is None:
        raise HTTPException(status_code=404, detail="Sample not found")
    db.rebuild_unmapped_tags()
    return updated.to_dict()


@router.put("/samples/{sample_id}")
def update_sample(request: Request, sample_id: int, body: SampleFieldsBody) -> dict:
    db = _get_db(request)
    updated = db.update_sample_fields(
        sample_id,
        audio_key=body.audio_key,
        bpm=body.bpm,
    )
    if updated is None:
        raise HTTPException(status_code=404, detail="Sample not found")
    return updated.to_dict()


@router.post("/samples/{sample_id}/undo")
def undo_sample_edit(request: Request, sample_id: int) -> dict:
    db = _get_db(request)
    updated = db.undo_last_edit(sample_id)
    if updated is None:
        raise HTTPException(status_code=404, detail="Sample not found")
    db.rebuild_unmapped_tags()
    return updated.to_dict()


class SessionCreateBody(BaseModel):
    name: str | None = None


class SessionSamplesBody(BaseModel):
    sample_ids: list[int]


@router.post("/sessions")
def create_session(request: Request, body: SessionCreateBody) -> dict:
    db = _get_db(request)
    from datetime import UTC, datetime

    today = datetime.now(UTC).strftime("%Y-%m-%d")
    existing = db.list_sessions()
    n = sum(1 for s in existing if str(s.get("created_at", "")).startswith(today)) + 1
    name = body.name or f"Session {today} #{n}"
    sid = db.create_session(name)
    return {"id": sid, "name": name}


@router.get("/sessions")
def list_sessions(request: Request) -> list[dict]:
    db = _get_db(request)
    return db.list_sessions()


@router.get("/sessions/{session_id}")
def get_session(request: Request, session_id: int) -> dict:
    db = _get_db(request)
    data = db.get_session(session_id)
    if data is None:
        raise HTTPException(status_code=404, detail="Session not found")
    return data


@router.post("/sessions/{session_id}/samples")
def add_session_samples(request: Request, session_id: int, body: SessionSamplesBody) -> dict:
    db = _get_db(request)
    if db.get_session(session_id) is None:
        raise HTTPException(status_code=404, detail="Session not found")
    db.add_samples_to_session(session_id, body.sample_ids)
    return db.get_session(session_id) or {}


@router.delete("/sessions/{session_id}")
def delete_session(request: Request, session_id: int) -> dict[str, str]:
    db = _get_db(request)
    db.delete_session(session_id)
    return {"status": "ok"}


class PresetBody(BaseModel):
    name: str
    config: dict[str, Any]
    is_default: bool = False


@router.get("/presets")
def list_presets(request: Request) -> list[dict]:
    db = _get_db(request)
    return db.list_presets()


@router.get("/presets/default")
def get_default_preset(request: Request) -> dict:
    db = _get_db(request)
    preset = db.get_default_preset()
    if preset is None:
        raise HTTPException(status_code=404, detail="No default preset")
    return preset


@router.post("/presets")
def create_preset(request: Request, body: PresetBody) -> dict:
    db = _get_db(request)
    pid = db.save_preset(body.name, body.config, is_default=body.is_default)
    preset = db.get_preset(pid)
    assert preset is not None
    return preset


@router.put("/presets/{preset_id}")
def update_preset(request: Request, preset_id: int, body: PresetBody) -> dict:
    db = _get_db(request)
    existing = db.get_preset(preset_id)
    if existing is None:
        raise HTTPException(status_code=404, detail="Preset not found")
    db.save_preset(body.name, body.config, is_default=body.is_default)
    updated = db.get_preset(preset_id)
    assert updated is not None
    return updated


@router.delete("/presets/{preset_id}")
def delete_preset_route(request: Request, preset_id: int) -> dict[str, str]:
    db = _get_db(request)
    db.delete_preset(preset_id)
    return {"status": "ok"}


@router.put("/presets/{preset_id}/default")
def set_default_preset_route(request: Request, preset_id: int) -> dict:
    db = _get_db(request)
    if db.get_preset(preset_id) is None:
        raise HTTPException(status_code=404, detail="Preset not found")
    db.set_default_preset(preset_id)
    preset = db.get_preset(preset_id)
    assert preset is not None
    return preset


@router.get("/samples/canonical-tags")
def canonical_tags_map(request: Request) -> dict[str, list[str]]:
    db = _get_db(request)
    raw = db.get_canonical_tags_by_sample()
    return {str(k): v for k, v in raw.items()}