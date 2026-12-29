"""CLAP embedding generation."""

from __future__ import annotations

import logging
import sys
import time
from collections.abc import Callable
from pathlib import Path

import numpy as np
import torch
from transformers import ClapModel, ClapProcessor

from samplegraph.config import SAMPLEGRAPH_DB_PATH
from samplegraph.database import Database
from samplegraph.ml.audio import load_audio
from samplegraph.ml.constants import (
    CLAP_HF_MODEL_ID,
    CLAP_MODEL_REGISTRY_ID,
    DEFAULT_BATCH_SIZE,
    EMBEDDING_DIM,
    MODELS_DIR,
    TARGET_SAMPLE_RATE,
)

logger = logging.getLogger(__name__)


def _l2_normalize(matrix: np.ndarray) -> np.ndarray:
    norms = np.linalg.norm(matrix, axis=1, keepdims=True)
    norms = np.maximum(norms, 1e-12)
    return matrix / norms


class CLAPEncoder:
    MODEL_ID = CLAP_HF_MODEL_ID

    def __init__(self, device: str | None = None, cache_dir: Path | None = None) -> None:
        if device is None:
            if torch.cuda.is_available():
                device = "cuda"
            elif torch.backends.mps.is_available():
                device = "mps"
            else:
                device = "cpu"
        self.device = device
        cache = cache_dir or (MODELS_DIR / "hf_cache")
        cache.mkdir(parents=True, exist_ok=True)
        self.processor = ClapProcessor.from_pretrained(self.MODEL_ID, cache_dir=str(cache))
        self.model = ClapModel.from_pretrained(self.MODEL_ID, cache_dir=str(cache))
        self.model.eval()
        self.model.to(self.device)

    def encode_audio_batch(
        self, waveforms: list[torch.Tensor], sr: int = TARGET_SAMPLE_RATE
    ) -> np.ndarray:
        if not waveforms:
            return np.zeros((0, EMBEDDING_DIM), dtype=np.float32)
        audio_np = [w.detach().cpu().numpy() for w in waveforms]
        inputs = self.processor(
            audio=audio_np,
            sampling_rate=sr,
            return_tensors="pt",
            padding=True,
        )
        inputs = {k: v.to(self.device) for k, v in inputs.items()}
        with torch.no_grad():
            features = self.model.get_audio_features(**inputs)
        if hasattr(features, "pooler_output") and features.pooler_output is not None:
            tensor = features.pooler_output
        elif isinstance(features, torch.Tensor):
            tensor = features
        else:
            raise TypeError(f"unexpected audio feature type: {type(features)}")
        arr = tensor.cpu().numpy().astype(np.float32)
        return _l2_normalize(arr)

    def encode_text(self, texts: list[str]) -> np.ndarray:
        if not texts:
            return np.zeros((0, EMBEDDING_DIM), dtype=np.float32)
        inputs = self.processor(text=texts, return_tensors="pt", padding=True)
        inputs = {k: v.to(self.device) for k, v in inputs.items()}
        with torch.no_grad():
            features = self.model.get_text_features(**inputs)
        if hasattr(features, "pooler_output") and features.pooler_output is not None:
            tensor = features.pooler_output
        elif isinstance(features, torch.Tensor):
            tensor = features
        else:
            raise TypeError(f"unexpected text feature type: {type(features)}")
        arr = tensor.cpu().numpy().astype(np.float32)
        return _l2_normalize(arr)


def embed_all_samples(
    db: Database,
    encoder: CLAPEncoder,
    *,
    model_id: str = CLAP_MODEL_REGISTRY_ID,
    batch_size: int = DEFAULT_BATCH_SIZE,
    progress_cb: Callable[[int, int], None] | None = None,
) -> int:
    db.ensure_model_registered(model_id, CLAP_HF_MODEL_ID, EMBEDDING_DIM)
    pending = db.get_unembedded_sample_ids(model_id)
    total = len(pending)
    if total == 0:
        return 0

    embedded = 0
    batch_waveforms: list[torch.Tensor] = []
    batch_ids: list[int] = []

    def flush() -> None:
        nonlocal embedded
        if not batch_ids:
            return
        vectors = encoder.encode_audio_batch(batch_waveforms)
        for sid, vec in zip(batch_ids, vectors, strict=True):
            db.store_embedding(sid, model_id, vec)
        embedded += len(batch_ids)
        batch_waveforms.clear()
        batch_ids.clear()
        if progress_cb:
            progress_cb(embedded, total)

    for sid in pending:
        sample = db.get_sample_by_id(sid)
        if sample is None:
            continue
        waveform = load_audio(sample.local_path)
        if waveform is None:
            continue
        batch_ids.append(sid)
        batch_waveforms.append(waveform)
        if len(batch_ids) >= batch_size:
            flush()
    flush()
    return embedded


def _print_progress(done: int, total: int) -> None:
    pct = 100.0 * done / total if total else 100.0
    print(f"Embedded {done}/{total} ({pct:.1f}%)", flush=True)


def main() -> int:
    logging.basicConfig(level=logging.INFO)
    db = Database(SAMPLEGRAPH_DB_PATH)
    db.create_tables()
    if db.count_samples() == 0:
        print(
            "No samples in the database. Ingest samples via the desktop app before running embed.",
            file=sys.stderr,
        )
        return 1

    print("Loading CLAP model...", flush=True)
    encoder = CLAPEncoder()
    start = time.time()
    count = embed_all_samples(db, encoder, progress_cb=_print_progress)
    elapsed = time.time() - start
    print(f"Done. Embedded {count} samples in {elapsed:.1f}s.", flush=True)
    from samplegraph.ml.projection import compute_and_store_pca

    pca_info = compute_and_store_pca(db, CLAP_MODEL_REGISTRY_ID)
    count = pca_info.get("count", 0)
    variance = pca_info.get("explained_variance")
    print(f"PCA: {count} samples, variance={variance}", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
