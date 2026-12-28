"""Ingest Splice metadata into SampleGraph database."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

from samplegraph.config import get_splice_db_path
from samplegraph.database import Database
from samplegraph.splice_reader import SpliceReader


@dataclass
class IngestResult:
    synced: int
    splice_source: str | None


class IngestService:
    def __init__(self, db: Database, splice_db_path: Path | None = None) -> None:
        self._db = db
        self._splice_db_path = splice_db_path or get_splice_db_path()

    def sync_from_splice(self) -> IngestResult:
        if self._splice_db_path is None:
            return IngestResult(synced=0, splice_source=None)

        reader = SpliceReader(self._splice_db_path)
        records = reader.get_all_samples()
        for rec in records:
            self._db.upsert_sample(
                splice_file_hash=rec.file_hash,
                local_path=rec.local_path,
                filename=rec.filename,
                audio_key=rec.audio_key,
                bpm=rec.bpm,
                duration_ms=rec.duration_ms,
                sample_type=rec.sample_type,
                pack_name=rec.pack_name,
                pack_genre=rec.pack_genre,
                provider_name=rec.provider_name,
                tags=rec.tags,
            )
        self._db.rebuild_unmapped_tags()
        return IngestResult(
            synced=len(records),
            splice_source=str(self._splice_db_path),
        )
