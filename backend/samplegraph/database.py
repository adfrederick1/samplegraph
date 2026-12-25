"""SampleGraph SQLite metadata store."""

from __future__ import annotations

import sqlite3
from dataclasses import dataclass
from pathlib import Path
from typing import Any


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


class Database:
    def __init__(self, db_path: Path) -> None:
        self._db_path = db_path

    def _connect(self) -> sqlite3.Connection:
        self._db_path.parent.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(self._db_path)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON")
        return conn

    def create_tables(self) -> None:
        with self._connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS samples (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    splice_file_hash TEXT UNIQUE,
                    local_path TEXT NOT NULL,
                    filename TEXT,
                    audio_key TEXT,
                    bpm INTEGER,
                    duration_ms INTEGER,
                    sample_type TEXT NOT NULL DEFAULT 'unknown',
                    pack_name TEXT,
                    pack_genre TEXT,
                    provider_name TEXT,
                    created_at TEXT NOT NULL DEFAULT (datetime('now'))
                );
                CREATE TABLE IF NOT EXISTS sample_tags (
                    sample_id INTEGER NOT NULL REFERENCES samples(id) ON DELETE CASCADE,
                    tag TEXT NOT NULL,
                    PRIMARY KEY (sample_id, tag)
                );
                CREATE INDEX IF NOT EXISTS idx_samples_pack_genre ON samples(pack_genre);
                CREATE INDEX IF NOT EXISTS idx_samples_audio_key ON samples(audio_key);
                CREATE INDEX IF NOT EXISTS idx_sample_tags_tag ON sample_tags(tag);
                """
            )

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
        with self._connect() as conn:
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
            conn.execute("DELETE FROM sample_tags WHERE sample_id = ?", (sample_id,))
            for tag in tags:
                conn.execute(
                    "INSERT OR IGNORE INTO sample_tags (sample_id, tag) VALUES (?, ?)",
                    (sample_id, tag),
                )
            conn.commit()
            return sample_id

    def count_samples(self) -> int:
        with self._connect() as conn:
            row = conn.execute("SELECT COUNT(*) AS c FROM samples").fetchone()
            return int(row["c"]) if row else 0

    def get_sample_by_id(self, sample_id: int) -> SampleRow | None:
        with self._connect() as conn:
            row = conn.execute("SELECT * FROM samples WHERE id = ?", (sample_id,)).fetchone()
            if row is None:
                return None
            tags = [
                r["tag"]
                for r in conn.execute(
                    "SELECT tag FROM sample_tags WHERE sample_id = ? ORDER BY tag",
                    (sample_id,),
                ).fetchall()
            ]
            return self._row_to_sample(row, tags)

    def get_all_samples(self) -> list[SampleRow]:
        with self._connect() as conn:
            rows = conn.execute("SELECT * FROM samples ORDER BY id").fetchall()
            tag_rows = conn.execute(
                "SELECT sample_id, tag FROM sample_tags ORDER BY sample_id, tag"
            ).fetchall()
        tags_by_id: dict[int, list[str]] = {}
        for tr in tag_rows:
            tags_by_id.setdefault(int(tr["sample_id"]), []).append(str(tr["tag"]))
        return [self._row_to_sample(r, tags_by_id.get(int(r["id"]), [])) for r in rows]

    @staticmethod
    def _row_to_sample(row: sqlite3.Row, tags: list[str]) -> SampleRow:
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
