import pytest

from samplegraph.config import get_splice_db_path
from samplegraph.splice_reader import SpliceReader


@pytest.fixture
def splice_db_path():
    path = get_splice_db_path()
    if path is None:
        pytest.skip("Splice sounds.db not found on this machine")
    return path


def test_get_all_samples_count(splice_db_path):
    reader = SpliceReader(splice_db_path)
    samples = reader.get_all_samples()
    assert len(samples) >= 1000


def test_sample_fields(splice_db_path):
    reader = SpliceReader(splice_db_path)
    samples = reader.get_all_samples()
    for s in samples[:50]:
        assert isinstance(s.tags, list)
        assert isinstance(s.local_path, str) and s.local_path
        assert s.pack_name is None or isinstance(s.pack_name, str)
        if s.bpm is not None:
            assert 0 < s.bpm <= 300


def test_known_genres_present(splice_db_path):
    reader = SpliceReader(splice_db_path)
    genres = {s.pack_genre for s in reader.get_all_samples() if s.pack_genre}
    for expected in ("trap", "hyperpop", "pop"):
        assert expected in genres, f"missing genre {expected}"
