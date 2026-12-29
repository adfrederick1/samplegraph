"""Embedding vector storage."""

from __future__ import annotations

import json

import numpy as np

_EMBEDDING_DTYPE = np.float32


def _normalize_rows(matrix: np.ndarray) -> np.ndarray:
    norms = np.linalg.norm(matrix, axis=1, keepdims=True)
    return matrix / np.maximum(norms, 1e-12)


class EmbeddingRepository:
    """Embedding CRUD mixed into Database."""

    def ensure_embedding_schema(self) -> None:
        """Add PCA columns on existing databases."""
        with self._connect() as conn:  # type: ignore[attr-defined]
            emb_cols = {
                row[1] for row in conn.execute("PRAGMA table_info(sample_embeddings)")
            }
            for col in ("pca_x", "pca_y", "pca_z"):
                if col not in emb_cols:
                    conn.execute(f"ALTER TABLE sample_embeddings ADD COLUMN {col} REAL")
            model_cols = {
                row[1] for row in conn.execute("PRAGMA table_info(embedding_models)")
            }
            if "pca_explained_variance" not in model_cols:
                conn.execute(
                    "ALTER TABLE embedding_models ADD COLUMN pca_explained_variance TEXT"
                )
            conn.commit()

    def ensure_model_registered(
        self, model_id: str, model_name: str, embedding_dim: int
    ) -> None:
        with self._connect() as conn:  # type: ignore[attr-defined]
            conn.execute(
                """
                INSERT INTO embedding_models (id, model_name, embedding_dim)
                VALUES (?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    model_name = excluded.model_name,
                    embedding_dim = excluded.embedding_dim
                """,
                (model_id, model_name, embedding_dim),
            )
            conn.commit()

    def store_embedding(self, sample_id: int, model_id: str, vector: np.ndarray) -> None:
        vec = np.asarray(vector, dtype=_EMBEDDING_DTYPE).reshape(-1)
        blob = vec.tobytes()
        with self._connect() as conn:  # type: ignore[attr-defined]
            conn.execute(
                """
                INSERT INTO sample_embeddings (sample_id, model_id, vector)
                VALUES (?, ?, ?)
                ON CONFLICT(sample_id, model_id) DO UPDATE SET vector = excluded.vector
                """,
                (sample_id, model_id, blob),
            )
            conn.commit()

    def get_embedding(self, sample_id: int, model_id: str) -> np.ndarray | None:
        with self._connect() as conn:  # type: ignore[attr-defined]
            row = conn.execute(
                """
                SELECT vector, m.embedding_dim
                FROM sample_embeddings e
                JOIN embedding_models m ON m.id = e.model_id
                WHERE e.sample_id = ? AND e.model_id = ?
                """,
                (sample_id, model_id),
            ).fetchone()
        if row is None:
            return None
        dim = int(row["embedding_dim"])
        return np.frombuffer(row["vector"], dtype=_EMBEDDING_DTYPE, count=dim).copy()

    def get_all_embeddings(self, model_id: str) -> dict[int, np.ndarray]:
        with self._connect() as conn:  # type: ignore[attr-defined]
            rows = conn.execute(
                """
                SELECT e.sample_id, e.vector, m.embedding_dim
                FROM sample_embeddings e
                JOIN embedding_models m ON m.id = e.model_id
                WHERE e.model_id = ?
                """,
                (model_id,),
            ).fetchall()
        out: dict[int, np.ndarray] = {}
        for row in rows:
            dim = int(row["embedding_dim"])
            sid = int(row["sample_id"])
            out[sid] = np.frombuffer(row["vector"], dtype=_EMBEDDING_DTYPE, count=dim).copy()
        return out

    def find_similar(
        self, sample_id: int, model_id: str, k: int = 5
    ) -> list[tuple[int, float]]:
        query = self.get_embedding(sample_id, model_id)
        if query is None:
            return []
        all_emb = self.get_all_embeddings(model_id)
        other_ids: list[int] = []
        rows: list[np.ndarray] = []
        for sid, vec in all_emb.items():
            if sid == sample_id:
                continue
            other_ids.append(sid)
            rows.append(vec)
        if not other_ids:
            return []
        matrix = _normalize_rows(np.stack(rows, axis=0))
        q = query / max(float(np.linalg.norm(query)), 1e-12)
        scores = matrix @ q
        k = min(k, len(scores))
        top_idx = np.argpartition(-scores, kth=k - 1)[:k]
        top_idx = top_idx[np.argsort(-scores[top_idx])]
        return [(other_ids[int(i)], float(scores[int(i)])) for i in top_idx]

    def store_pca_positions(
        self,
        model_id: str,
        positions: dict[int, tuple[float, float, float]],
    ) -> None:
        with self._connect() as conn:  # type: ignore[attr-defined]
            for sid, (x, y, z) in positions.items():
                conn.execute(
                    """
                    UPDATE sample_embeddings
                    SET pca_x = ?, pca_y = ?, pca_z = ?
                    WHERE sample_id = ? AND model_id = ?
                    """,
                    (x, y, z, sid, model_id),
                )
            conn.commit()

    def get_pca_positions(self, model_id: str) -> dict[int, tuple[float, float, float]]:
        with self._connect() as conn:  # type: ignore[attr-defined]
            rows = conn.execute(
                """
                SELECT sample_id, pca_x, pca_y, pca_z
                FROM sample_embeddings
                WHERE model_id = ?
                  AND pca_x IS NOT NULL
                  AND pca_y IS NOT NULL
                  AND pca_z IS NOT NULL
                """,
                (model_id,),
            ).fetchall()
        out: dict[int, tuple[float, float, float]] = {}
        for row in rows:
            out[int(row["sample_id"])] = (
                float(row["pca_x"]),
                float(row["pca_y"]),
                float(row["pca_z"]),
            )
        return out

    def set_pca_explained_variance(self, model_id: str, ratios: list[float]) -> None:
        payload = json.dumps([float(x) for x in ratios])
        with self._connect() as conn:  # type: ignore[attr-defined]
            conn.execute(
                """
                UPDATE embedding_models SET pca_explained_variance = ? WHERE id = ?
                """,
                (payload, model_id),
            )
            conn.commit()

    def get_pca_explained_variance(self, model_id: str) -> list[float] | None:
        with self._connect() as conn:  # type: ignore[attr-defined]
            row = conn.execute(
                "SELECT pca_explained_variance FROM embedding_models WHERE id = ?",
                (model_id,),
            ).fetchone()
        if row is None or row["pca_explained_variance"] is None:
            return None
        return [float(x) for x in json.loads(str(row["pca_explained_variance"]))]

    def count_embeddings(self, model_id: str) -> int:
        with self._connect() as conn:  # type: ignore[attr-defined]
            row = conn.execute(
                "SELECT COUNT(*) AS c FROM sample_embeddings WHERE model_id = ?",
                (model_id,),
            ).fetchone()
        return int(row["c"]) if row else 0

    def get_unembedded_sample_ids(self, model_id: str) -> list[int]:
        with self._connect() as conn:  # type: ignore[attr-defined]
            rows = conn.execute(
                """
                SELECT s.id FROM samples s
                LEFT JOIN sample_embeddings e
                    ON e.sample_id = s.id AND e.model_id = ?
                WHERE e.sample_id IS NULL
                ORDER BY s.id
                """,
                (model_id,),
            ).fetchall()
        return [int(r["id"]) for r in rows]