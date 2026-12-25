"""Build force-graph node/link payloads from sample metadata."""

from __future__ import annotations

from collections import defaultdict
from typing import Any

from samplegraph.database import SampleRow

VALID_EDGE_TYPES = frozenset({"genre", "key", "bpm", "pack", "tag"})

# Full cliques within large genres/keys create 80k+ edges and freeze WebGL.
_MAX_FULL_CLIQUE = 32
_SPARSE_CAP = 140
_SPARSE_EDGES_PER_NODE = 3


def _display_name(sample: SampleRow) -> str:
    if sample.filename:
        return sample.filename
    return sample.local_path.rsplit("/", 1)[-1]


def _node_from_sample(sample: SampleRow) -> dict[str, Any]:
    return {
        "id": sample.id,
        "name": _display_name(sample),
        "key": sample.audio_key or "",
        "bpm": sample.bpm or 0,
        "type": sample.sample_type,
        "genre": sample.pack_genre or "unknown",
        "pack": sample.pack_name or "unknown",
        "tags": sample.tags,
        "path": sample.local_path,
    }


class GraphService:
    BPM_TOLERANCE = 5

    def build_graph(self, samples: list[SampleRow], edge_types: list[str]) -> dict[str, list[Any]]:
        active = [t for t in edge_types if t in VALID_EDGE_TYPES]
        if not active:
            active = ["genre", "key"]

        nodes = [_node_from_sample(s) for s in samples]
        id_set = {s.id for s in samples}

        edge_map: dict[tuple[int, int], dict[str, Any]] = {}

        def connect_group(ids: list[int], reason: str) -> None:
            n = len(ids)
            if n < 2:
                return
            if n <= _MAX_FULL_CLIQUE:
                for i in range(n):
                    for j in range(i + 1, n):
                        add_edge(ids[i], ids[j], reason)
                return
            capped = ids[:_SPARSE_CAP]
            nc = len(capped)
            for i in range(nc):
                for k in range(1, _SPARSE_EDGES_PER_NODE + 1):
                    j = (i * 7 + k * 11) % nc
                    if i != j:
                        add_edge(capped[i], capped[j], reason)

        def add_edge(a: int, b: int, reason: str) -> None:
            if a == b or a not in id_set or b not in id_set:
                return
            lo, hi = min(a, b), max(a, b)
            key = (lo, hi)
            existing = edge_map.get(key)
            if existing:
                if reason not in existing["reasons"]:
                    existing["reasons"].append(reason)
                    existing["strength"] += 1
            else:
                edge_map[key] = {
                    "source": lo,
                    "target": hi,
                    "reasons": [reason],
                    "strength": 1,
                }

        if "genre" in active:
            by_genre: dict[str, list[int]] = defaultdict(list)
            for s in samples:
                if s.pack_genre:
                    by_genre[s.pack_genre].append(s.id)
            for ids in by_genre.values():
                connect_group(ids, "genre")

        if "key" in active:
            by_key: dict[str, list[int]] = defaultdict(list)
            for s in samples:
                if s.audio_key:
                    by_key[s.audio_key].append(s.id)
            for ids in by_key.values():
                connect_group(ids, "key")

        if "pack" in active:
            by_pack: dict[str, list[int]] = defaultdict(list)
            for s in samples:
                if s.pack_name:
                    by_pack[s.pack_name].append(s.id)
            for ids in by_pack.values():
                for i in range(len(ids)):
                    for j in range(i + 1, min(i + 4, len(ids))):
                        add_edge(ids[i], ids[j], "pack")

        if "bpm" in active:
            with_bpm = sorted(
                [s for s in samples if s.bpm and s.bpm > 0],
                key=lambda s: s.bpm or 0,
            )
            for i, s1 in enumerate(with_bpm):
                b1 = s1.bpm or 0
                for s2 in with_bpm[i + 1 :]:
                    b2 = s2.bpm or 0
                    if b2 - b1 > self.BPM_TOLERANCE:
                        break
                    add_edge(s1.id, s2.id, "bpm")

        if "tag" in active:
            by_tag: dict[str, list[int]] = defaultdict(list)
            for s in samples:
                for tag in s.tags:
                    by_tag[tag].append(s.id)
            for ids in by_tag.values():
                if len(ids) < 2 or len(ids) > 80:
                    continue
                for i in range(len(ids)):
                    for j in range(i + 1, min(i + 3, len(ids))):
                        add_edge(ids[i], ids[j], "tag")

        links = list(edge_map.values())
        return {"nodes": nodes, "links": links}
