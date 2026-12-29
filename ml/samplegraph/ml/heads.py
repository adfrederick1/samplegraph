"""Classifier heads on frozen CLAP embeddings."""

from __future__ import annotations

import torch
from torch import nn

from samplegraph.ml.constants import DIMENSIONS, EMBEDDING_DIM, HIDDEN_DIM_LARGE, HIDDEN_DIM_SMALL
from samplegraph.ml.dataset import HierarchicalLabelEncoder


class ClassifierHead(nn.Module):
    def __init__(
        self,
        input_dim: int,
        hidden_dim: int,
        num_classes: int,
        dropout: float = 0.3,
    ) -> None:
        super().__init__()
        self.net = nn.Sequential(
            nn.Linear(input_dim, hidden_dim),
            nn.ReLU(),
            nn.Dropout(dropout),
            nn.Linear(hidden_dim, num_classes),
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return self.net(x)


def hidden_dim_for_dimension(dimension: str) -> int:
    if dimension in ("genre", "instrument"):
        return HIDDEN_DIM_LARGE
    return HIDDEN_DIM_SMALL


def build_head(encoder: HierarchicalLabelEncoder) -> ClassifierHead:
    return ClassifierHead(
        input_dim=EMBEDDING_DIM,
        hidden_dim=hidden_dim_for_dimension(encoder.dimension),
        num_classes=len(encoder.classes_),
    )


def build_heads_for_encoders(
    encoders: dict[str, HierarchicalLabelEncoder],
) -> dict[str, ClassifierHead]:
    heads: dict[str, ClassifierHead] = {}
    for dim in DIMENSIONS:
        if dim in encoders and encoders[dim].classes_:
            heads[dim] = build_head(encoders[dim])
    return heads
