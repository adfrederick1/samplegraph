#!/usr/bin/env python3
"""Beta release version for signed DMG builds.

`release/beta_version.txt` is the next version to produce when running
`make build` / `make build-signed`. `apply` syncs it into the Tauri and Cargo manifests;
`bump` increments the patch segment after a successful signed build.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
BETA_VERSION_FILE = REPO_ROOT / "release" / "beta_version.txt"
TAURI_CONF = REPO_ROOT / "backend" / "tauri.conf.json"
CARGO_TOML = REPO_ROOT / "backend" / "Cargo.toml"

_SEMVER = re.compile(r"^(\d+)\.(\d+)\.(\d+)$")


def read_beta_version() -> str:
    if not BETA_VERSION_FILE.is_file():
        raise RuntimeError(
            f"missing {BETA_VERSION_FILE}; create it with the next beta semver (e.g. 0.1.2)"
        )
    text = BETA_VERSION_FILE.read_text(encoding="utf-8").strip()
    if not text:
        raise RuntimeError(f"{BETA_VERSION_FILE} is empty")
    parse_semver(text)
    return text


def parse_semver(version: str) -> tuple[int, int, int]:
    match = _SEMVER.match(version.strip())
    if not match:
        raise RuntimeError(f"invalid semver (expected major.minor.patch): {version!r}")
    return int(match.group(1)), int(match.group(2)), int(match.group(3))


def bump_patch(version: str) -> str:
    major, minor, patch = parse_semver(version)
    return f"{major}.{minor}.{patch + 1}"


def write_beta_version(version: str) -> None:
    parse_semver(version)
    BETA_VERSION_FILE.parent.mkdir(parents=True, exist_ok=True)
    BETA_VERSION_FILE.write_text(f"{version}\n", encoding="utf-8")


def _set_tauri_version(version: str) -> None:
    data = json.loads(TAURI_CONF.read_text(encoding="utf-8"))
    if data.get("version") == version:
        return
    data["version"] = version
    TAURI_CONF.write_text(
        json.dumps(data, indent=2) + "\n",
        encoding="utf-8",
    )


def _set_cargo_version(version: str) -> None:
    text = CARGO_TOML.read_text(encoding="utf-8")
    updated, count = re.subn(
        r'^(version\s*=\s*)"[^"]+"',
        rf'\1"{version}"',
        text,
        count=1,
        flags=re.MULTILINE,
    )
    if count != 1:
        raise RuntimeError(f"could not update version in {CARGO_TOML}")
    if updated == text:
        return
    CARGO_TOML.write_text(updated, encoding="utf-8")


def apply_manifests(version: str) -> None:
    _set_tauri_version(version)
    _set_cargo_version(version)


def cmd_apply() -> int:
    version = read_beta_version()
    apply_manifests(version)
    print(f"Beta release version {version} (DMG: SampleGraph_{version}_<arch>.dmg)")
    return 0


def cmd_bump() -> int:
    current = read_beta_version()
    nxt = bump_patch(current)
    write_beta_version(nxt)
    print(f"Next beta build version set to {nxt}")
    return 0


def cmd_show() -> int:
    print(read_beta_version())
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "command",
        choices=("apply", "bump", "show"),
        help="apply: sync manifests; bump: increment patch in beta_version.txt; show: print next version",
    )
    args = parser.parse_args()
    try:
        if args.command == "apply":
            return cmd_apply()
        if args.command == "bump":
            return cmd_bump()
        return cmd_show()
    except RuntimeError as exc:
        print(exc, file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())