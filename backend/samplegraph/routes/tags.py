"""Tag hierarchy and autocomplete routes."""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field

from samplegraph.database import Database
from samplegraph.routes.deps import get_db

router = APIRouter()


class HierarchyNodeBody(BaseModel):
    id: str | None = None
    label: str
    parent_id: str | None = None
    dimension: str
    raw_aliases: list[str] = Field(default_factory=list)


@router.get("/tags/hierarchy")
def get_tag_hierarchy(db: Annotated[Database, Depends(get_db)]) -> list[dict[str, Any]]:
    return db.list_hierarchy_nodes()


@router.post("/tags/hierarchy")
def add_tag_hierarchy_node(
    db: Annotated[Database, Depends(get_db)],
    body: HierarchyNodeBody,
) -> dict[str, Any]:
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
def get_unmapped_tags(db: Annotated[Database, Depends(get_db)]) -> list[dict[str, Any]]:
    return db.list_unmapped_tags(reviewed_only=False)


@router.post("/tags/unmapped/{tag}/dismiss")
def dismiss_unmapped_tag(db: Annotated[Database, Depends(get_db)], tag: str) -> dict[str, str]:
    db.dismiss_unmapped_tag(tag)
    return {"status": "ok"}


@router.get("/tags/autocomplete")
def tags_autocomplete(
    db: Annotated[Database, Depends(get_db)],
    q: str = Query(default=""),
    limit: int = Query(default=20, ge=1, le=50),
) -> list[str]:
    return db.autocomplete_tags(q, limit=limit)
