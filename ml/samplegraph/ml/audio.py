"""Audio loading for embedding."""

from __future__ import annotations

import logging
from pathlib import Path

import soundfile as sf
import torch

from samplegraph.ml.constants import MAX_AUDIO_DURATION_S, TARGET_SAMPLE_RATE

logger = logging.getLogger(__name__)


def load_audio(
    path: str | Path,
    target_sr: int = TARGET_SAMPLE_RATE,
    max_duration_s: float = MAX_AUDIO_DURATION_S,
) -> torch.Tensor | None:
    """Load mono waveform, resample, pad or truncate to fixed length."""
    p = Path(path)
    if not p.is_file():
        logger.warning("missing audio file: %s", p)
        return None
    try:
        data, sr = sf.read(str(p), dtype="float32", always_2d=True)
    except (OSError, RuntimeError, sf.LibsndfileError) as exc:
        logger.warning("failed to load %s: %s", p, exc)
        return None

    waveform = torch.from_numpy(data.T)
    if waveform.shape[0] > 1:
        waveform = waveform.mean(dim=0, keepdim=True)
    if sr != target_sr:
        import torchaudio

        waveform = torchaudio.functional.resample(waveform, sr, target_sr)

    max_samples = int(max_duration_s * target_sr)
    if waveform.shape[1] > max_samples:
        waveform = waveform[:, :max_samples]
    elif waveform.shape[1] < max_samples:
        pad = max_samples - waveform.shape[1]
        waveform = torch.nn.functional.pad(waveform, (0, pad))

    return waveform.squeeze(0)
