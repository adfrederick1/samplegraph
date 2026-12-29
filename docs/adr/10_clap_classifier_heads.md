# ADR 10: Pretrained CLAP Embeddings and Pack-Stratified Classifier Heads

## Status

Accepted

## Context

Phase 5 adds sonic similarity and auto-tagging. We have ~4,300 Splice samples with rich metadata but severe pack skew (for example, a single KSHMR drums pack is roughly one quarter of the library). Training an audio encoder from scratch on this corpus would overfit pack-specific timbre rather than genre or instrument semantics.

Alternatives considered:

1. **Train waveform CNN/transformer end-to-end** with a decoder or multilabel heads on raw audio.
2. **Use pretrained CLAP (laion/clap-htsat-unfused)** as a frozen encoder and train thin MLP heads only.
3. **Logistic regression on CLAP vectors** without neural heads.

## Decision

Use **frozen CLAP** (512-dimensional, L2-normalized audio embeddings) stored in SQLite (`sample_embeddings`). Train **one multilabel MLP head per tag-hierarchy dimension** (genre, instrument, role, fx, character) with hierarchical multi-hot targets and class-weighted BCE loss.

Evaluation uses a **pack-stratified train/test split**: entire packs are held out for test except single-pack genres with 30+ samples, where we split within-pack 80/20 and record those packs in the split manifest. Training caps each pack to 200 samples per epoch to limit KSHMR/droplets dominance.

CLAP weights are Apache 2.0; training code lives under `backend/samplegraph/ml/`; checkpoints under repo-root `models/heads/` (gitignored).

## Consequences

- Runtime inference for tagging reuses cached embeddings plus small MLPs (suitable for later ONNX export per ADR 05).
- Graph similarity edges and API routes are deferred until this pipeline is validated via `make train` and `make evaluate`.
- Full-library embedding is batch-only (`make embed`); first run downloads ~600 MB of CLAP weights.
- Pack-stratified metrics are pessimistic but honest for unseen packs (the non-Splice ingestion scenario).