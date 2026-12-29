"""Parse musical key + quality from Splice-style sample filenames."""

from __future__ import annotations

import re
from dataclasses import dataclass

_FLAT_TO_SHARP = {
    "eb": "d#",
    "bb": "a#",
    "db": "c#",
    "gb": "f#",
    "ab": "g#",
}


@dataclass(frozen=True)
class ParsedKey:
    pitch: str
    quality: str | None


def _normalize_pitch(letter: str, accidental: str | None) -> str | None:
    base = letter.lower()
    if not accidental:
        return base
    acc = accidental.lower()
    if acc == "#":
        return f"{base}#"
    if acc == "b":
        token = f"{base}b"
        return _FLAT_TO_SHARP.get(token, None)
    return None


def _parse_pitch_token(token: str) -> str | None:
    token = token.strip()
    if not token or not token[0].isalpha():
        return None
    letter = token[0]
    accidental = token[1] if len(token) > 1 and token[1] in "#b" else None
    return _normalize_pitch(letter, accidental)


def parse_key_from_filename(filename: str) -> ParsedKey | None:
    base = filename.rsplit("/", 1)[-1].rsplit("\\", 1)[-1]
    stem = base.rsplit(".", 1)[0]
    tail = stem.rsplit("_", 1)[-1]
    for segment in (tail, stem):
        lower = segment.lower()
        for suffix, quality in (
            ("major", "major"),
            ("minor", "minor"),
            ("maj", "major"),
            ("min", "minor"),
        ):
            if not lower.endswith(suffix):
                continue
            key_part = lower[: -len(suffix)]
            pitch = _parse_pitch_token(key_part)
            if pitch:
                return ParsedKey(pitch=pitch, quality=quality)
    return None


_KEY_GROUP_RE = re.compile(r"^([a-g]#?)(\|(major|minor))?$")


def key_group_id(pitch: str | None, quality: str | None) -> str:
    """Group key for graph edges and filters.
    Bare pitch (no quality) defaults to major so 'G' and 'G Major' are equivalent."""
    if not pitch:
        return ""
    if quality:
        return f"{pitch}|{quality}"
    return f"{pitch}|major"