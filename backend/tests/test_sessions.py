import tempfile

from samplegraph.database import Database


def test_session_lifecycle(tmp_path):
    db = Database(tmp_path / "t.db")
    db.create_tables()
    sid = db.create_session("Test Session")
    db.upsert_sample(
        splice_file_hash="a",
        local_path="/a.wav",
        filename="a.wav",
        audio_key="c",
        bpm=120,
        duration_ms=1000,
        sample_type="loop",
        pack_name="P",
        pack_genre="trap",
        provider_name=None,
        tags=["drums"],
    )
    db.upsert_sample(
        splice_file_hash="b",
        local_path="/b.wav",
        filename="b.wav",
        audio_key="d",
        bpm=128,
        duration_ms=1000,
        sample_type="loop",
        pack_name="P",
        pack_genre="trap",
        provider_name=None,
        tags=["bass"],
    )
    db.add_samples_to_session(sid, [1, 1, 2])
    sess = db.get_session(sid)
    assert sess is not None
    assert set(sess["sample_ids"]) == {1, 2}
    assert sess["sample_count"] == 2
    sessions = db.list_sessions()
    assert any(s["id"] == sid for s in sessions)
    db.delete_session(sid)
    assert db.get_session(sid) is None