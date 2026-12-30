"""ONNX export and round-trip validation."""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import onnxruntime as ort
import pytest
import torch

from samplegraph.config import REPO_ROOT
from samplegraph.ml.constants import DIMENSIONS, HEADS_DIR, MODELS_DIR
from samplegraph.ml.embeddings import CLAPEncoder
from samplegraph.ml.evaluate import _load_head
from samplegraph.ml.export_onnx import export_all
from samplegraph.tag_hierarchy import TagHierarchy

ONNX_DIR_PATH = MODELS_DIR / "onnx"


@pytest.fixture(scope="module")
def onnx_artifacts() -> Path:
    if not HEADS_DIR.joinpath("genre.pt").is_file():
        pytest.skip("trained heads required (make train)")
    clap = ONNX_DIR_PATH / "clap_audio.onnx"
    if not clap.is_file():
        export_all(onnx_dir=ONNX_DIR_PATH)
    return ONNX_DIR_PATH


def test_export_clap_onnx(onnx_artifacts: Path) -> None:
    clap = onnx_artifacts / "clap_audio.onnx"
    preprocess = onnx_artifacts / "clap_preprocess.json"
    assert clap.is_file()
    assert preprocess.is_file()
    ort.InferenceSession(str(clap), providers=["CPUExecutionProvider"])


def test_export_heads_onnx(onnx_artifacts: Path) -> None:
    for dim in DIMENSIONS:
        head_onnx = onnx_artifacts / f"{dim}.onnx"
        labels = onnx_artifacts / f"{dim}_labels.json"
        if not head_onnx.is_file():
            pytest.skip(f"missing head export for {dim}")
        assert labels.is_file()
        ort.InferenceSession(str(head_onnx), providers=["CPUExecutionProvider"])
        meta = json.loads(labels.read_text(encoding="utf-8"))
        assert meta["dimension"] == dim
        assert meta["threshold"] == 0.2


def test_clap_round_trip(onnx_artifacts: Path) -> None:
    fixture_root = REPO_ROOT / "nonsplice_samples_test"
    if not fixture_root.is_dir():
        pytest.skip("nonsplice_samples_test not present")
    files = sorted(fixture_root.rglob("*.wav"))[:3]
    if len(files) < 1:
        pytest.skip("no wav fixtures")

    encoder = CLAPEncoder(device="cpu")
    session = ort.InferenceSession(
        str(onnx_artifacts / "clap_audio.onnx"),
        providers=["CPUExecutionProvider"],
    )

    from samplegraph.ml.audio import load_audio

    for path in files:
        wave_t = load_audio(path)
        if wave_t is None:
            continue
        np.random.seed(42)
        inputs = encoder.processor(
            audio=[wave_t.detach().cpu().numpy()],
            sampling_rate=48_000,
            return_tensors="pt",
            padding=True,
        )
        py_emb = encoder.encode_audio_batch([wave_t])

        ort_out = session.run(
            None,
            {
                "input_features": inputs["input_features"].numpy().astype(np.float32),
                "is_longer": inputs["is_longer"].numpy(),
            },
        )[0]
        np.testing.assert_allclose(py_emb[0], ort_out[0], atol=1e-4)


def test_head_round_trip(onnx_artifacts: Path) -> None:
    hierarchy = TagHierarchy.from_seed()
    x = torch.randn(4, 512, dtype=torch.float32)
    x_np = x.numpy().astype(np.float32)

    for dim in DIMENSIONS:
        ckpt = HEADS_DIR / f"{dim}.pt"
        onnx_path = onnx_artifacts / f"{dim}.onnx"
        if not ckpt.is_file() or not onnx_path.is_file():
            continue
        head, _enc = _load_head(ckpt, hierarchy, "cpu")
        with torch.no_grad():
            pt_logits = head(x).cpu().numpy()
        session = ort.InferenceSession(str(onnx_path), providers=["CPUExecutionProvider"])
        onnx_logits = session.run(None, {"embedding": x_np})[0]
        np.testing.assert_allclose(pt_logits, onnx_logits, atol=1e-4)