import json
from pathlib import Path

import pytest

import sys

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))

from stage_release import (  # noqa: E402
    TARGET_DMG_DIR,
    TARGET_NSIS_DIR,
    mac_dmg_name,
    windows_setup_name,
)


def test_windows_setup_name_matches_tauri_version():
    conf = json.loads((ROOT / "backend" / "tauri.conf.json").read_text(encoding="utf-8"))
    assert windows_setup_name() == f"SampleGraph_{conf['version']}_x64-setup.exe"


@pytest.mark.skipif(
    not (TARGET_DMG_DIR / mac_dmg_name()).is_file(),
    reason="no release DMG built yet",
)
def test_mac_dmg_name_exists_when_built():
    assert (TARGET_DMG_DIR / mac_dmg_name()).is_file()


@pytest.mark.skipif(
    not TARGET_NSIS_DIR.is_dir() or not list(TARGET_NSIS_DIR.glob("*-setup.exe")),
    reason="no Windows NSIS build yet",
)
def test_windows_installer_exists_when_built():
    assert list(TARGET_NSIS_DIR.glob("*-setup.exe"))