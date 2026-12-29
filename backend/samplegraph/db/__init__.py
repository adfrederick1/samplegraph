"""SampleGraph SQLite metadata store."""

from __future__ import annotations

from pathlib import Path

from samplegraph.db.connection import DbConnection
from samplegraph.db.embeddings import EmbeddingRepository
from samplegraph.db.metadata import AppMetadataRepository
from samplegraph.db.presets import PresetRepository
from samplegraph.db.samples import SampleRepository, SampleRow
from samplegraph.db.sessions import SessionRepository
from samplegraph.db.tags import TagRepository

_SCHEMA_PATH = Path(__file__).with_name("schema.sql")


class Database(
    DbConnection,
    AppMetadataRepository,
    SampleRepository,
    TagRepository,
    SessionRepository,
    PresetRepository,
    EmbeddingRepository,
):
    def create_tables(self) -> None:
        with self._connect() as conn:
            conn.executescript(_SCHEMA_PATH.read_text())
            self._seed_tag_hierarchy(conn)
        self.ensure_embedding_schema()


__all__ = ["Database", "SampleRow"]
