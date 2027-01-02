import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from release_version import (  # noqa: E402
    BETA_VERSION_FILE,
    CARGO_TOML,
    TAURI_CONF,
    apply_manifests,
    bump_patch,
    parse_semver,
    read_beta_version,
    write_beta_version,
)


def test_parse_semver_and_bump_patch():
    assert parse_semver("0.1.2") == (0, 1, 2)
    assert bump_patch("0.1.2") == "0.1.3"
    assert bump_patch("1.0.9") == "1.0.10"


def test_parse_semver_rejects_invalid():
    with pytest.raises(RuntimeError):
        parse_semver("0.1")
    with pytest.raises(RuntimeError):
        parse_semver("v0.1.2")


def test_apply_manifests_updates_tauri_and_cargo(tmp_path, monkeypatch):
    beta = tmp_path / "beta_version.txt"
    beta.write_text("0.1.2\n", encoding="utf-8")
    tauri = tmp_path / "tauri.conf.json"
    tauri.write_text(
        json.dumps({"productName": "SampleGraph", "version": "0.1.0"}, indent=2) + "\n",
        encoding="utf-8",
    )
    cargo = tmp_path / "Cargo.toml"
    cargo.write_text(
        '[package]\nname = "samplegraph"\nversion = "0.1.0"\n',
        encoding="utf-8",
    )

    import release_version as mod

    monkeypatch.setattr(mod, "BETA_VERSION_FILE", beta)
    monkeypatch.setattr(mod, "TAURI_CONF", tauri)
    monkeypatch.setattr(mod, "CARGO_TOML", cargo)

    apply_manifests("0.1.2")
    conf = json.loads(tauri.read_text(encoding="utf-8"))
    assert conf["version"] == "0.1.2"
    assert 'version = "0.1.2"' in cargo.read_text(encoding="utf-8")


def test_read_beta_version_uses_repo_file():
    assert read_beta_version() == BETA_VERSION_FILE.read_text(encoding="utf-8").strip()