"""Read-only access to Splice sounds.db."""

from __future__ import annotations

import sqlite3
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from samplegraph.tag_normalize import normalize_raw_tag


def _parse_tags(raw: str | None) -> list[str]:
    if not raw or not raw.strip():
        return []
    return [normalize_raw_tag(t) for t in raw.split(",") if t.strip()]


def _normalize_key(raw: str | None) -> str | None:
    if raw is None or not str(raw).strip():
        return None
    return str(raw).strip().lower()


def _normalize_sample_type(raw: Any) -> str:
    if raw is None:
        return "unknown"
    s = str(raw).strip().lower()
    if s in ("oneshot", "one_shot", "one-shot"):
        return "oneshot"
    if s == "loop":
        return "loop"
    return s


@dataclass(frozen=True)
class SpliceSampleRecord:
    local_path: str
    file_hash: str | None
    audio_key: str | None
    bpm: int | None
    duration_ms: int | None
    filename: str | None
    sample_type: str
    tags: list[str]
    pack_uuid: str | None
    pack_name: str | None
    pack_genre: str | None
    provider_name: str | None

    def to_dict(self) -> dict[str, Any]:
        return {
            "local_path": self.local_path,
            "file_hash": self.file_hash,
            "audio_key": self.audio_key,
            "bpm": self.bpm,
            "duration_ms": self.duration_ms,
            "filename": self.filename,
            "sample_type": self.sample_type,
            "tags": self.tags,
            "pack_uuid": self.pack_uuid,
            "pack_name": self.pack_name,
            "pack_genre": self.pack_genre,
            "provider_name": self.provider_name,
        }


class SpliceReader:
    """Read sample metadata from Splice sounds.db (read-only)."""

    QUERY = """
        SELECT
            s.local_path,
            s.file_hash,
            s.audio_key,
            s.bpm,
            s.duration,
            s.filename,
            s.sample_type,
            s.tags,
            s.pack_uuid,
            s.provider_name,
            p.name AS pack_name,
            p.genre AS pack_genre
        FROM samples s
        LEFT JOIN packs p ON s.pack_uuid = p.uuid
        WHERE s.local_path IS NOT NULL AND s.local_path != ''
    """

    def __init__(self, db_path: Path) -> None:
        self._db_path = db_path

    def _connect(self) -> sqlite3.Connection:
        uri = f"file:{self._db_path}?mode=ro"
        conn = sqlite3.connect(uri, uri=True)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA query_only = ON")
        return conn

    def count_samples(self) -> int:
        with self._connect() as conn:
            row = conn.execute(
                """
                SELECT COUNT(*) AS c
                FROM samples s
                WHERE s.local_path IS NOT NULL AND s.local_path != ''
                """
            ).fetchone()
        return int(row["c"]) if row is not None else 0

    def get_all_samples(self) -> list[SpliceSampleRecord]:
        with self._connect() as conn:
            rows = conn.execute(self.QUERY).fetchall()
        records: list[SpliceSampleRecord] = []
        for row in rows:
            bpm_val = row["bpm"]
            bpm = int(bpm_val) if bpm_val is not None and int(bpm_val) > 0 else None
            duration_val = row["duration"]
            duration_ms = int(duration_val) if duration_val is not None else None
            records.append(
                SpliceSampleRecord(
                    local_path=str(row["local_path"]),
                    file_hash=row["file_hash"],
                    audio_key=_normalize_key(row["audio_key"]),
                    bpm=bpm,
                    duration_ms=duration_ms,
                    filename=row["filename"],
                    sample_type=_normalize_sample_type(row["sample_type"]),
                    tags=_parse_tags(row["tags"]),
                    pack_uuid=row["pack_uuid"],
                    pack_name=row["pack_name"],
                    pack_genre=(
                        row["pack_genre"].strip().lower()
                        if row["pack_genre"] and str(row["pack_genre"]).strip()
                        else None
                    ),
                    provider_name=row["provider_name"],
                )
            )
        return records
