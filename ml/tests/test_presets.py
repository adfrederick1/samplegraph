from samplegraph.database import Database


def test_preset_crud_and_single_default(tmp_path):
    db = Database(tmp_path / "t.db")
    db.create_tables()
    presets = db.list_presets()
    assert len(presets) == 0, "No seeded presets; starts empty"
    assert db.get_default_preset() is None

    pid1 = db.save_preset("My Preset", {"colorBy": "genre", "activeEdges": {}, "filters": {}}, True)
    pid2 = db.save_preset("Second", {"colorBy": "key", "activeEdges": {}, "filters": {}}, False)
    assert len(db.list_presets()) == 2

    d = db.get_default_preset()
    assert d is not None
    assert d["id"] == pid1

    db.set_default_preset(pid2)
    d2 = db.get_default_preset()
    assert d2 is not None
    assert d2["id"] == pid2
    for p in db.list_presets():
        if p["id"] != pid2:
            assert not p["is_default"]
