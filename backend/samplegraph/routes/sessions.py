"""Session tracking routes."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from samplegraph.database import Database
from samplegraph.routes.deps import get_db

router = APIRouter()


class SessionCreateBody(BaseModel):
    name: str | None = None


class SessionSamplesBody(BaseModel):
    sample_ids: list[int]


@router.post("/sessions")
def create_session(
    db: Annotated[Database, Depends(get_db)],
    body: SessionCreateBody,
) -> dict:
    sid, name = db.create_session_with_default_name(body.name)
    return {"id": sid, "name": name}


@router.get("/sessions")
def list_sessions(db: Annotated[Database, Depends(get_db)]) -> list[dict]:
    return db.list_sessions()


@router.get("/sessions/{session_id}")
def get_session(db: Annotated[Database, Depends(get_db)], session_id: int) -> dict:
    data = db.get_session(session_id)
    if data is None:
        raise HTTPException(status_code=404, detail="Session not found")
    return data


@router.post("/sessions/{session_id}/samples")
def add_session_samples(
    db: Annotated[Database, Depends(get_db)],
    session_id: int,
    body: SessionSamplesBody,
) -> dict:
    if db.get_session(session_id) is None:
        raise HTTPException(status_code=404, detail="Session not found")
    db.add_samples_to_session(session_id, body.sample_ids)
    return db.get_session(session_id) or {}


@router.delete("/sessions/{session_id}")
def delete_session(db: Annotated[Database, Depends(get_db)], session_id: int) -> dict[str, str]:
    db.delete_session(session_id)
    return {"status": "ok"}
