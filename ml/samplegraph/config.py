"""Application configuration and path discovery."""

from __future__ import annotations

import glob
import json
import os
from pathlib import Path

# Default SampleGraph data directory (repo-local)
REPO_ROOT = Path(__file__).resolve().parents[2]
_DATA_DEFAULTS = json.loads((REPO_ROOT / "shared" / "defaults.json").read_text(encoding="utf-8"))

DATA_DIR = Path(os.environ.get("SAMPLEGRAPH_DATA_DIR", REPO_ROOT / "data"))
SAMPLEGRAPH_DB_PATH = DATA_DIR / "samplegraph.db"

CLI_DEV_PORT: int = int(_DATA_DEFAULTS.get("cliDevPort", 9877))
# Legacy env override; retained for scripts that referenced the old FastAPI port.
SIDECAR_PORT = int(os.environ.get("SAMPLEGRAPH_PORT", _DATA_DEFAULTS.get("sidecarPort", 8742)))


def discover_splice_sounds_db() -> Path | None:
    """Find Splice sounds.db on macOS or Windows."""
    home = Path.home()
    candidates: list[Path] = []

    # macOS
    pattern = (
        home
        / "Library"
        / "Application Support"
        / "com.splice.Splice"
        / "users"
        / "default"
        / "*"
        / "sounds.db"
    )
    candidates.extend(Path(p) for p in glob.glob(str(pattern)))

    # Windows
    local_app = os.environ.get("LOCALAPPDATA")
    if local_app:
        win_pattern = Path(local_app) / "SpliceSettings" / "users" / "default" / "*" / "sounds.db"
        candidates.extend(Path(p) for p in glob.glob(str(win_pattern)))

    best: Path | None = None
    best_count = -1
    for path in candidates:
        if not path.is_file():
            continue
        try:
            import sqlite3

            uri = f"file:{path}?mode=ro"
            with sqlite3.connect(uri, uri=True) as conn:
                count = conn.execute("SELECT COUNT(*) FROM samples").fetchone()[0]
            if count > best_count:
                best_count = count
                best = path
        except sqlite3.Error:
            continue
    return best


def get_splice_db_path() -> Path | None:
    """Resolved Splice DB path (env override or auto-detect)."""
    override = os.environ.get("SPLICE_SOUNDS_DB") or os.environ.get("SAMPLEGRAPH_SPLICE_DB")
    if override:
        p = Path(override)
        return p if p.is_file() else None
    return discover_splice_sounds_db()
