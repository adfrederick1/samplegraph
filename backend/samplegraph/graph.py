"""Build force-graph node/link payloads from sample metadata."""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Callable
from typing import Any

from samplegraph.database import SampleRow

VALID_EDGE_TYPES = frozenset({"genre", "key", "bpm", "pack", "tag"})

_MAX_FULL_CLIQUE = 32
_SPARSE_CAP = 140
_SPARSE_EDGES_PER_NODE = 3

ConnectGroup = Callable[[list[int], str], None]
AddEdge = Callable[[int, int, str], None]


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


def make_connect_group(add_edge: AddEdge) -> ConnectGroup:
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

    return connect_group


def _genre_edges(samples: list[SampleRow], connect_group: ConnectGroup) -> None:
    by_genre: dict[str, list[int]] = defaultdict(list)
    for s in samples:
        if s.pack_genre:
            by_genre[s.pack_genre].append(s.id)
    for ids in by_genre.values():
        connect_group(ids, "genre")


def _key_edges(samples: list[SampleRow], connect_group: ConnectGroup) -> None:
    by_key: dict[str, list[int]] = defaultdict(list)
    for s in samples:
        if s.audio_key:
            by_key[s.audio_key].append(s.id)
    for ids in by_key.values():
        connect_group(ids, "key")


def _pack_edges(samples: list[SampleRow], add_edge: AddEdge) -> None:
    by_pack: dict[str, list[int]] = defaultdict(list)
    for s in samples:
        if s.pack_name:
            by_pack[s.pack_name].append(s.id)
    for ids in by_pack.values():
        for i in range(len(ids)):
            for j in range(i + 1, min(i + 4, len(ids))):
                add_edge(ids[i], ids[j], "pack")


def _bpm_edges(samples: list[SampleRow], add_edge: AddEdge, tolerance: int) -> None:
    with_bpm = sorted(
        [s for s in samples if s.bpm and s.bpm > 0],
        key=lambda s: s.bpm or 0,
    )
    for i, s1 in enumerate(with_bpm):
        b1 = s1.bpm or 0
        for s2 in with_bpm[i + 1 :]:
            b2 = s2.bpm or 0
            if b2 - b1 > tolerance:
                break
            add_edge(s1.id, s2.id, "bpm")


def _tag_edges(samples: list[SampleRow], add_edge: AddEdge) -> None:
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


def _run_genre(samples, connect_group, _add_edge, _tol):
    _genre_edges(samples, connect_group)


def _run_key(samples, connect_group, _add_edge, _tol):
    _key_edges(samples, connect_group)


def _run_pack(samples, _cg, add_edge, _tol):
    _pack_edges(samples, add_edge)


def _run_bpm(samples, _cg, add_edge, tol):
    _bpm_edges(samples, add_edge, tol)


def _run_tag(samples, _cg, add_edge, _tol):
    _tag_edges(samples, add_edge)


_EDGE_BUILDERS: dict[str, Callable[..., None]] = {
    "genre": _run_genre,
    "key": _run_key,
    "pack": _run_pack,
    "bpm": _run_bpm,
    "tag": _run_tag,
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

        connect_group = make_connect_group(add_edge)
        for edge_type in active:
            builder = _EDGE_BUILDERS.get(edge_type)
            if builder:
                builder(samples, connect_group, add_edge, self.BPM_TOLERANCE)

        links = list(edge_map.values())
        return {"nodes": nodes, "links": links}
