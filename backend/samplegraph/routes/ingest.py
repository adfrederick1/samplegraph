"""Ingest routes."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends

from samplegraph.database import Database
from samplegraph.ingest import IngestService
from samplegraph.routes.deps import get_db

router = APIRouter()


@router.post("/ingest")
def ingest(db: Annotated[Database, Depends(get_db)]) -> dict:
    result = IngestService(db).sync_from_splice()
    return {
        "synced": result.synced,
        "splice_source": result.splice_source,
        "total_samples": db.count_samples(),
    }
