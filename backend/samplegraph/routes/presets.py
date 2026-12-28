"""Graph preset routes."""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from samplegraph.database import Database
from samplegraph.routes.deps import get_db

router = APIRouter()


class PresetBody(BaseModel):
    name: str
    config: dict[str, Any]
    is_default: bool = False


@router.get("/presets")
def list_presets(db: Annotated[Database, Depends(get_db)]) -> list[dict]:
    return db.list_presets()


@router.get("/presets/default")
def get_default_preset(db: Annotated[Database, Depends(get_db)]) -> dict:
    preset = db.get_default_preset()
    if preset is None:
        raise HTTPException(status_code=404, detail="No default preset")
    return preset


@router.post("/presets")
def create_preset(db: Annotated[Database, Depends(get_db)], body: PresetBody) -> dict:
    pid = db.save_preset(body.name, body.config, is_default=body.is_default)
    preset = db.get_preset(pid)
    assert preset is not None
    return preset


@router.put("/presets/{preset_id}")
def update_preset(
    db: Annotated[Database, Depends(get_db)],
    preset_id: int,
    body: PresetBody,
) -> dict:
    if db.get_preset(preset_id) is None:
        raise HTTPException(status_code=404, detail="Preset not found")
    db.save_preset(body.name, body.config, is_default=body.is_default)
    updated = db.get_preset(preset_id)
    assert updated is not None
    return updated


@router.delete("/presets/{preset_id}")
def delete_preset_route(db: Annotated[Database, Depends(get_db)], preset_id: int) -> dict[str, str]:
    db.delete_preset(preset_id)
    return {"status": "ok"}


@router.put("/presets/{preset_id}/default")
def set_default_preset_route(db: Annotated[Database, Depends(get_db)], preset_id: int) -> dict:
    if db.get_preset(preset_id) is None:
        raise HTTPException(status_code=404, detail="Preset not found")
    db.set_default_preset(preset_id)
    preset = db.get_preset(preset_id)
    assert preset is not None
    return preset
