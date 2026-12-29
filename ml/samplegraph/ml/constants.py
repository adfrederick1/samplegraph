"""ML pipeline constants."""

from __future__ import annotations

import json
from pathlib import Path

from samplegraph.config import REPO_ROOT

_SHARED_DEFAULTS = json.loads((REPO_ROOT / "shared" / "defaults.json").read_text(encoding="utf-8"))

CLAP_HF_MODEL_ID = "laion/clap-htsat-unfused"
CLAP_MODEL_REGISTRY_ID: str = _SHARED_DEFAULTS["defaultModelId"]
EMBEDDING_DIM = 512
TARGET_SAMPLE_RATE = 48_000
MAX_AUDIO_DURATION_S = 10.0
SPLIT_SEED = 42
TRAIN_TEST_RATIO = 0.2
MAX_PER_PACK_PER_EPOCH = 200
DEFAULT_EPOCHS = 40
PREDICTION_THRESHOLD = 0.2
DEFAULT_BATCH_SIZE = 16

MODELS_DIR = Path(REPO_ROOT) / "models"
HEADS_DIR = MODELS_DIR / "heads"
METRICS_DIR = MODELS_DIR / "metrics"
SPLIT_PATH = HEADS_DIR / "split.json"

DIMENSIONS = ("genre", "instrument", "role", "fx", "character")
HIDDEN_DIM_LARGE = 256
HIDDEN_DIM_SMALL = 128
