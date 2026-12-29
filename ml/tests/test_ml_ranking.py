"""Top-k ranking metric unit tests."""

from __future__ import annotations

import numpy as np

from samplegraph.ml.ranking_eval import compute_topk_metrics


def test_compute_topk_sample_hit():
    probs = np.array([[0.9, 0.1, 0.05]], dtype=np.float32)
    y_true = np.array([[1.0, 0.0, 1.0]], dtype=np.float32)
    m = compute_topk_metrics(probs, y_true, k_values=(1, 3))
    assert m["sample_hit_at_1"] == 1.0
    assert m["label_recall_at_3"] == 1.0
