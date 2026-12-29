from samplegraph.database import Database


def test_update_tags_and_undo(tmp_path):
    db = Database(tmp_path / "t.db")
    db.create_tables()
    sid = db.upsert_sample(
        splice_file_hash="x",
        local_path="/a.wav",
        filename="a.wav",
        audio_key="c",
        bpm=120,
        duration_ms=1000,
        sample_type="loop",
        pack_name="P",
        pack_genre="house",
        provider_name=None,
        tags=["deep house", "drums"],
    )
    updated = db.update_sample_tags(sid, ["house", "kicks"])
    assert updated is not None
    assert updated.tags == ["house", "kicks"]
    reverted = db.undo_last_edit(sid)
    assert reverted is not None
    assert reverted.tags == ["deep house", "drums"]
