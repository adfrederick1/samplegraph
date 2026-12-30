"""Remove samples whose local_path matches a pattern (default: nonsplice test folder)."""

from __future__ import annotations

import argparse
import sqlite3
import sys

from samplegraph.config import SAMPLEGRAPH_DB_PATH
from samplegraph.database import Database
from samplegraph.ml.constants import CLAP_MODEL_REGISTRY_ID
from samplegraph.ml.projection import compute_and_store_pca


def remove_by_pattern(
    *,
    db_path: str | None = None,
    pattern: str = "%nonsplice_samples_test%",
    dry_run: bool = False,
    refit_pca: bool = False,
) -> int:
    path = db_path or str(SAMPLEGRAPH_DB_PATH)
    with sqlite3.connect(path) as conn:
        count_row = conn.execute(
            "SELECT COUNT(*) FROM samples WHERE local_path LIKE ?",
            (pattern,),
        ).fetchone()
        total = int(count_row[0]) if count_row else 0
        preview = conn.execute(
            "SELECT filename FROM samples WHERE local_path LIKE ? LIMIT 10",
            (pattern,),
        ).fetchall()
    print(f"Matched {total} samples for pattern {pattern!r}")
    for row in preview:
        print(f"  - {row[0]}")
    if dry_run:
        print("Dry run: no rows deleted.")
        return 0
    if total == 0:
        return 0
    with sqlite3.connect(path) as conn:
        conn.execute("DELETE FROM samples WHERE local_path LIKE ?", (pattern,))
        conn.commit()
    db = Database(path)
    remaining = db.count_samples()
    print(f"Deleted {total} samples. Remaining: {remaining}")
    if refit_pca:
        info = compute_and_store_pca(db, CLAP_MODEL_REGISTRY_ID)
        print(f"PCA refit: {info}")
    return total


def main() -> int:
    parser = argparse.ArgumentParser(description="Remove samples by local_path LIKE pattern")
    parser.add_argument("--db-path", default=None)
    parser.add_argument("--pattern", default="%nonsplice_samples_test%")
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--refit-pca", action="store_true")
    args = parser.parse_args()
    try:
        remove_by_pattern(
            db_path=args.db_path,
            pattern=args.pattern,
            dry_run=args.dry_run,
            refit_pca=args.refit_pca,
        )
    except OSError as exc:
        print(str(exc), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())