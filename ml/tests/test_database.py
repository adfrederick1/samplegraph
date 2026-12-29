import tempfile
from pathlib import Path

from samplegraph.database import Database


def test_crud_in_memory_style():
    with tempfile.TemporaryDirectory() as td:
        db = Database(Path(td) / "test.db")
        db.create_tables()
        sid = db.upsert_sample(
            splice_file_hash="hash1",
            local_path="/tmp/a.wav",
            filename="a.wav",
            audio_key="c",
            bpm=120,
            duration_ms=1000,
            sample_type="loop",
            pack_name="Pack A",
            pack_genre="trap",
            provider_name="producer",
            tags=["drums", "trap"],
        )
        assert sid >= 1
        assert db.count_samples() == 1
        sample = db.get_sample_by_id(sid)
        assert sample is not None
        assert sample.tags == ["drums", "trap"]
        db.upsert_sample(
            splice_file_hash="hash1",
            local_path="/tmp/a2.wav",
            filename="a2.wav",
            audio_key="d",
            bpm=128,
            duration_ms=2000,
            sample_type="loop",
            pack_name="Pack B",
            pack_genre="house",
            provider_name="producer",
            tags=["bass"],
        )
        assert db.count_samples() == 1
        updated = db.get_sample_by_id(sid)
        assert updated is not None
        assert updated.local_path == "/tmp/a2.wav"
        assert updated.tags == ["bass"]
        all_samples = db.get_all_samples()
        assert len(all_samples) == 1
