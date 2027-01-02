#!/usr/bin/env python3
"""Copy friend-facing Mac/Windows bundles into the repo-root release/ folder."""

from __future__ import annotations

import argparse
import json
import platform
import shutil
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
TAURI_CONF = REPO_ROOT / "backend" / "tauri.conf.json"
RELEASE_ROOT = REPO_ROOT / "release"
MACOS_OUT = RELEASE_ROOT / "macos"
WINDOWS_OUT = RELEASE_ROOT / "windows"

TARGET_DMG_DIR = REPO_ROOT / "backend" / "target" / "release" / "bundle" / "dmg"
TARGET_NSIS_DIR = (
    REPO_ROOT / "backend" / "target" / "x86_64-pc-windows-msvc" / "release" / "bundle" / "nsis"
)


def product_version() -> tuple[str, str]:
    conf = json.loads(TAURI_CONF.read_text(encoding="utf-8"))
    return conf["productName"], conf["version"]


def mac_dmg_name() -> str:
    product, version = product_version()
    machine = platform.machine()
    arch = {"arm64": "aarch64", "x86_64": "x64"}.get(machine, machine)
    return f"{product}_{version}_{arch}.dmg"


def windows_setup_name() -> str:
    product, version = product_version()
    return f"{product}_{version}_x64-setup.exe"


def stage_macos() -> Path:
    if sys.platform != "darwin":
        raise RuntimeError("macOS staging requires darwin")
    source = TARGET_DMG_DIR / mac_dmg_name()
    if not source.is_file():
        raise RuntimeError(f"missing DMG at {source}; run make build-mac first")
    MACOS_OUT.mkdir(parents=True, exist_ok=True)
    dest = MACOS_OUT / source.name
    if dest.exists():
        dest.unlink()
    shutil.copy2(source, dest)
    print(f"Staged {dest}")
    return dest


def stage_windows() -> Path:
    source = TARGET_NSIS_DIR / windows_setup_name()
    if not source.is_file():
        matches = sorted(TARGET_NSIS_DIR.glob("*-setup.exe")) if TARGET_NSIS_DIR.is_dir() else []
        if len(matches) == 1:
            source = matches[0]
        else:
            raise RuntimeError(
                f"missing Windows installer at {source}; run make build-windows first"
            )
    WINDOWS_OUT.mkdir(parents=True, exist_ok=True)
    dest = WINDOWS_OUT / source.name
    if dest.exists():
        dest.unlink()
    shutil.copy2(source, dest)
    print(f"Staged {dest}")
    return dest


def require_onnx_dir() -> None:
    onnx = REPO_ROOT / "models" / "onnx"
    if not onnx.is_dir():
        raise RuntimeError(
            f"missing {onnx}; run make export-onnx or copy exported ONNX artifacts first"
        )


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("platform", choices=("macos", "windows"))
    args = parser.parse_args()
    try:
        if args.platform == "macos":
            stage_macos()
        else:
            stage_windows()
    except RuntimeError as exc:
        print(exc, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())