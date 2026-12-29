"""Sample storage and edits."""

from __future__ import annotations

import json
import sqlite3
from dataclasses import dataclass
from typing import Any

from samplegraph.db.helpers import record_edit, replace_sample_tags
from samplegraph.tag_normalize import normalize_raw_tag


@dataclass
class SampleRow:
    id: int
    splice_file_hash: str | None
    local_path: str
    filename: str | None
    audio_key: str | None
    bpm: int | None
    duration_ms: int | None
    sample_type: str
    pack_name: str | None
    pack_genre: str | None
    provider_name: str | None
    tags: list[str]

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "splice_file_hash": self.splice_file_hash,
            "local_path": self.local_path,
            "filename": self.filename,
            "audio_key": self.audio_key,
            "bpm": self.bpm,
            "duration_ms": self.duration_ms,
            "sample_type": self.sample_type,
            "pack_name": self.pack_name,
            "pack_genre": self.pack_genre,
            "provider_name": self.provider_name,
            "tags": self.tags,
        }


def row_to_sample(row: sqlite3.Row, tags: list[str]) -> SampleRow:
    return SampleRow(
        id=int(row["id"]),
        splice_file_hash=row["splice_file_hash"],
        local_path=row["local_path"],
        filename=row["filename"],
        audio_key=row["audio_key"],
        bpm=row["bpm"],
        duration_ms=row["duration_ms"],
        sample_type=row["sample_type"],
        pack_name=row["pack_name"],
        pack_genre=row["pack_genre"],
        provider_name=row["provider_name"],
        tags=tags,
    )


class SampleRepository:
    """Sample CRUD mixed into Database."""

    def upsert_sample(
        self,
        *,
        splice_file_hash: str | None,
        local_path: str,
        filename: str | None,
        audio_key: str | None,
        bpm: int | None,
        duration_ms: int | None,
        sample_type: str,
        pack_name: str | None,
        pack_genre: str | None,
        provider_name: str | None,
        tags: list[str],
    ) -> int:
        with self._connect() as conn:  # type: ignore[attr-defined]
            if splice_file_hash:
                conn.execute(
                    """
                    INSERT INTO samples (
                        splice_file_hash, local_path, filename, audio_key, bpm,
                        duration_ms, sample_type, pack_name, pack_genre, provider_name
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(splice_file_hash) DO UPDATE SET
                        local_path = excluded.local_path,
                        filename = excluded.filename,
                        audio_key = excluded.audio_key,
                        bpm = excluded.bpm,
                        duration_ms = excluded.duration_ms,
                        sample_type = excluded.sample_type,
                        pack_name = excluded.pack_name,
                        pack_genre = excluded.pack_genre,
                        provider_name = excluded.provider_name
                    """,
                    (
                        splice_file_hash,
                        local_path,
                        filename,
                        audio_key,
                        bpm,
                        duration_ms,
                        sample_type,
                        pack_name,
                        pack_genre,
                        provider_name,
                    ),
                )
                row = conn.execute(
                    "SELECT id FROM samples WHERE splice_file_hash = ?",
                    (splice_file_hash,),
                ).fetchone()
            else:
                conn.execute(
                    """
                    INSERT INTO samples (
                        splice_file_hash, local_path, filename, audio_key, bpm,
                        duration_ms, sample_type, pack_name, pack_genre, provider_name
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        None,
                        local_path,
                        filename,
                        audio_key,
                        bpm,
                        duration_ms,
                        sample_type,
                        pack_name,
                        pack_genre,
                        provider_name,
                    ),
                )
                row = conn.execute(
                    "SELECT id FROM samples WHERE rowid = last_insert_rowid()"
                ).fetchone()
            assert row is not None
            sample_id = int(row["id"])
            replace_sample_tags(conn, sample_id, tags)
            conn.commit()
        self.sync_canonical_tags_for_sample(sample_id, tags, "splice")  # type: ignore[attr-defined]
        return sample_id

    def count_samples(self) -> int:
        with self._connect() as conn:  # type: ignore[attr-defined]
            row = conn.execute("SELECT COUNT(*) AS c FROM samples").fetchone()
            return int(row["c"]) if row else 0

    def get_sample_by_id(self, sample_id: int) -> SampleRow | None:
        with self._connect() as conn:  # type: ignore[attr-defined]
            row = conn.execute("SELECT * FROM samples WHERE id = ?", (sample_id,)).fetchone()
            if row is None:
                return None
            tag_rows = conn.execute(
                "SELECT tag FROM sample_tags WHERE sample_id = ? ORDER BY tag",
                (sample_id,),
            ).fetchall()
        tags = [str(r["tag"]) for r in tag_rows]
        return row_to_sample(row, tags)

    def get_all_samples(self) -> list[SampleRow]:
        with self._connect() as conn:  # type: ignore[attr-defined]
            rows = conn.execute("SELECT * FROM samples ORDER BY id").fetchall()
            tag_rows = conn.execute(
                "SELECT sample_id, tag FROM sample_tags ORDER BY sample_id, tag"
            ).fetchall()
        tags_by_id: dict[int, list[str]] = {}
        for tr in tag_rows:
            tags_by_id.setdefault(int(tr["sample_id"]), []).append(str(tr["tag"]))
        return [row_to_sample(r, tags_by_id.get(int(r["id"]), [])) for r in rows]

    def get_sample_ids_by_raw_tag(self, tag: str) -> list[int]:
        with self._connect() as conn:  # type: ignore[attr-defined]
            rows = conn.execute(
                "SELECT sample_id FROM sample_tags WHERE tag = ?",
                (normalize_raw_tag(tag),),
            ).fetchall()
        return [int(r["sample_id"]) for r in rows]

    def update_sample_tags(
        self, sample_id: int, tags: list[str], source: str = "user"
    ) -> SampleRow | None:
        sample = self.get_sample_by_id(sample_id)
        if sample is None:
            return None
        old_tags = json.dumps(sample.tags)
        new_tags = [normalize_raw_tag(t) for t in tags if t.strip()]
        with self._connect() as conn:  # type: ignore[attr-defined]
            record_edit(conn, sample_id, "tags", old_tags, json.dumps(new_tags))
            replace_sample_tags(conn, sample_id, new_tags)
            conn.commit()
        self.sync_canonical_tags_for_sample(sample_id, new_tags, source)  # type: ignore[attr-defined]
        return self.get_sample_by_id(sample_id)

    def update_sample_fields(
        self,
        sample_id: int,
        *,
        audio_key: str | None = None,
        bpm: int | None = None,
    ) -> SampleRow | None:
        sample = self.get_sample_by_id(sample_id)
        if sample is None:
            return None
        with self._connect() as conn:  # type: ignore[attr-defined]
            if audio_key is not None:
                record_edit(conn, sample_id, "audio_key", sample.audio_key or "", audio_key)
                conn.execute(
                    "UPDATE samples SET audio_key = ? WHERE id = ?",
                    (audio_key, sample_id),
                )
            if bpm is not None:
                record_edit(conn, sample_id, "bpm", str(sample.bpm or ""), str(bpm))
                conn.execute("UPDATE samples SET bpm = ? WHERE id = ?", (bpm, sample_id))
            conn.commit()
        return self.get_sample_by_id(sample_id)

    def undo_last_edit(self, sample_id: int) -> SampleRow | None:
        with self._connect() as conn:  # type: ignore[attr-defined]
            row = conn.execute(
                """
                SELECT id, field, old_value FROM user_edits
                WHERE sample_id = ? ORDER BY id DESC LIMIT 1
                """,
                (sample_id,),
            ).fetchone()
            if row is None:
                return self.get_sample_by_id(sample_id)
            edit_id = int(row["id"])
            field = str(row["field"])
            old_value = row["old_value"]
            if field == "tags":
                tags = json.loads(old_value or "[]")
                replace_sample_tags(conn, sample_id, tags)
            elif field == "audio_key":
                conn.execute(
                    "UPDATE samples SET audio_key = ? WHERE id = ?",
                    (old_value or None, sample_id),
                )
            elif field == "bpm":
                bpm_val = int(old_value) if old_value else None
                conn.execute("UPDATE samples SET bpm = ? WHERE id = ?", (bpm_val, sample_id))
            conn.execute("DELETE FROM user_edits WHERE id = ?", (edit_id,))
            conn.commit()
        sample = self.get_sample_by_id(sample_id)
        if sample:
            self.sync_canonical_tags_for_sample(sample_id, sample.tags, "user")  # type: ignore[attr-defined]
        return sample
