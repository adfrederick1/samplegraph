#!/usr/bin/env python3
"""Cross-compile SampleGraph Windows NSIS installer on macOS via cargo-xwin."""

from __future__ import annotations

import argparse
import shutil
import subprocess
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
ONNX_DIR = REPO_ROOT / "models" / "onnx"
TAURI_BUILD = [
    "npm",
    "run",
    "build:tauri",
    "--",
    "--runner",
    "cargo-xwin",
    "--target",
    "x86_64-pc-windows-msvc",
    "--bundles",
    "nsis",
]


def require_onnx() -> None:
    if not ONNX_DIR.is_dir():
        raise RuntimeError(
            f"missing {ONNX_DIR}; run make export-onnx or copy exported ONNX artifacts first"
        )


def require_cargo_xwin() -> None:
    if shutil.which("cargo-xwin") is None:
        raise RuntimeError(
            "cargo-xwin not found; install with: cargo install --locked cargo-xwin"
        )


def require_nsis() -> None:
    if shutil.which("makensis") is None:
        raise RuntimeError("makensis not found; install with: brew install nsis")


def build() -> int:
    require_onnx()
    require_cargo_xwin()
    require_nsis()
    proc = subprocess.run(TAURI_BUILD, cwd=REPO_ROOT)
    if proc.returncode != 0:
        return proc.returncode
    subprocess.run(
        [sys.executable, str(REPO_ROOT / "scripts" / "stage_release.py"), "windows"],
        cwd=REPO_ROOT,
        check=True,
    )
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=("build",))
    args = parser.parse_args()
    try:
        if args.command == "build":
            return build()
    except RuntimeError as exc:
        print(exc, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())