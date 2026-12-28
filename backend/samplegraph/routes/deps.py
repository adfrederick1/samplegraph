"""FastAPI dependencies."""

from __future__ import annotations

from fastapi import HTTPException, Request

from samplegraph.database import Database


def get_db(request: Request) -> Database:
    db = getattr(request.app.state, "db", None)
    if db is None:
        raise HTTPException(status_code=503, detail="Database not initialized")
    return db
