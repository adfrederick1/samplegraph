"""SampleGraph SQLite metadata store."""

from __future__ import annotations

import json
import sqlite3
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from samplegraph.tag_hierarchy import (
    HierarchyNode,
    TagHierarchy,
    default_node_id_for_label,
    seed_nodes,
)


@dataclass
class SampleRow:
    id: int
    splice_file_hash: str | None
    local_path: str
    filename: str | None
    audio_key: str | None
    bpm: int | None
    duration_ms: int | None
    sample_type: str
    pack_name: str | None
    pack_genre: str | None
    provider_name: str | None
    tags: list[str]

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "splice_file_hash": self.splice_file_hash,
            "local_path": self.local_path,
            "filename": self.filename,
            "audio_key": self.audio_key,
            "bpm": self.bpm,
            "duration_ms": self.duration_ms,
            "sample_type": self.sample_type,
            "pack_name": self.pack_name,
            "pack_genre": self.pack_genre,
            "provider_name": self.provider_name,
            "tags": self.tags,
        }


class Database:
    def __init__(self, db_path: Path) -> None:
        self._db_path = db_path

    def _connect(self) -> sqlite3.Connection:
        self._db_path.parent.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(self._db_path)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON")
        return conn

    def create_tables(self) -> None:
        with self._connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS samples (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    splice_file_hash TEXT UNIQUE,
                    local_path TEXT NOT NULL,
                    filename TEXT,
                    audio_key TEXT,
                    bpm INTEGER,
                    duration_ms INTEGER,
                    sample_type TEXT NOT NULL DEFAULT 'unknown',
                    pack_name TEXT,
                    pack_genre TEXT,
                    provider_name TEXT,
                    created_at TEXT NOT NULL DEFAULT (datetime('now'))
                );
                CREATE TABLE IF NOT EXISTS sample_tags (
                    sample_id INTEGER NOT NULL REFERENCES samples(id) ON DELETE CASCADE,
                    tag TEXT NOT NULL,
                    PRIMARY KEY (sample_id, tag)
                );
                CREATE INDEX IF NOT EXISTS idx_samples_pack_genre ON samples(pack_genre);
                CREATE INDEX IF NOT EXISTS idx_samples_audio_key ON samples(audio_key);
                CREATE INDEX IF NOT EXISTS idx_sample_tags_tag ON sample_tags(tag);
                CREATE TABLE IF NOT EXISTS tag_hierarchy (
                    id TEXT PRIMARY KEY,
                    label TEXT NOT NULL,
                    parent_id TEXT,
                    dimension TEXT NOT NULL,
                    FOREIGN KEY (parent_id) REFERENCES tag_hierarchy(id)
                );
                CREATE TABLE IF NOT EXISTS sample_canonical_tags (
                    sample_id INTEGER NOT NULL REFERENCES samples(id) ON DELETE CASCADE,
                    hierarchy_tag_id TEXT NOT NULL REFERENCES tag_hierarchy(id),
                    source TEXT NOT NULL,
                    PRIMARY KEY (sample_id, hierarchy_tag_id)
                );
                CREATE INDEX IF NOT EXISTS idx_canonical_tag ON sample_canonical_tags(hierarchy_tag_id);
                CREATE TABLE IF NOT EXISTS unmapped_tags (
                    tag TEXT PRIMARY KEY,
                    sample_count INTEGER NOT NULL DEFAULT 0,
                    suggested_parent TEXT,
                    suggested_dimension TEXT,
                    reviewed INTEGER NOT NULL DEFAULT 0
                );
                CREATE TABLE IF NOT EXISTS user_edits (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    sample_id INTEGER NOT NULL REFERENCES samples(id) ON DELETE CASCADE,
                    field TEXT NOT NULL,
                    old_value TEXT,
                    new_value TEXT,
                    edited_at TEXT NOT NULL DEFAULT (datetime('now'))
                );
                CREATE TABLE IF NOT EXISTS sessions (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    name TEXT NOT NULL,
                    created_at TEXT NOT NULL DEFAULT (datetime('now')),
                    sample_count INTEGER NOT NULL DEFAULT 0
                );
                CREATE TABLE IF NOT EXISTS session_samples (
                    session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
                    sample_id INTEGER NOT NULL REFERENCES samples(id) ON DELETE CASCADE,
                    added_at TEXT NOT NULL DEFAULT (datetime('now')),
                    PRIMARY KEY (session_id, sample_id)
                );
                CREATE TABLE IF NOT EXISTS graph_presets (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    name TEXT NOT NULL UNIQUE,
                    config TEXT NOT NULL,
                    is_default INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL DEFAULT (datetime('now'))
                );
                """
            )
            self._seed_tag_hierarchy(conn)

    def _seed_tag_hierarchy(self, conn: sqlite3.Connection) -> None:
        row = conn.execute("SELECT COUNT(*) AS c FROM tag_hierarchy").fetchone()
        if row and int(row["c"]) > 0:
            return
        for node in seed_nodes():
            conn.execute(
                "INSERT INTO tag_hierarchy (id, label, parent_id, dimension) VALUES (?, ?, ?, ?)",
                (node.id, node.label, node.parent_id, node.dimension),
            )
        conn.commit()

    def _seed_graph_presets(self, conn: sqlite3.Connection) -> None:
        row = conn.execute("SELECT COUNT(*) AS c FROM graph_presets").fetchone()
        if row and int(row["c"]) > 0:
            return
        builtins = [
            (
                "Genre Map",
                {
                    "colorBy": "genre",
                    "activeEdges": {"genre": True, "key": True, "bpm": False, "pack": False, "tag": False},
                    "filters": {},
                },
                1,
            ),
            (
                "Key Circle",
                {
                    "colorBy": "key",
                    "activeEdges": {"genre": False, "key": True, "bpm": False, "pack": False, "tag": False},
                    "filters": {},
                },
                0,
            ),
            (
                "BPM Spectrum",
                {
                    "colorBy": "type",
                    "activeEdges": {"genre": False, "key": False, "bpm": True, "pack": False, "tag": False},
                    "filters": {},
                },
                0,
            ),
            (
                "Producer Network",
                {
                    "colorBy": "pack",
                    "activeEdges": {"genre": False, "key": False, "bpm": False, "pack": True, "tag": False},
                    "filters": {},
                },
                0,
            ),
        ]
        for name, cfg, is_def in builtins:
            conn.execute(
                "INSERT INTO graph_presets (name, config, is_default) VALUES (?, ?, ?)",
                (name, json.dumps(cfg), is_def),
            )
        conn.commit()

    def load_tag_hierarchy(self) -> TagHierarchy:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT id, label, parent_id, dimension FROM tag_hierarchy"
            ).fetchall()
        dict_rows = [
            {
                "id": r["id"],
                "label": r["label"],
                "parent_id": r["parent_id"],
                "dimension": r["dimension"],
            }
            for r in rows
        ]
        return TagHierarchy.from_db_rows(dict_rows)

    def upsert_sample(
        self,
        *,
        splice_file_hash: str | None,
        local_path: str,
        filename: str | None,
        audio_key: str | None,
        bpm: int | None,
        duration_ms: int | None,
        sample_type: str,
        pack_name: str | None,
        pack_genre: str | None,
        provider_name: str | None,
        tags: list[str],
    ) -> int:
        with self._connect() as conn:
            if splice_file_hash:
                conn.execute(
                    """
                    INSERT INTO samples (
                        splice_file_hash, local_path, filename, audio_key, bpm,
                        duration_ms, sample_type, pack_name, pack_genre, provider_name
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(splice_file_hash) DO UPDATE SET
                        local_path = excluded.local_path,
                        filename = excluded.filename,
                        audio_key = excluded.audio_key,
                        bpm = excluded.bpm,
                        duration_ms = excluded.duration_ms,
                        sample_type = excluded.sample_type,
                        pack_name = excluded.pack_name,
                        pack_genre = excluded.pack_genre,
                        provider_name = excluded.provider_name
                    """,
                    (
                        splice_file_hash,
                        local_path,
                        filename,
                        audio_key,
                        bpm,
                        duration_ms,
                        sample_type,
                        pack_name,
                        pack_genre,
                        provider_name,
                    ),
                )
                row = conn.execute(
                    "SELECT id FROM samples WHERE splice_file_hash = ?",
                    (splice_file_hash,),
                ).fetchone()
            else:
                conn.execute(
                    """
                    INSERT INTO samples (
                        splice_file_hash, local_path, filename, audio_key, bpm,
                        duration_ms, sample_type, pack_name, pack_genre, provider_name
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        None,
                        local_path,
                        filename,
                        audio_key,
                        bpm,
                        duration_ms,
                        sample_type,
                        pack_name,
                        pack_genre,
                        provider_name,
                    ),
                )
                row = conn.execute(
                    "SELECT id FROM samples WHERE rowid = last_insert_rowid()"
                ).fetchone()
            assert row is not None
            sample_id = int(row["id"])
            conn.execute("DELETE FROM sample_tags WHERE sample_id = ?", (sample_id,))
            for tag in tags:
                conn.execute(
                    "INSERT OR IGNORE INTO sample_tags (sample_id, tag) VALUES (?, ?)",
                    (sample_id, tag),
                )
            conn.commit()
        self.sync_canonical_tags_for_sample(sample_id, tags, "splice")
        return sample_id

    def count_samples(self) -> int:
        with self._connect() as conn:
            row = conn.execute("SELECT COUNT(*) AS c FROM samples").fetchone()
            return int(row["c"]) if row else 0

    def get_sample_by_id(self, sample_id: int) -> SampleRow | None:
        with self._connect() as conn:
            row = conn.execute("SELECT * FROM samples WHERE id = ?", (sample_id,)).fetchone()
            if row is None:
                return None
            tags = [
                r["tag"]
                for r in conn.execute(
                    "SELECT tag FROM sample_tags WHERE sample_id = ? ORDER BY tag",
                    (sample_id,),
                ).fetchall()
            ]
            return self._row_to_sample(row, tags)

    def get_all_samples(self) -> list[SampleRow]:
        with self._connect() as conn:
            rows = conn.execute("SELECT * FROM samples ORDER BY id").fetchall()
            tag_rows = conn.execute(
                "SELECT sample_id, tag FROM sample_tags ORDER BY sample_id, tag"
            ).fetchall()
        tags_by_id: dict[int, list[str]] = {}
        for tr in tag_rows:
            tags_by_id.setdefault(int(tr["sample_id"]), []).append(str(tr["tag"]))
        return [self._row_to_sample(r, tags_by_id.get(int(r["id"]), [])) for r in rows]

    def get_sample_ids_by_raw_tag(self, tag: str) -> list[int]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT sample_id FROM sample_tags WHERE tag = ?",
                (tag.strip().lower(),),
            ).fetchall()
        return [int(r["sample_id"]) for r in rows]

    def sync_canonical_tags_for_sample(
        self,
        sample_id: int,
        tags: list[str],
        source: str,
        hierarchy: TagHierarchy | None = None,
    ) -> None:
        h = hierarchy or self.load_tag_hierarchy()
        canonical_ids: set[str] = set()
        for raw in tags:
            ids = h.node_ids_with_ancestors(raw)
            if ids:
                canonical_ids.update(ids)

        with self._connect() as conn:
            conn.execute("DELETE FROM sample_canonical_tags WHERE sample_id = ?", (sample_id,))
            for hid in canonical_ids:
                conn.execute(
                    """
                    INSERT OR IGNORE INTO sample_canonical_tags
                    (sample_id, hierarchy_tag_id, source) VALUES (?, ?, ?)
                    """,
                    (sample_id, hid, source),
                )
            conn.commit()

    def rebuild_unmapped_tags(self) -> None:
        h = self.load_tag_hierarchy()
        reviewed: dict[str, int] = {}
        with self._connect() as conn:
            for row in conn.execute(
                "SELECT tag, reviewed FROM unmapped_tags WHERE reviewed = 1"
            ).fetchall():
                reviewed[str(row["tag"])] = 1
            conn.execute("DELETE FROM unmapped_tags")
        tag_counts: dict[str, int] = {}
        for sample in self.get_all_samples():
            for raw in sample.tags:
                key = raw.strip().lower()
                if not key or h.resolve_leaf_id(key):
                    continue
                tag_counts[key] = tag_counts.get(key, 0) + 1
        with self._connect() as conn:
            for tag, count in tag_counts.items():
                sample_ids = self.get_sample_ids_by_raw_tag(tag)
                co: list[str] = []
                if sample_ids:
                    first = self.get_sample_by_id(sample_ids[0])
                    if first:
                        co = first.tags
                sug = h.suggest_placement(tag, co_tags=co)[0]
                rev = reviewed.get(tag, 0)
                conn.execute(
                    """
                    INSERT INTO unmapped_tags
                    (tag, sample_count, suggested_parent, suggested_dimension, reviewed)
                    VALUES (?, ?, ?, ?, ?)
                    """,
                    (tag, count, sug.parent_id, sug.dimension, rev),
                )
            conn.commit()

    def rebuild_all_canonical_tags(self) -> None:
        h = self.load_tag_hierarchy()
        with self._connect() as conn:
            conn.execute("DELETE FROM sample_canonical_tags")
            conn.commit()
        for sample in self.get_all_samples():
            self.sync_canonical_tags_for_sample(sample.id, sample.tags, "splice", hierarchy=h)
        self.rebuild_unmapped_tags()

    def list_hierarchy_nodes(self) -> list[dict[str, Any]]:
        return self.load_tag_hierarchy().to_tree_list()

    def add_hierarchy_node(
        self,
        *,
        node_id: str | None,
        label: str,
        parent_id: str | None,
        dimension: str,
        raw_aliases: list[str] | None = None,
    ) -> str:
        nid = node_id or default_node_id_for_label(label, dimension, parent_id)
        with self._connect() as conn:
            conn.execute(
                """
                INSERT OR REPLACE INTO tag_hierarchy (id, label, parent_id, dimension)
                VALUES (?, ?, ?, ?)
                """,
                (nid, label, parent_id, dimension),
            )
            conn.commit()
        h = self.load_tag_hierarchy()
        h.add_node(HierarchyNode(id=nid, label=label, parent_id=parent_id, dimension=dimension), raw_aliases)
        if raw_aliases:
            for alias in raw_aliases:
                for sid in self.get_sample_ids_by_raw_tag(alias):
                    sample = self.get_sample_by_id(sid)
                    if sample:
                        self.sync_canonical_tags_for_sample(
                            sid, sample.tags, "splice", hierarchy=h
                        )
        self.rebuild_unmapped_tags()
        return nid

    def list_unmapped_tags(self, reviewed_only: bool = False) -> list[dict[str, Any]]:
        with self._connect() as conn:
            if reviewed_only:
                rows = conn.execute(
                    "SELECT * FROM unmapped_tags WHERE reviewed = 1 ORDER BY tag"
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT * FROM unmapped_tags WHERE reviewed = 0 ORDER BY sample_count DESC, tag"
                ).fetchall()
        return [dict(r) for r in rows]

    def dismiss_unmapped_tag(self, tag: str) -> None:
        with self._connect() as conn:
            conn.execute(
                "UPDATE unmapped_tags SET reviewed = 1 WHERE tag = ?",
                (tag.strip().lower(),),
            )
            conn.commit()

    def autocomplete_tags(self, prefix: str, limit: int = 20) -> list[str]:
        q = prefix.strip().lower()
        if not q:
            return []
        with self._connect() as conn:
            raw_rows = conn.execute(
                "SELECT DISTINCT tag FROM sample_tags WHERE tag LIKE ? ORDER BY tag LIMIT ?",
                (f"{q}%", limit),
            ).fetchall()
            hier_rows = conn.execute(
                "SELECT label FROM tag_hierarchy WHERE LOWER(label) LIKE ? ORDER BY label LIMIT ?",
                (f"{q}%", limit),
            ).fetchall()
        seen: set[str] = set()
        out: list[str] = []
        for r in hier_rows:
            val = str(r["label"])
            if val not in seen:
                seen.add(val)
                out.append(val)
        for r in raw_rows:
            val = str(r["tag"])
            if val not in seen:
                seen.add(val)
                out.append(val)
        return sorted(out)[:limit]

    def update_sample_tags(self, sample_id: int, tags: list[str], source: str = "user") -> SampleRow | None:
        sample = self.get_sample_by_id(sample_id)
        if sample is None:
            return None
        old_tags = json.dumps(sample.tags)
        new_tags = [t.strip().lower() for t in tags if t.strip()]
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO user_edits (sample_id, field, old_value, new_value)
                VALUES (?, 'tags', ?, ?)
                """,
                (sample_id, old_tags, json.dumps(new_tags)),
            )
            conn.execute("DELETE FROM sample_tags WHERE sample_id = ?", (sample_id,))
            for tag in new_tags:
                conn.execute(
                    "INSERT OR IGNORE INTO sample_tags (sample_id, tag) VALUES (?, ?)",
                    (sample_id, tag),
                )
            conn.commit()
        self.sync_canonical_tags_for_sample(sample_id, new_tags, source)
        return self.get_sample_by_id(sample_id)

    def update_sample_fields(
        self,
        sample_id: int,
        *,
        audio_key: str | None = None,
        bpm: int | None = None,
    ) -> SampleRow | None:
        sample = self.get_sample_by_id(sample_id)
        if sample is None:
            return None
        with self._connect() as conn:
            if audio_key is not None:
                conn.execute(
                    """
                    INSERT INTO user_edits (sample_id, field, old_value, new_value)
                    VALUES (?, 'audio_key', ?, ?)
                    """,
                    (sample_id, sample.audio_key or "", audio_key),
                )
                conn.execute(
                    "UPDATE samples SET audio_key = ? WHERE id = ?",
                    (audio_key, sample_id),
                )
            if bpm is not None:
                conn.execute(
                    """
                    INSERT INTO user_edits (sample_id, field, old_value, new_value)
                    VALUES (?, 'bpm', ?, ?)
                    """,
                    (sample_id, str(sample.bpm or ""), str(bpm)),
                )
                conn.execute("UPDATE samples SET bpm = ? WHERE id = ?", (bpm, sample_id))
            conn.commit()
        return self.get_sample_by_id(sample_id)

    def undo_last_edit(self, sample_id: int) -> SampleRow | None:
        with self._connect() as conn:
            row = conn.execute(
                """
                SELECT id, field, old_value FROM user_edits
                WHERE sample_id = ? ORDER BY id DESC LIMIT 1
                """,
                (sample_id,),
            ).fetchone()
            if row is None:
                return self.get_sample_by_id(sample_id)
            edit_id = int(row["id"])
            field = str(row["field"])
            old_value = row["old_value"]
            if field == "tags":
                tags = json.loads(old_value or "[]")
                conn.execute("DELETE FROM sample_tags WHERE sample_id = ?", (sample_id,))
                for tag in tags:
                    conn.execute(
                        "INSERT OR IGNORE INTO sample_tags (sample_id, tag) VALUES (?, ?)",
                        (sample_id, tag),
                    )
            elif field == "audio_key":
                conn.execute(
                    "UPDATE samples SET audio_key = ? WHERE id = ?",
                    (old_value or None, sample_id),
                )
            elif field == "bpm":
                bpm_val = int(old_value) if old_value else None
                conn.execute("UPDATE samples SET bpm = ? WHERE id = ?", (bpm_val, sample_id))
            conn.execute("DELETE FROM user_edits WHERE id = ?", (edit_id,))
            conn.commit()
        sample = self.get_sample_by_id(sample_id)
        if sample:
            self.sync_canonical_tags_for_sample(sample_id, sample.tags, "user")
        return sample

    def get_canonical_tags_by_sample(self) -> dict[int, list[str]]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT sample_id, hierarchy_tag_id FROM sample_canonical_tags"
            ).fetchall()
        out: dict[int, list[str]] = {}
        for r in rows:
            out.setdefault(int(r["sample_id"]), []).append(str(r["hierarchy_tag_id"]))
        return out

    def create_session(self, name: str) -> int:
        with self._connect() as conn:
            conn.execute("INSERT INTO sessions (name) VALUES (?)", (name,))
            row = conn.execute("SELECT id FROM sessions WHERE rowid = last_insert_rowid()").fetchone()
            conn.commit()
            return int(row["id"])

    def list_sessions(self) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute("SELECT * FROM sessions ORDER BY created_at DESC").fetchall()
        return [dict(r) for r in rows]

    def get_session(self, session_id: int) -> dict[str, Any] | None:
        with self._connect() as conn:
            row = conn.execute("SELECT * FROM sessions WHERE id = ?", (session_id,)).fetchone()
            if row is None:
                return None
            sample_ids = [
                int(r["sample_id"])
                for r in conn.execute(
                    "SELECT sample_id FROM session_samples WHERE session_id = ?",
                    (session_id,),
                ).fetchall()
            ]
        data = dict(row)
        data["sample_ids"] = sample_ids
        return data

    def add_samples_to_session(self, session_id: int, sample_ids: list[int]) -> None:
        with self._connect() as conn:
            for sid in sample_ids:
                conn.execute(
                    """
                    INSERT OR IGNORE INTO session_samples (session_id, sample_id)
                    VALUES (?, ?)
                    """,
                    (session_id, sid),
                )
            count = conn.execute(
                "SELECT COUNT(*) AS c FROM session_samples WHERE session_id = ?",
                (session_id,),
            ).fetchone()
            conn.execute(
                "UPDATE sessions SET sample_count = ? WHERE id = ?",
                (int(count["c"]), session_id),
            )
            conn.commit()

    def delete_session(self, session_id: int) -> None:
        with self._connect() as conn:
            conn.execute("DELETE FROM sessions WHERE id = ?", (session_id,))
            conn.commit()

    def get_session_sample_ids(self, session_id: int) -> set[int]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT sample_id FROM session_samples WHERE session_id = ?",
                (session_id,),
            ).fetchall()
        return {int(r["sample_id"]) for r in rows}

    def save_preset(self, name: str, config: dict[str, Any], is_default: bool = False) -> int:
        with self._connect() as conn:
            if is_default:
                conn.execute("UPDATE graph_presets SET is_default = 0")
            conn.execute(
                """
                INSERT INTO graph_presets (name, config, is_default) VALUES (?, ?, ?)
                ON CONFLICT(name) DO UPDATE SET config = excluded.config,
                    is_default = excluded.is_default
                """,
                (name, json.dumps(config), 1 if is_default else 0),
            )
            row = conn.execute("SELECT id FROM graph_presets WHERE name = ?", (name,)).fetchone()
            conn.commit()
            return int(row["id"])

    def list_presets(self) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute("SELECT * FROM graph_presets ORDER BY name").fetchall()
        out = []
        for r in rows:
            out.append(
                {
                    "id": int(r["id"]),
                    "name": r["name"],
                    "config": json.loads(r["config"]),
                    "is_default": bool(r["is_default"]),
                }
            )
        return out

    def get_preset(self, preset_id: int) -> dict[str, Any] | None:
        with self._connect() as conn:
            row = conn.execute("SELECT * FROM graph_presets WHERE id = ?", (preset_id,)).fetchone()
        if row is None:
            return None
        return {
            "id": int(row["id"]),
            "name": row["name"],
            "config": json.loads(row["config"]),
            "is_default": bool(row["is_default"]),
        }

    def get_default_preset(self) -> dict[str, Any] | None:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM graph_presets WHERE is_default = 1 LIMIT 1"
            ).fetchone()
        if row is None:
            return None
        return {
            "id": int(row["id"]),
            "name": row["name"],
            "config": json.loads(row["config"]),
            "is_default": True,
        }

    def delete_preset(self, preset_id: int) -> None:
        with self._connect() as conn:
            conn.execute("DELETE FROM graph_presets WHERE id = ?", (preset_id,))
            conn.commit()

    def set_default_preset(self, preset_id: int) -> None:
        with self._connect() as conn:
            conn.execute("UPDATE graph_presets SET is_default = 0")
            conn.execute(
                "UPDATE graph_presets SET is_default = 1 WHERE id = ?",
                (preset_id,),
            )
            conn.commit()

    @staticmethod
    def _row_to_sample(row: sqlite3.Row, tags: list[str]) -> SampleRow:
        return SampleRow(
            id=int(row["id"]),
            splice_file_hash=row["splice_file_hash"],
            local_path=row["local_path"],
            filename=row["filename"],
            audio_key=row["audio_key"],
            bpm=row["bpm"],
            duration_ms=row["duration_ms"],
            sample_type=row["sample_type"],
            pack_name=row["pack_name"],
            pack_genre=row["pack_genre"],
            provider_name=row["provider_name"],
            tags=tags,
        )
