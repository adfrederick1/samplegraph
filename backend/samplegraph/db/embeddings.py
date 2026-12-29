"""Embedding vector storage."""

from __future__ import annotations

import numpy as np

_EMBEDDING_DTYPE = np.float32


class EmbeddingRepository:
    """Embedding CRUD mixed into Database."""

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