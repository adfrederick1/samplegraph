#!/usr/bin/env bash
# Regenerate Tauri icon set from src-tauri/icons/app-icon.svg (3-node graph).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SVG="$ROOT/src-tauri/icons/app-icon.svg"
PNG="$ROOT/src-tauri/icons/icon.png"

if ! command -v qlmanage >/dev/null 2>&1; then
  echo "qlmanage not found (macOS required for SVG rasterize)" >&2
  exit 1
fi

TMP="$(mktemp -d)"
qlmanage -t -s 1024 -o "$TMP" "$SVG" >/dev/null 2>&1
mv "$TMP/app-icon.svg.png" "$PNG"
rm -rf "$TMP"

cd "$ROOT"
npx --yes @tauri-apps/cli icon "$PNG" -o src-tauri/icons

echo "Icons updated in src-tauri/icons/"