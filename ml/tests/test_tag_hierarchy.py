from samplegraph.database import Database
from samplegraph.tag_hierarchy import HierarchyNode, TagHierarchy, default_node_id_for_label


def test_normalize_deep_house_path():
    h = TagHierarchy.from_seed()
    path = h.normalize_tag("deep house")
    ids = [n.id for n in path]
    assert "genre.electronic" in ids
    assert "genre.house" in ids
    assert ids[-1] == "genre.deep_house"


def test_get_descendants_house_includes_deep_house():
    h = TagHierarchy.from_seed()
    desc = h.get_descendants("genre.house")
    assert "genre.deep_house" in desc


def test_suggest_placement_acid_house():
    h = TagHierarchy.from_seed()
    suggestions = h.suggest_placement("acid house", co_tags=["house", "drums"])
    assert suggestions
    assert any(s.parent_id == "genre.house" for s in suggestions)


def test_in_memory_add_node_and_resolve():
    h = TagHierarchy.from_seed()
    new_id = default_node_id_for_label("Acid House", "genre", "genre.house")
    h.add_node(
        HierarchyNode(
            id=new_id,
            label="Acid House",
            parent_id="genre.house",
            dimension="genre",
        ),
        raw_aliases=["acid house"],
    )
    assert h.resolve_leaf_id("acid house") == new_id


def test_db_add_hierarchy_node_maps_samples(tmp_path):
    db_path = tmp_path / "t.db"
    db = Database(db_path)
    db.create_tables()
    sid = db.upsert_sample(
        splice_file_hash="h1",
        local_path="/a.wav",
        filename="a.wav",
        audio_key="c",
        bpm=120,
        duration_ms=1000,
        sample_type="loop",
        pack_name="P",
        pack_genre="house",
        provider_name=None,
        tags=["acid house", "drums"],
    )
    db.rebuild_unmapped_tags()
    unmapped_before = db.list_unmapped_tags()
    assert any(u["tag"] == "acid house" for u in unmapped_before)
    db.add_hierarchy_node(
        node_id="genre.acid_house",
        label="Acid House",
        parent_id="genre.house",
        dimension="genre",
        raw_aliases=["acid house"],
    )
    canonical = db.get_canonical_tags_by_sample().get(sid, [])
    assert "genre.acid_house" in canonical
    unmapped_after = db.list_unmapped_tags()
    assert not any(u["tag"] == "acid house" for u in unmapped_after)
