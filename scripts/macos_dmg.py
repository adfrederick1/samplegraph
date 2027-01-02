#!/usr/bin/env python3
"""Clean leftover SampleGraph DMG mounts and finish a DMG from an existing .app.

Tauri's DMG step mounts a temporary read-write image. If Finder still has that
volume open, the unmount fails and the image stays attached. The next build
cleans those leftovers first. If packaging fails after the .app is already
built, this retries only the DMG step so a signed build is not notarized again.
"""

from __future__ import annotations

import argparse
import json
import os
import platform
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
BUNDLE_DIR = REPO_ROOT / "backend" / "target" / "release" / "bundle"
MACOS_DIR = BUNDLE_DIR / "macos"
DMG_DIR = BUNDLE_DIR / "dmg"
APP_PATH = MACOS_DIR / "SampleGraph.app"
TAURI_CONF = REPO_ROOT / "backend" / "tauri.conf.json"
TEMP_DMG_NAME = re.compile(r"^rw\.\d+\.SampleGraph_.+\.dmg$")

# Defaults from Tauri's macOS DMG settings.
APP_POSITION = ("180", "170")
APPLICATIONS_POSITION = ("480", "170")
WINDOW_SIZE = ("660", "400")


def parse_hdiutil_images(text: str) -> list[tuple[Path, str]]:
    """Return (image path, whole-disk device) pairs from `hdiutil info`."""
    images: list[tuple[Path, str]] = []
    current: Path | None = None
    for raw in text.splitlines():
        line = raw.strip()
        if line.startswith("image-path"):
            _, _, value = line.partition(":")
            current = Path(value.strip())
            continue
        if current is None:
            continue
        match = re.match(r"(/dev/disk\d+)\s", line)
        if match and "GUID_partition_scheme" in line:
            images.append((current, match.group(1)))
            current = None
    return images


def is_repo_temp_dmg(path: Path, macos_dir: Path = MACOS_DIR) -> bool:
    try:
        resolved = path.resolve()
        root = macos_dir.resolve()
    except OSError:
        return False
    return resolved.parent == root and TEMP_DMG_NAME.match(resolved.name) is not None


def leftover_temp_dmgs(
    images: list[tuple[Path, str]], macos_dir: Path = MACOS_DIR
) -> list[tuple[Path, str]]:
    return [(path, device) for path, device in images if is_repo_temp_dmg(path, macos_dir)]


def should_retry_dmg(output: str, app_exists: bool, dmg_exists: bool) -> bool:
    """Retry only when Tauri failed while packaging the DMG."""
    if not app_exists or dmg_exists:
        return False
    return "bundle_dmg.sh" in output or "Running bundle_dmg.sh" in output


def dmg_name() -> str:
    conf = json.loads(TAURI_CONF.read_text())
    product = conf["productName"]
    version = conf["version"]
    machine = platform.machine()
    arch = {"arm64": "aarch64", "x86_64": "x64"}.get(machine, machine)
    return f"{product}_{version}_{arch}.dmg"


def final_dmg_path() -> Path:
    return DMG_DIR / dmg_name()


def _hdiutil_info() -> str:
    result = subprocess.run(
        ["hdiutil", "info"],
        check=True,
        capture_output=True,
        text=True,
    )
    return result.stdout


def _detach(device: str) -> None:
    for attempt in range(4):
        result = subprocess.run(
            ["hdiutil", "detach", device],
            capture_output=True,
            text=True,
        )
        if result.returncode == 0:
            return
        time.sleep(1 + attempt)
    forced = subprocess.run(
        ["hdiutil", "detach", "-force", device],
        capture_output=True,
        text=True,
    )
    if forced.returncode != 0:
        detail = (forced.stderr or forced.stdout).strip()
        raise RuntimeError(f"could not detach {device}: {detail}")


def cleanup() -> None:
    if sys.platform != "darwin":
        return
    for path, device in leftover_temp_dmgs(parse_hdiutil_images(_hdiutil_info())):
        print(f"Detaching leftover DMG image {path.name} ({device})")
        _detach(device)
    if MACOS_DIR.is_dir():
        for path in MACOS_DIR.glob("rw.*.SampleGraph_*.dmg"):
            if is_repo_temp_dmg(path):
                print(f"Removing leftover DMG image {path.name}")
                path.unlink(missing_ok=True)


def _run_streamed(command: list[str], cwd: Path) -> tuple[int, str]:
    proc = subprocess.Popen(
        command,
        cwd=cwd,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
    )
    chunks: list[str] = []
    assert proc.stdout is not None
    for line in proc.stdout:
        sys.stdout.write(line)
        chunks.append(line)
    return proc.wait(), "".join(chunks)


def _sign_dmg(path: Path) -> None:
    identity = os.environ.get("APPLE_SIGNING_IDENTITY", "").strip()
    if not identity or identity == "-":
        return
    subprocess.run(
        ["codesign", "--force", "--sign", identity, "--timestamp", str(path)],
        check=True,
    )


def package_dmg() -> Path:
    if sys.platform != "darwin":
        raise RuntimeError("DMG packaging requires macOS")
    if not APP_PATH.is_dir():
        raise RuntimeError(f"missing app bundle: {APP_PATH}")
    script = DMG_DIR / "bundle_dmg.sh"
    if not script.is_file():
        raise RuntimeError(
            f"missing {script}; run a full Tauri build once so the DMG script exists"
        )

    cleanup()
    DMG_DIR.mkdir(parents=True, exist_ok=True)
    name = dmg_name()
    icon = DMG_DIR / "icon.icns"
    command = [
        str(script),
        "--volname",
        "SampleGraph",
        "--icon",
        "SampleGraph.app",
        *APP_POSITION,
        "--app-drop-link",
        *APPLICATIONS_POSITION,
        "--window-size",
        *WINDOW_SIZE,
        "--hide-extension",
        "SampleGraph.app",
    ]
    if icon.is_file():
        command.extend(["--volicon", str(icon)])
    if os.environ.get("CI") == "true":
        command.append("--skip-jenkins")
    command.extend([name, "SampleGraph.app"])

    print(f"Packaging {name} from the existing app bundle", flush=True)
    subprocess.run(command, cwd=MACOS_DIR, check=True)
    produced = MACOS_DIR / name
    destination = final_dmg_path()
    if destination.exists():
        destination.unlink()
    shutil.move(str(produced), destination)
    _sign_dmg(destination)
    cleanup()
    print(f"Wrote {destination}")
    return destination


def _stage_macos_release() -> None:
    subprocess.run(
        [sys.executable, str(REPO_ROOT / "scripts" / "stage_release.py"), "macos"],
        cwd=REPO_ROOT,
        check=True,
    )


def tauri_build() -> int:
    cleanup()
    code, output = _run_streamed(["npm", "run", "build:tauri"], REPO_ROOT)
    if code == 0:
        _stage_macos_release()
        return 0
    if should_retry_dmg(output, APP_PATH.is_dir(), final_dmg_path().is_file()):
        print("DMG packaging failed; retrying from the existing app bundle")
        package_dmg()
        _stage_macos_release()
        return 0
    return code


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=("cleanup", "package", "tauri-build"))
    args = parser.parse_args()
    try:
        if args.command == "cleanup":
            cleanup()
        elif args.command == "package":
            package_dmg()
        else:
            return tauri_build()
    except (RuntimeError, subprocess.CalledProcessError) as exc:
        print(exc, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
