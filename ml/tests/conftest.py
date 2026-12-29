"""Shared pytest fixtures."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest

from samplegraph.database import Database


@pytest.fixture
def db(tmp_path: Path) -> Database:
    database = Database(tmp_path / "test.db")
    database.create_tables()
    return database


def sample_factory(**overrides: Any) -> dict[str, Any]:
    base: dict[str, Any] = {
        "splice_file_hash": "hash1",
        "local_path": "/tmp/a.wav",
        "filename": "a.wav",
        "audio_key": "c",
        "bpm": 120,
        "duration_ms": 1000,
        "sample_type": "loop",
        "pack_name": "Pack A",
        "pack_genre": "trap",
        "provider_name": "producer",
        "tags": ["drums", "trap"],
    }
    base.update(overrides)
    return base
