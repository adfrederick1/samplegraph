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
    output = _make_n("build")
    assert "scripts/macos_dmg.py cleanup" in output
    assert "scripts/release_version.py apply" in output
    assert "scripts/release_version.py bump" in output
    assert "SampleGraph.app" in output
    assert "frontend/dist" not in output
    assert "ml/build" not in output
    assert "__pycache__" not in output


def test_build_windows_invokes_nsis_script():
    output = _make_n("build-windows")
    assert "scripts/windows_nsis.py build" in output


def test_build_unsigned_runs_mac_and_windows():
    output = _make_n("build-unsigned")
    assert "scripts/macos_dmg.py tauri-build" in output
    assert "scripts/windows_nsis.py build" in output


def test_build_mac_invokes_dmg_script():
    output = _make_n("build-mac")
    assert "scripts/macos_dmg.py tauri-build" in output


def test_clean_bundle_includes_windows_target_dir():
    output = _make_n("clean-bundle")
    assert "x86_64-pc-windows-msvc" in output
