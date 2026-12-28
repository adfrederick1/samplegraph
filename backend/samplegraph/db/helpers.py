"""Shared SQL helpers."""

from __future__ import annotations

import json
import sqlite3
from typing import Any


def replace_sample_tags(conn: sqlite3.Connection, sample_id: int, tags: list[str]) -> None:
    conn.execute("DELETE FROM sample_tags WHERE sample_id = ?", (sample_id,))
    for tag in tags:
        conn.execute(
            "INSERT OR IGNORE INTO sample_tags (sample_id, tag) VALUES (?, ?)",
            (sample_id, tag),
        )


def record_edit(
    conn: sqlite3.Connection,
    sample_id: int,
    field: str,
    old_value: str | None,
    new_value: str | None,
) -> None:
    conn.execute(
        """
        INSERT INTO user_edits (sample_id, field, old_value, new_value)
        VALUES (?, ?, ?, ?)
        """,
        (sample_id, field, old_value, new_value),
    )


def preset_row_to_dict(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": int(row["id"]),
        "name": row["name"],
        "config": json.loads(row["config"]),
        "is_default": bool(row["is_default"]),
    }
