# ADR 13: LUFS-based volume normalization with median calibration

## Status

Accepted

## Context

Splice sample packs are mastered at wildly different loudness levels.  Playing
back samples sequentially without normalization causes jarring volume jumps.
The options considered were:

- **Peak normalization**: scale so the loudest sample in each file hits 0 dBFS.
  Simple but perceptually inaccurate -- a file with a single transient spike
  reads as "loud" but sounds quiet.
- **ReplayGain**: album/track gain based on perceived loudness.  Well-known,
  but designed for music tracks, not short samples.  Requires a scan of the
  full file.
- **EBU R128 integrated loudness (LUFS)**: broadcast-standard loudness
  measurement.  Perceptually accurate, well-specified, and has a mature Rust
  implementation (`ebur128` crate).

## Decision

1. Use EBU R128 integrated loudness (LUFS) via the `ebur128` crate with
   `Mode::I` (integrated loudness over the full file).

2. Calibrate a per-library target loudness: on first launch, sample ~100
   random WAV files from the user's library, measure their LUFS, and take the
   median as the target.  This avoids hardcoding a target that may not match
   the user's sample collection.

3. Persist the calibrated target LUFS in the `app_metadata` SQLite table so it
   survives restarts and is only recalibrated if the row is deleted.

4. Per-sample gain: `10^((target_lufs - sample_lufs) / 20)`, clamped to the
   range 0.1..4.0 (roughly -20 dB to +12 dB) to prevent extreme amplification
   of near-silent files or extreme attenuation.

5. LUFS values are cached per sample in `AppState.lufs_cache` to avoid
   re-measuring on repeat playback.

6. All audio formats (WAV, MP3, FLAC via rodio; AIFF via symphonia) decode to
   a unified `DecodedPcm` struct before LUFS measurement, so the normalization
   path is format-agnostic.

## Consequences

- Playback volume is perceptually consistent across packs and formats.
- First launch pays a one-time calibration cost (~100 file decodes, a few
  seconds).  Subsequent launches read the persisted target.
- The 0.1..4.0 gain clamp means extremely quiet files will still be quieter
  than the target, and extremely loud files will still be louder.  This is
  intentional -- unbounded gain causes clipping and distortion.
- The median-based target adapts to the user's library.  A library of quiet
  acoustic samples will get a lower target than a library of loud EDM samples.
- If the user adds a large batch of samples at a very different loudness level,
  the existing calibration may drift.  Recalibration can be triggered by
  deleting the `app_metadata` row (no UI for this yet).
