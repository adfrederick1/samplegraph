"""Machine learning: CLAP embeddings and tag classifier heads."""

from __future__ import annotations

ML_AVAILABLE = False

try:
    import numpy  # noqa: F401
    import sklearn  # noqa: F401
    import torch  # noqa: F401
    import transformers  # noqa: F401

    ML_AVAILABLE = True
except ImportError:
    pass

__all__ = ["ML_AVAILABLE"]
