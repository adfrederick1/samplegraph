import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def _make_n(target: str) -> str:
    result = subprocess.run(
        ["make", "-n", target],
        cwd=ROOT,
        check=True,
        capture_output=True,
        text=True,
    )
    return result.stdout


def test_clean_runs_every_cleanup():
    output = _make_n("clean")
    assert "frontend/dist" in output
    assert "ml/build" in output
    assert "__pycache__" in output
    assert "scripts/macos_dmg.py cleanup" in output
    assert "SampleGraph.app" in output


def test_build_signed_cleans_only_the_release_bundle():
    output = _make_n("build-signed")
    assert "scripts/macos_dmg.py cleanup" in output
    assert "scripts/release_version.py apply" in output
    assert "scripts/release_version.py bump" in output
    assert "SampleGraph.app" in output
    assert "frontend/dist" not in output
    assert "ml/build" not in output
    assert "__pycache__" not in output
