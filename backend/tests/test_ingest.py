import tempfile
from pathlib import Path

import pytest

from samplegraph.config import get_splice_db_path
from samplegraph.database import Database
from samplegraph.ingest import IngestService
from samplegraph.splice_reader import SpliceReader


@pytest.fixture
def splice_db_path():
    path = get_splice_db_path()
    if path is None:
        pytest.skip("Splice sounds.db not found")
    return path


def test_ingest_matches_splice_count(splice_db_path):
    with tempfile.TemporaryDirectory() as td:
        db = Database(Path(td) / "samplegraph.db")
        db.create_tables()
        expected = len(SpliceReader(splice_db_path).get_all_samples())
        result = IngestService(db, splice_db_path=splice_db_path).sync_from_splice()
        assert result.synced == expected
        assert db.count_samples() == expected
        canonical = db.get_canonical_tags_by_sample()
        assert len(canonical) > 0
        sample = db.get_sample_by_id(1)
        assert sample is not None
        ids = canonical.get(sample.id, [])
        assert any("genre" in t or "instrument" in t for t in ids)
