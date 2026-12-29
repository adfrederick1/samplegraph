"""Graph preset storage."""

from __future__ import annotations

import json
from typing import Any

from samplegraph.db.helpers import preset_row_to_dict


class PresetRepository:
    def save_preset(self, name: str, config: dict[str, Any], is_default: bool = False) -> int:
        with self._connect() as conn:  # type: ignore[attr-defined]
            if is_default:
                conn.execute("UPDATE graph_presets SET is_default = 0")
            conn.execute(
                """
                INSERT INTO graph_presets (name, config, is_default) VALUES (?, ?, ?)
                ON CONFLICT(name) DO UPDATE SET config = excluded.config,
                    is_default = excluded.is_default
                """,
                (name, json.dumps(config), 1 if is_default else 0),
            )
            row = conn.execute("SELECT id FROM graph_presets WHERE name = ?", (name,)).fetchone()
            conn.commit()
            return int(row["id"])

    def list_presets(self) -> list[dict[str, Any]]:
        with self._connect() as conn:  # type: ignore[attr-defined]
            rows = conn.execute("SELECT * FROM graph_presets ORDER BY name").fetchall()
        return [preset_row_to_dict(r) for r in rows]

    def get_preset(self, preset_id: int) -> dict[str, Any] | None:
        with self._connect() as conn:  # type: ignore[attr-defined]
            row = conn.execute("SELECT * FROM graph_presets WHERE id = ?", (preset_id,)).fetchone()
        if row is None:
            return None
        return preset_row_to_dict(row)

    def get_default_preset(self) -> dict[str, Any] | None:
        with self._connect() as conn:  # type: ignore[attr-defined]
            row = conn.execute(
                "SELECT * FROM graph_presets WHERE is_default = 1 LIMIT 1"
            ).fetchone()
        if row is None:
            return None
        result = preset_row_to_dict(row)
        result["is_default"] = True
        return result

    def delete_preset(self, preset_id: int) -> None:
        with self._connect() as conn:  # type: ignore[attr-defined]
            conn.execute("DELETE FROM graph_presets WHERE id = ?", (preset_id,))
            conn.commit()

    def set_default_preset(self, preset_id: int) -> None:
        with self._connect() as conn:  # type: ignore[attr-defined]
            conn.execute("UPDATE graph_presets SET is_default = 0")
            conn.execute(
                "UPDATE graph_presets SET is_default = 1 WHERE id = ?",
                (preset_id,),
            )
            conn.commit()
