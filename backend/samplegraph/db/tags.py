"""Tag hierarchy, canonical mapping, and unmapped staging."""

from __future__ import annotations

from typing import Any

from samplegraph.tag_hierarchy import (
    HierarchyNode,
    TagHierarchy,
    default_node_id_for_label,
    seed_nodes,
)
from samplegraph.tag_normalize import normalize_raw_tag


class TagRepository:
    def load_tag_hierarchy(self) -> TagHierarchy:
        with self._connect() as conn:  # type: ignore[attr-defined]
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

        with self._connect() as conn:  # type: ignore[attr-defined]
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
        with self._connect() as conn:  # type: ignore[attr-defined]
            for row in conn.execute(
                "SELECT tag, reviewed FROM unmapped_tags WHERE reviewed = 1"
            ).fetchall():
                reviewed[str(row["tag"])] = 1
            conn.execute("DELETE FROM unmapped_tags")
            conn.commit()
        tag_counts: dict[str, int] = {}
        for sample in self.get_all_samples():  # type: ignore[attr-defined]
            for raw in sample.tags:
                key = normalize_raw_tag(raw)
                if not key or h.resolve_leaf_id(key):
                    continue
                tag_counts[key] = tag_counts.get(key, 0) + 1
        with self._connect() as conn:  # type: ignore[attr-defined]
            for tag, count in tag_counts.items():
                sample_ids = self.get_sample_ids_by_raw_tag(tag)  # type: ignore[attr-defined]
                co: list[str] = []
                if sample_ids:
                    first = self.get_sample_by_id(sample_ids[0])  # type: ignore[attr-defined]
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
        with self._connect() as conn:  # type: ignore[attr-defined]
            conn.execute("DELETE FROM sample_canonical_tags")
            conn.commit()
        for sample in self.get_all_samples():  # type: ignore[attr-defined]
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
        with self._connect() as conn:  # type: ignore[attr-defined]
            conn.execute(
                """
                INSERT OR REPLACE INTO tag_hierarchy (id, label, parent_id, dimension)
                VALUES (?, ?, ?, ?)
                """,
                (nid, label, parent_id, dimension),
            )
            conn.commit()
        h = self.load_tag_hierarchy()
        h.add_node(
            HierarchyNode(id=nid, label=label, parent_id=parent_id, dimension=dimension),
            raw_aliases,
        )
        if raw_aliases:
            for alias in raw_aliases:
                for sid in self.get_sample_ids_by_raw_tag(alias):  # type: ignore[attr-defined]
                    sample = self.get_sample_by_id(sid)  # type: ignore[attr-defined]
                    if sample:
                        self.sync_canonical_tags_for_sample(sid, sample.tags, "splice", hierarchy=h)
        self.rebuild_unmapped_tags()
        return nid

    def list_unmapped_tags(self, reviewed_only: bool = False) -> list[dict[str, Any]]:
        with self._connect() as conn:  # type: ignore[attr-defined]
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
        with self._connect() as conn:  # type: ignore[attr-defined]
            conn.execute(
                "UPDATE unmapped_tags SET reviewed = 1 WHERE tag = ?",
                (normalize_raw_tag(tag),),
            )
            conn.commit()

    def autocomplete_tags(self, prefix: str, limit: int = 20) -> list[str]:
        q = normalize_raw_tag(prefix)
        if not q:
            return []
        with self._connect() as conn:  # type: ignore[attr-defined]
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

    def get_canonical_tags_by_sample(self) -> dict[int, list[str]]:
        with self._connect() as conn:  # type: ignore[attr-defined]
            rows = conn.execute(
                "SELECT sample_id, hierarchy_tag_id FROM sample_canonical_tags"
            ).fetchall()
        out: dict[int, list[str]] = {}
        for r in rows:
            out.setdefault(int(r["sample_id"]), []).append(str(r["hierarchy_tag_id"]))
        return out

    def _seed_tag_hierarchy(self, conn) -> None:  # type: ignore[no-untyped-def]
        row = conn.execute("SELECT COUNT(*) AS c FROM tag_hierarchy").fetchone()
        if row and int(row["c"]) > 0:
            return
        for node in seed_nodes():
            conn.execute(
                "INSERT INTO tag_hierarchy (id, label, parent_id, dimension) VALUES (?, ?, ?, ?)",
                (node.id, node.label, node.parent_id, node.dimension),
            )
        conn.commit()
