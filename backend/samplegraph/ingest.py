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


_SYNC_PATH_KEY = "splice_sync_path"
_SYNC_MTIME_KEY = "splice_sync_mtime"
_SYNC_COUNT_KEY = "splice_sync_count"


class IngestService:
    def __init__(self, db: Database, splice_db_path: Path | None = None) -> None:
        self._db = db
        self._splice_db_path = splice_db_path or get_splice_db_path()

    def _splice_fingerprint(self) -> tuple[str, float, int] | None:
        if self._splice_db_path is None or not self._splice_db_path.is_file():
            return None
        reader = SpliceReader(self._splice_db_path)
        return (
            str(self._splice_db_path.resolve()),
            self._splice_db_path.stat().st_mtime,
            reader.count_samples(),
        )

    def needs_sync(self) -> bool:
        fp = self._splice_fingerprint()
        if fp is None:
            return False
        path, mtime, count = fp
        stored_path = self._db.get_app_metadata(_SYNC_PATH_KEY)
        stored_mtime = self._db.get_app_metadata(_SYNC_MTIME_KEY)
        stored_count = self._db.get_app_metadata(_SYNC_COUNT_KEY)
        if stored_path is None or stored_mtime is None or stored_count is None:
            return True
        return (
            stored_path != path
            or stored_mtime != str(mtime)
            or stored_count != str(count)
        )

    def _record_fingerprint(self) -> None:
        fp = self._splice_fingerprint()
        if fp is None:
            return
        path, mtime, count = fp
        self._db.set_app_metadata(_SYNC_PATH_KEY, path)
        self._db.set_app_metadata(_SYNC_MTIME_KEY, str(mtime))
        self._db.set_app_metadata(_SYNC_COUNT_KEY, str(count))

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
        self._record_fingerprint()
        return IngestResult(
            synced=len(records),
            splice_source=str(self._splice_db_path),
        )
