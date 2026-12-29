"""HTTP API routes."""

from __future__ import annotations

from fastapi import APIRouter

from samplegraph.routes import ingest, ml, presets, samples, sessions, tags

router = APIRouter(prefix="/api")


@router.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


router.include_router(samples.router)
router.include_router(tags.router)
router.include_router(sessions.router)
router.include_router(presets.router)
router.include_router(ingest.router)
router.include_router(ml.router)

__all__ = ["router"]
