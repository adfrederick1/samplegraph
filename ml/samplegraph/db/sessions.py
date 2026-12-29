"""Session tracking."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any


class SessionRepository:
    def create_session(self, name: str) -> int:
        with self._connect() as conn:  # type: ignore[attr-defined]
            conn.execute("INSERT INTO sessions (name) VALUES (?)", (name,))
            row = conn.execute(
                "SELECT id FROM sessions WHERE rowid = last_insert_rowid()"
            ).fetchone()
            conn.commit()
            return int(row["id"])

    def create_session_with_default_name(self, name: str | None = None) -> tuple[int, str]:
        if name:
            sid = self.create_session(name)
            return sid, name
        today = datetime.now(UTC).strftime("%Y-%m-%d")
        existing = self.list_sessions()
        n = sum(1 for s in existing if str(s.get("created_at", "")).startswith(today)) + 1
        session_name = f"Session {today} #{n}"
        sid = self.create_session(session_name)
        return sid, session_name

    def list_sessions(self) -> list[dict[str, Any]]:
        with self._connect() as conn:  # type: ignore[attr-defined]
            rows = conn.execute("SELECT * FROM sessions ORDER BY created_at DESC").fetchall()
        return [dict(r) for r in rows]

    def get_session(self, session_id: int) -> dict[str, Any] | None:
        with self._connect() as conn:  # type: ignore[attr-defined]
            row = conn.execute("SELECT * FROM sessions WHERE id = ?", (session_id,)).fetchone()
            if row is None:
                return None
            sample_ids = [
                int(r["sample_id"])
                for r in conn.execute(
                    "SELECT sample_id FROM session_samples WHERE session_id = ?",
                    (session_id,),
                ).fetchall()
            ]
        data = dict(row)
        data["sample_ids"] = sample_ids
        return data

    def add_samples_to_session(self, session_id: int, sample_ids: list[int]) -> None:
        with self._connect() as conn:  # type: ignore[attr-defined]
            for sid in sample_ids:
                conn.execute(
                    """
                    INSERT OR IGNORE INTO session_samples (session_id, sample_id)
                    VALUES (?, ?)
                    """,
                    (session_id, sid),
                )
            count = conn.execute(
                "SELECT COUNT(*) AS c FROM session_samples WHERE session_id = ?",
                (session_id,),
            ).fetchone()
            conn.execute(
                "UPDATE sessions SET sample_count = ? WHERE id = ?",
                (int(count["c"]), session_id),
            )
            conn.commit()

    def delete_session(self, session_id: int) -> None:
        with self._connect() as conn:  # type: ignore[attr-defined]
            conn.execute("DELETE FROM sessions WHERE id = ?", (session_id,))
            conn.commit()

    def get_session_sample_ids(self, session_id: int) -> set[int]:
        with self._connect() as conn:  # type: ignore[attr-defined]
            rows = conn.execute(
                "SELECT sample_id FROM session_samples WHERE session_id = ?",
                (session_id,),
            ).fetchall()
        return {int(r["sample_id"]) for r in rows}
