"""Canonical tag hierarchy: tree logic and placement suggestions."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from samplegraph.tag_seed import RAW_ALIASES, SEED_NODE_ROWS

DIMENSIONS = ("genre", "instrument", "role", "fx", "character")


@dataclass(frozen=True)
class HierarchyNode:
    id: str
    label: str
    parent_id: str | None
    dimension: str

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "label": self.label,
            "parent_id": self.parent_id,
            "dimension": self.dimension,
        }


@dataclass(frozen=True)
class SuggestedPlacement:
    parent_id: str | None
    dimension: str
    confidence: float
    reason: str


def _slug(text: str) -> str:
    s = text.strip().lower().replace("&", "and")
    for ch in " /'":
        s = s.replace(ch, "_")
    while "__" in s:
        s = s.replace("__", "_")
    return s.strip("_")


def seed_nodes() -> list[HierarchyNode]:
    return [
        HierarchyNode(id=r[0], label=r[1], parent_id=r[2], dimension=r[3]) for r in SEED_NODE_ROWS
    ]


@dataclass
class TagHierarchy:
    """In-memory hierarchy with alias lookup."""

    nodes: dict[str, HierarchyNode] = field(default_factory=dict)
    aliases: dict[str, str] = field(default_factory=dict)

    @classmethod
    def from_seed(cls) -> TagHierarchy:
        h = cls()
        for node in seed_nodes():
            h.nodes[node.id] = node
            h.aliases[_slug(node.label)] = node.id
            h.aliases[node.label.lower()] = node.id
        for raw, node_id in RAW_ALIASES.items():
            h.aliases[raw.strip().lower()] = node_id
        return h

    @classmethod
    def from_db_rows(cls, rows: list[dict[str, Any]]) -> TagHierarchy:
        h = cls.from_seed()
        for row in rows:
            node = HierarchyNode(
                id=str(row["id"]),
                label=str(row["label"]),
                parent_id=row.get("parent_id"),
                dimension=str(row["dimension"]),
            )
            h.nodes[node.id] = node
            h.aliases[node.label.lower()] = node.id
        return h

    def add_node(self, node: HierarchyNode, raw_aliases: list[str] | None = None) -> None:
        if node.parent_id and node.parent_id not in self.nodes:
            raise ValueError(f"unknown parent_id {node.parent_id}")
        self.nodes[node.id] = node
        self.aliases[node.label.lower()] = node.id
        if raw_aliases:
            for a in raw_aliases:
                self.aliases[a.strip().lower()] = node.id

    def resolve_leaf_id(self, raw_tag: str) -> str | None:
        key = raw_tag.strip().lower()
        if key in self.aliases:
            return self.aliases[key]
        slug = _slug(key)
        for node_id, node in self.nodes.items():
            if _slug(node.label) == slug:
                return node_id
        return None

    def path_to_root(self, leaf_id: str) -> list[HierarchyNode]:
        path: list[HierarchyNode] = []
        current: str | None = leaf_id
        seen: set[str] = set()
        while current and current not in seen:
            seen.add(current)
            node = self.nodes.get(current)
            if node is None:
                break
            path.append(node)
            current = node.parent_id
        path.reverse()
        return path

    def normalize_tag(self, raw_tag: str) -> list[HierarchyNode]:
        leaf = self.resolve_leaf_id(raw_tag)
        if leaf is None:
            return []
        return self.path_to_root(leaf)

    def node_ids_with_ancestors(self, raw_tag: str) -> list[str]:
        return [n.id for n in self.normalize_tag(raw_tag)]

    def get_ancestors(self, tag_id: str) -> list[str]:
        path = self.path_to_root(tag_id)
        return [n.id for n in path[:-1]]

    def get_descendants(self, tag_id: str) -> list[str]:
        out: list[str] = []

        def walk(parent: str) -> None:
            for nid, node in self.nodes.items():
                if node.parent_id == parent:
                    out.append(nid)
                    walk(nid)

        walk(tag_id)
        return out

    def expanded_filter_ids(self, selected_ids: list[str]) -> set[str]:
        expanded: set[str] = set()
        for sid in selected_ids:
            expanded.add(sid)
            expanded.update(self.get_descendants(sid))
        return expanded

    def suggest_placement(
        self,
        raw_tag: str,
        co_tags: list[str] | None = None,
    ) -> list[SuggestedPlacement]:
        raw = raw_tag.strip().lower()
        suggestions: list[SuggestedPlacement] = []

        for parent_label, parent_id in (
            ("house", "genre.house"),
            ("hip hop", "genre.hip_hop"),
            ("trap", "genre.trap"),
            ("pop", "genre.pop"),
            ("electronic", "genre.electronic"),
            ("drums", "instrument.drums"),
            ("synth", "instrument.synth"),
        ):
            if parent_label in raw and parent_id in self.nodes:
                suggestions.append(
                    SuggestedPlacement(
                        parent_id=parent_id,
                        dimension=self.nodes[parent_id].dimension,
                        confidence=0.75,
                        reason=f"contains '{parent_label}'",
                    )
                )

        if co_tags:
            dim_counts: dict[str, int] = {}
            parent_counts: dict[str, int] = {}
            for ct in co_tags:
                leaf = self.resolve_leaf_id(ct)
                if not leaf:
                    continue
                path = self.path_to_root(leaf)
                if not path:
                    continue
                dim_counts[path[-1].dimension] = dim_counts.get(path[-1].dimension, 0) + 1
                if len(path) >= 2:
                    pid = path[-2].id
                    parent_counts[pid] = parent_counts.get(pid, 0) + 1
            if parent_counts:
                best_parent = max(parent_counts, key=parent_counts.get)
                suggestions.append(
                    SuggestedPlacement(
                        parent_id=best_parent,
                        dimension=self.nodes[best_parent].dimension,
                        confidence=0.6,
                        reason="co-occurrence with mapped tags",
                    )
                )
            elif dim_counts:
                best_dim = max(dim_counts, key=dim_counts.get)
                suggestions.append(
                    SuggestedPlacement(
                        parent_id=None,
                        dimension=best_dim,
                        confidence=0.4,
                        reason="co-tag dimension hint",
                    )
                )

        if not suggestions:
            suggestions.append(
                SuggestedPlacement(
                    parent_id=None,
                    dimension="genre",
                    confidence=0.2,
                    reason="default",
                )
            )

        seen: set[tuple[str | None, str]] = set()
        unique: list[SuggestedPlacement] = []
        for s in sorted(suggestions, key=lambda x: -x.confidence):
            key = (s.parent_id, s.dimension)
            if key in seen:
                continue
            seen.add(key)
            unique.append(s)
        return unique

    def to_tree_list(self) -> list[dict[str, Any]]:
        return [n.to_dict() for n in sorted(self.nodes.values(), key=lambda n: n.id)]


def default_node_id_for_label(label: str, dimension: str, parent_id: str | None) -> str:
    base = _slug(label)
    return f"{dimension}.{base}" if not base.startswith(f"{dimension}.") else base
