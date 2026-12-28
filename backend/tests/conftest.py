"""Shared pytest fixtures."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from samplegraph.config import get_splice_db_path
from samplegraph.database import Database
from samplegraph.main import app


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


@pytest.fixture
def splice_db_path():
    path = get_splice_db_path()
    if path is None:
        pytest.skip("Splice sounds.db not found")
    return path


@pytest.fixture
def client(monkeypatch, tmp_path: Path):
    db_path = tmp_path / "test.db"
    monkeypatch.setenv("SAMPLEGRAPH_DATA_DIR", str(tmp_path))
    import samplegraph.config as cfg
    import samplegraph.main as main_mod

    monkeypatch.setattr(cfg, "DATA_DIR", tmp_path)
    monkeypatch.setattr(cfg, "SAMPLEGRAPH_DB_PATH", db_path)
    monkeypatch.setattr(main_mod, "SAMPLEGRAPH_DB_PATH", db_path)

    with TestClient(app) as c:
        yield c
