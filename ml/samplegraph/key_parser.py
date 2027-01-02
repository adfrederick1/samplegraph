"""Parse musical key + quality from sample filenames."""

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

_CONF_BARE = 0
_CONF_SHORT = 1
_CONF_EXPLICIT = 2

_TOKEN_SPLIT = re.compile(r"[_\-\s.]+")


@dataclass(frozen=True)
class ParsedKey:
    pitch: str
    quality: str | None


def _normalize_pitch(letter: str, accidental: str | None) -> str | None:
    base = letter.lower()
    if base < "a" or base > "g":
        return None
    if not accidental:
        return base
    if accidental == "#":
        return f"{base}#"
    if accidental == "b":
        return _FLAT_TO_SHARP.get(f"{base}b")
    return None


def _parse_pitch_prefix(token: str) -> tuple[str, int] | None:
    if not token or not token[0].isalpha():
        return None
    letter = token[0]
    consumed = 1
    accidental = None
    if len(token) > 1 and token[1] in "#b":
        accidental = token[1]
        consumed = 2
    pitch = _normalize_pitch(letter, accidental)
    if not pitch:
        return None
    return pitch, consumed


def _parse_quality_word(token: str) -> str | None:
    lower = token.lower()
    if lower in ("major", "maj"):
        return "major"
    if lower in ("minor", "min"):
        return "minor"
    return None


def _parse_quality_remainder(rest: str) -> tuple[str | None, int] | None:
    if rest == "":
        return None, _CONF_BARE
    word = _parse_quality_word(rest)
    if word:
        return word, _CONF_EXPLICIT
    if rest == "m":
        return "minor", _CONF_SHORT
    if rest == "M":
        return "major", _CONF_SHORT
    return None


def _parse_key_token(token: str) -> tuple[ParsedKey, int] | None:
    token = token.strip()
    if not token:
        return None
    prefix = _parse_pitch_prefix(token)
    if not prefix:
        return None
    pitch, consumed = prefix
    parsed_quality = _parse_quality_remainder(token[consumed:])
    if parsed_quality is None:
        return None
    quality, confidence = parsed_quality
    return ParsedKey(pitch=pitch, quality=quality), confidence


def _filename_stem(filename: str) -> str:
    base = filename.rsplit("/", 1)[-1].rsplit("\\", 1)[-1]
    return base.rsplit(".", 1)[0]


def _consider(
    best: tuple[int, int, ParsedKey] | None,
    confidence: int,
    index: int,
    parsed: ParsedKey,
) -> tuple[int, int, ParsedKey]:
    if best is not None:
        best_conf, best_idx, _ = best
        if confidence < best_conf or (confidence == best_conf and index < best_idx):
            return best
    return confidence, index, parsed


def parse_key_from_filename(filename: str) -> ParsedKey | None:
    """Parse a musical key from a sample filename using a full-token grammar."""
    tokens = [t for t in _TOKEN_SPLIT.split(_filename_stem(filename)) if t]
    best: tuple[int, int, ParsedKey] | None = None
    for i, token in enumerate(tokens):
        parsed = _parse_key_token(token)
        if parsed:
            key, confidence = parsed
            best = _consider(best, confidence, i, key)
        if i + 1 < len(tokens):
            prefix = _parse_pitch_prefix(token)
            if prefix:
                pitch, consumed = prefix
                if token[consumed:] == "":
                    quality = _parse_quality_word(tokens[i + 1])
                    if quality:
                        best = _consider(
                            best,
                            _CONF_EXPLICIT,
                            i + 1,
                            ParsedKey(pitch=pitch, quality=quality),
                        )
    if best is None:
        return None
    return best[2]


def key_group_id(pitch: str | None, quality: str | None) -> str:
    """Group key for graph edges and filters.
    Bare pitch (no quality) stays pitch-only so 'G' is not treated as G Major."""
    if not pitch:
        return ""
    if quality:
        return f"{pitch}|{quality}"
    return pitch
