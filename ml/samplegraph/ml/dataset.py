"""Pack-stratified splits and hierarchical label encoding."""

from __future__ import annotations

import json
import random
from collections import defaultdict
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import numpy as np

from samplegraph.database import SampleRow
from samplegraph.ml.constants import SPLIT_SEED, TRAIN_TEST_RATIO
from samplegraph.tag_hierarchy import TagHierarchy


@dataclass
class DataSplit:
    train_ids: list[int]
    test_ids: list[int]
    val_ids: list[int]
    within_pack_split_packs: list[str] = field(default_factory=list)
    seed: int = SPLIT_SEED

    def to_dict(self) -> dict[str, Any]:
        return {
            "seed": self.seed,
            "train_ids": self.train_ids,
            "test_ids": self.test_ids,
            "val_ids": self.val_ids,
            "within_pack_split_packs": self.within_pack_split_packs,
        }

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> DataSplit:
        return cls(
            train_ids=[int(x) for x in data["train_ids"]],
            test_ids=[int(x) for x in data["test_ids"]],
            val_ids=[int(x) for x in data.get("val_ids", [])],
            within_pack_split_packs=list(data.get("within_pack_split_packs", [])),
            seed=int(data.get("seed", SPLIT_SEED)),
        )


def save_split(split: DataSplit, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(split.to_dict(), indent=2), encoding="utf-8")


def load_split(path: Path) -> DataSplit:
    return DataSplit.from_dict(json.loads(path.read_text(encoding="utf-8")))


class PackStratifiedSplitter:
    """Assign whole packs to train or test; split within pack when genre has one pack."""

    def __init__(
        self,
        test_ratio: float = TRAIN_TEST_RATIO,
        val_pack_ratio: float = 0.1,
        seed: int = SPLIT_SEED,
        min_genre_for_both_splits: int = 30,
    ) -> None:
        self.test_ratio = test_ratio
        self.val_pack_ratio = val_pack_ratio
        self.seed = seed
        self.min_genre_for_both_splits = min_genre_for_both_splits

    def split(self, samples: list[SampleRow]) -> DataSplit:
        rng = random.Random(self.seed)
        by_pack: dict[str, list[SampleRow]] = defaultdict(list)
        for s in samples:
            pack = (s.pack_name or "__unknown__").strip()
            by_pack[pack].append(s)

        genre_to_packs: dict[str, set[str]] = defaultdict(set)
        for pack, rows in by_pack.items():
            genres = {r.pack_genre or "unknown" for r in rows}
            for g in genres:
                genre_to_packs[g].add(pack)

        within_pack: list[str] = []
        within_train: list[int] = []
        test_ids: list[int] = []

        packs_for_greedy: list[tuple[str, list[SampleRow]]] = []

        for pack, rows in by_pack.items():
            genre = rows[0].pack_genre or "unknown"
            if len(genre_to_packs[genre]) == 1 and len(rows) >= self.min_genre_for_both_splits:
                within_pack.append(pack)
                ids = [r.id for r in rows]
                rng.shuffle(ids)
                cut = int(len(ids) * (1.0 - self.test_ratio))
                within_train.extend(ids[:cut])
                test_ids.extend(ids[cut:])
            else:
                packs_for_greedy.append((pack, rows))

        total_greedy = sum(len(rows) for _, rows in packs_for_greedy)
        target_test = int(total_greedy * self.test_ratio)
        rng.shuffle(packs_for_greedy)
        test_count = 0
        test_packs: set[str] = set()

        for pack, rows in sorted(packs_for_greedy, key=lambda x: -len(x[1])):
            if test_count < target_test:
                test_packs.add(pack)
                test_count += len(rows)

        train_pack_names = {p for p, _ in packs_for_greedy if p not in test_packs}
        train_pack_list = sorted(train_pack_names)
        rng.shuffle(train_pack_list)
        if train_pack_list:
            n_val_packs = max(1, int(len(train_pack_list) * self.val_pack_ratio))
        else:
            n_val_packs = 0
        val_packs = set(train_pack_list[:n_val_packs])

        val_ids: list[int] = []
        greedy_train: list[int] = []
        for pack, rows in packs_for_greedy:
            ids = [r.id for r in rows]
            if pack in test_packs:
                test_ids.extend(ids)
                continue
            if pack in val_packs:
                val_ids.extend(ids)
            else:
                greedy_train.extend(ids)

        train_ids = sorted(set(within_train + greedy_train) - set(val_ids))
        test_ids = sorted(set(test_ids))
        val_ids = sorted(set(val_ids))

        return DataSplit(
            train_ids=train_ids,
            test_ids=test_ids,
            val_ids=val_ids,
            within_pack_split_packs=sorted(within_pack),
            seed=self.seed,
        )


class HierarchicalLabelEncoder:
    """Multi-hot labels with ancestor bits for one hierarchy dimension."""

    def __init__(
        self,
        hierarchy: TagHierarchy,
        dimension: str,
        sample_to_tags: dict[int, list[str]],
        min_positive_samples: int = 5,
    ) -> None:
        self.hierarchy = hierarchy
        self.dimension = dimension
        self.class_to_index_: dict[str, int] = {}
        counts: dict[str, int] = defaultdict(int)
        for tag_ids in sample_to_tags.values():
            for tid in self._tags_in_dimension(tag_ids):
                counts[tid] += 1

        candidate_ids = sorted(
            nid
            for nid, node in hierarchy.nodes.items()
            if node.dimension == dimension and counts.get(nid, 0) >= min_positive_samples
        )
        if not candidate_ids:
            candidate_ids = sorted(
                nid
                for nid, node in hierarchy.nodes.items()
                if node.dimension == dimension and counts.get(nid, 0) > 0
            )

        self.classes_: list[str] = candidate_ids
        self.class_to_index_ = {cid: i for i, cid in enumerate(self.classes_)}
        self.class_labels_ = [
            hierarchy.nodes[cid].label if cid in hierarchy.nodes else cid for cid in self.classes_
        ]

        n = len(self.classes_)
        weights = np.ones(n, dtype=np.float32)
        total = max(len(sample_to_tags), 1)
        for i, cid in enumerate(self.classes_):
            pos = counts.get(cid, 0)
            if pos > 0:
                weights[i] = total / (pos * n)
        if n > 0 and weights.sum() > 0:
            scaled = weights / np.maximum(weights.mean(), 1e-6)
            self.class_weights_ = np.clip(scaled, 0.25, 10.0).astype(np.float32)
        else:
            self.class_weights_ = np.ones(n, dtype=np.float32)

    def _tags_in_dimension(self, tag_ids: list[str]) -> set[str]:
        out: set[str] = set()
        for tid in tag_ids:
            if tid not in self.hierarchy.nodes:
                continue
            for node in self.hierarchy.path_to_root(tid):
                if node.dimension == self.dimension:
                    out.add(node.id)
        return out

    def _expand_tag_ids(self, tag_ids: list[str]) -> set[str]:
        out: set[str] = set()
        for tid in self._tags_in_dimension(tag_ids):
            if tid in self.class_to_index_:
                out.add(tid)
        return out

    def transform_sample(self, tag_ids: list[str]) -> np.ndarray:
        vec = np.zeros(len(self.classes_), dtype=np.float32)
        for tid in self._expand_tag_ids(tag_ids):
            idx = self.class_to_index_.get(tid)
            if idx is not None:
                vec[idx] = 1.0
        return vec

    def transform_many(
        self, sample_ids: list[int], sample_to_tags: dict[int, list[str]]
    ) -> np.ndarray:
        return np.stack(
            [self.transform_sample(sample_to_tags.get(sid, [])) for sid in sample_ids],
            axis=0,
        )

    def to_dict(self) -> dict[str, Any]:
        return {
            "dimension": self.dimension,
            "classes": self.classes_,
            "class_labels": self.class_labels_,
            "class_weights": self.class_weights_.tolist(),
        }

    @classmethod
    def from_dict(cls, data: dict[str, Any], hierarchy: TagHierarchy) -> HierarchicalLabelEncoder:
        enc = cls.__new__(cls)
        enc.hierarchy = hierarchy
        enc.dimension = str(data["dimension"])
        enc.classes_ = list(data["classes"])
        enc.class_labels_ = list(data["class_labels"])
        enc.class_to_index_ = {cid: i for i, cid in enumerate(enc.classes_)}
        enc.class_weights_ = np.asarray(data["class_weights"], dtype=np.float32)
        return enc


def subsample_train_ids_by_pack(
    train_ids: list[int],
    samples_by_id: dict[int, SampleRow],
    max_per_pack: int,
    rng: random.Random,
) -> list[int]:
    by_pack: dict[str, list[int]] = defaultdict(list)
    for sid in train_ids:
        row = samples_by_id[sid]
        pack = (row.pack_name or "__unknown__").strip()
        by_pack[pack].append(sid)
    out: list[int] = []
    for ids in by_pack.values():
        if len(ids) <= max_per_pack:
            out.extend(ids)
        else:
            out.extend(rng.sample(ids, max_per_pack))
    return out
