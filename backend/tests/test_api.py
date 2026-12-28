import tempfile
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from samplegraph.config import get_splice_db_path
from samplegraph.main import app
from samplegraph.splice_reader import SpliceReader


@pytest.fixture
def client(monkeypatch):
    with tempfile.TemporaryDirectory() as td:
        db_path = Path(td) / "test.db"
        monkeypatch.setenv("SAMPLEGRAPH_DATA_DIR", td)
        # Reload config path by patching module attribute
        import samplegraph.config as cfg
        import samplegraph.main as main_mod

        monkeypatch.setattr(cfg, "DATA_DIR", Path(td))
        monkeypatch.setattr(cfg, "SAMPLEGRAPH_DB_PATH", db_path)
        monkeypatch.setattr(main_mod, "SAMPLEGRAPH_DB_PATH", db_path)

        with TestClient(app) as c:
            yield c


def test_api_health(client):
    assert client.get("/api/health").json() == {"status": "ok"}


def test_api_graph(client):
    splice_path = get_splice_db_path()
    if splice_path is None:
        pytest.skip("no splice db")
    resp = client.get("/api/graph?edges=genre,key")
    assert resp.status_code == 200
    data = resp.json()
    expected_nodes = len(SpliceReader(splice_path).get_all_samples())
    assert len(data["nodes"]) == expected_nodes
    assert len(data["links"]) > 0
    assert len(data["links"]) < 20_000, "graph too dense for WebGL; check sparse edge logic"


def test_api_audio_serves_file(client):
    splice_path = get_splice_db_path()
    if splice_path is None:
        pytest.skip("no splice db")
    # First sample from graph should be playable if on disk
    resp = client.get("/api/graph?edges=genre")
    nodes = resp.json()["nodes"]
    assert len(nodes) > 0
    sample_id = nodes[0]["id"]
    audio_resp = client.get(f"/api/audio/{sample_id}")
    # Either 200 (file exists) or 404 (file not on disk) are valid
    assert audio_resp.status_code in (200, 404)


def test_api_audio_missing_sample(client):
    resp = client.get("/api/audio/999999")
    assert resp.status_code == 404


def test_api_tags_hierarchy(client):
    resp = client.get("/api/tags/hierarchy")
    assert resp.status_code == 200
    data = resp.json()
    assert isinstance(data, list)
    assert len(data) > 10


def test_api_tags_autocomplete(client):
    resp = client.get("/api/tags/autocomplete?q=hou")
    assert resp.status_code == 200
    tags = resp.json()
    assert isinstance(tags, list)


def test_api_presets_default(client):
    # No seeded presets, so default returns 404 when empty
    resp = client.get("/api/presets/default")
    assert resp.status_code == 404

    # Create one and mark default
    resp = client.post(
        "/api/presets",
        json={"name": "My Default", "config": {"colorBy": "genre"}, "is_default": True},
    )
    assert resp.status_code == 200

    resp = client.get("/api/presets/default")
    assert resp.status_code == 200
    assert resp.json()["name"] == "My Default"


def test_api_sessions_create(client):
    resp = client.post("/api/sessions", json={})
    assert resp.status_code == 200
    assert "id" in resp.json()
