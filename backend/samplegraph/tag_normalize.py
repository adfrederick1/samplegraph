"""Shared raw tag string normalization."""

from __future__ import annotations


def normalize_raw_tag(raw: str) -> str:
    return raw.strip().lower()
