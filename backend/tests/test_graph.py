from samplegraph.database import SampleRow
from samplegraph.graph import GraphService


def _sample(
    sid: int,
    genre: str = "trap",
    key: str = "c",
    bpm: int = 120,
    pack: str = "p1",
) -> SampleRow:
    return SampleRow(
        id=sid,
        splice_file_hash=f"h{sid}",
        local_path=f"/a/{sid}.wav",
        filename=f"{sid}.wav",
        audio_key=key,
        bpm=bpm,
        duration_ms=1000,
        sample_type="loop",
        pack_name=pack,
        pack_genre=genre,
        provider_name=None,
        tags=["drums"],
    )


def test_genre_edges():
    samples = [_sample(1), _sample(2), _sample(3, genre="house")]
    graph = GraphService().build_graph(samples, ["genre"])
    assert len(graph["nodes"]) == 3
    assert len(graph["links"]) == 1
    link = graph["links"][0]
    assert set(link["reasons"]) == {"genre"}


def test_bpm_edges_within_tolerance():
    samples = [_sample(1, bpm=120), _sample(2, bpm=124), _sample(3, bpm=140)]
    graph = GraphService().build_graph(samples, ["bpm"])
    assert len(graph["links"]) == 1
    assert graph["links"][0]["source"] == 1 and graph["links"][0]["target"] == 2
