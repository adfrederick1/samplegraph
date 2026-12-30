"""Export CLAP audio encoder and classifier heads to ONNX for Rust inference."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

import numpy as np
import torch
from torch import nn
from transformers import ClapModel, ClapProcessor

from samplegraph.ml.constants import (
    CLAP_HF_MODEL_ID,
    DIMENSIONS,
    HEADS_DIR,
    MODELS_DIR,
    PREDICTION_THRESHOLD,
)
from samplegraph.ml.evaluate import _load_head
from samplegraph.tag_hierarchy import TagHierarchy

ONNX_DIR = MODELS_DIR / "onnx"


class ClapAudioOnnxWrapper(nn.Module):
    """ONNX-friendly wrapper around CLAP audio feature + projection with L2 norm."""

    def __init__(self, model: ClapModel) -> None:
        super().__init__()
        self.model = model

    def forward(self, input_features: torch.Tensor, is_longer: torch.Tensor) -> torch.Tensor:
        features = self.model.get_audio_features(input_features=input_features, is_longer=is_longer)
        if hasattr(features, "pooler_output") and features.pooler_output is not None:
            tensor = features.pooler_output
        elif isinstance(features, torch.Tensor):
            tensor = features
        else:
            raise TypeError(f"unexpected audio feature type: {type(features)}")
        norms = torch.linalg.norm(tensor, dim=-1, keepdim=True).clamp(min=1e-12)
        return tensor / norms


def _dump_preprocess_config(processor: ClapProcessor, out_path: Path) -> None:
    fe = processor.feature_extractor
    payload: dict[str, Any] = {
        "feature_size": fe.feature_size,
        "sampling_rate": fe.sampling_rate,
        "hop_length": fe.hop_length,
        "max_length_s": fe.max_length_s,
        "fft_window_size": fe.fft_window_size,
        "nb_max_samples": fe.nb_max_samples,
        "nb_max_frames": int(fe.nb_max_samples // fe.hop_length + 1),
        "frequency_min": fe.frequency_min,
        "frequency_max": fe.frequency_max,
        "padding_value": fe.padding_value,
        "truncation": fe.truncation,
        "padding": fe.padding,
        "top_db": fe.top_db,
        "deterministic_rng_seed": 42,
        "mel_filters": fe.mel_filters.tolist(),
        "mel_filters_slaney": fe.mel_filters_slaney.tolist(),
    }
    out_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")


def export_clap(cache_dir: Path | None, onnx_dir: Path) -> Path:
    onnx_dir.mkdir(parents=True, exist_ok=True)
    cache = cache_dir or (MODELS_DIR / "hf_cache")
    cache.mkdir(parents=True, exist_ok=True)

    processor = ClapProcessor.from_pretrained(CLAP_HF_MODEL_ID, cache_dir=str(cache))
    model = ClapModel.from_pretrained(CLAP_HF_MODEL_ID, cache_dir=str(cache))
    model.eval()

    wrapper = ClapAudioOnnxWrapper(model)
    wrapper.eval()

    dummy_features = torch.randn(1, 1, 1001, 64, dtype=torch.float32)
    dummy_longer = torch.tensor([[False]], dtype=torch.bool)

    clap_path = onnx_dir / "clap_audio.onnx"
    torch.onnx.export(
        wrapper,
        (dummy_features, dummy_longer),
        str(clap_path),
        input_names=["input_features", "is_longer"],
        output_names=["embedding"],
        dynamic_axes={
            "input_features": {0: "batch"},
            "is_longer": {0: "batch"},
            "embedding": {0: "batch"},
        },
        opset_version=17,
    )

    preprocess_path = onnx_dir / "clap_preprocess.json"
    _dump_preprocess_config(processor, preprocess_path)
    return clap_path


def export_classifier_heads(onnx_dir: Path, device: str) -> list[Path]:
    onnx_dir.mkdir(parents=True, exist_ok=True)
    hierarchy = TagHierarchy.from_seed()
    written: list[Path] = []

    for dim in DIMENSIONS:
        ckpt = HEADS_DIR / f"{dim}.pt"
        if not ckpt.is_file():
            print(f"skip {dim}: missing {ckpt}", file=sys.stderr)
            continue
        head, encoder = _load_head(ckpt, hierarchy, device)
        head_cpu = head.cpu()
        head_cpu.eval()

        dummy = torch.randn(1, 512, dtype=torch.float32)
        onnx_path = onnx_dir / f"{dim}.onnx"
        torch.onnx.export(
            head_cpu,
            dummy,
            str(onnx_path),
            input_names=["embedding"],
            output_names=["logits"],
            dynamic_axes={"embedding": {0: "batch"}, "logits": {0: "batch"}},
            opset_version=17,
        )

        labels_path = onnx_dir / f"{dim}_labels.json"
        labels_payload = {
            "dimension": dim,
            "threshold": PREDICTION_THRESHOLD,
            "class_ids": list(encoder.classes_),
            "class_labels": list(encoder.class_labels_),
        }
        labels_path.write_text(json.dumps(labels_payload, indent=2), encoding="utf-8")
        written.append(onnx_path)
    return written


def export_all(*, cache_dir: Path | None = None, onnx_dir: Path | None = None) -> None:
    out = onnx_dir or ONNX_DIR
    export_clap(cache_dir, out)
    device = "cpu"
    export_classifier_heads(out, device)
    print(f"ONNX artifacts written to {out}", flush=True)


def main() -> int:
    parser = argparse.ArgumentParser(description="Export CLAP and classifier heads to ONNX")
    parser.add_argument("--onnx-dir", type=Path, default=ONNX_DIR)
    parser.add_argument("--cache-dir", type=Path, default=None)
    args = parser.parse_args()
    try:
        export_all(cache_dir=args.cache_dir, onnx_dir=args.onnx_dir)
    except OSError as exc:
        print(str(exc), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())