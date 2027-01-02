# ADR 19: Key quality and pitch filter hierarchy

## Status

Accepted

## Context

Musical keys are sample metadata (`samples.audio_key` and `samples.key_quality`),
not nodes in the five-dimension tag hierarchy from ADR 08. Splice stores pitch in
`audio_key` and major/minor in `chord_type`. Filenames also encode keys in mixed
forms (`Bm`, `AMin`, `EbMaj`, `C#M`, `c#_minor`).

The previous grouping treated any pitch with empty quality as major, so `B`,
`Bm`, and `Bmin` all collapsed into **B Major**. Filename parsing only matched
long suffixes on the last `_` segment, and Splice import ignored `chord_type`.

## Decision

1. **Unspecified pitch is its own group.** A sample tagged `B` with no quality
   stays `B`. It is not treated as B Major.
2. **Quality is stored when known.** Drag-in ingest writes filename quality.
   Splice import prefers `chord_type`, then falls back to the filename parser.
   Existing libraries backfill empty quality from filenames and, when present,
   from Splice `chord_type`.
3. **Filename parsing uses a full-token grammar.** Tokens are split on `_`, `-`,
   spaces, and `.`. A match must consume the whole token: pitch (`A-G`, optional
   `#` or flat `b`) plus an optional quality word (`major` / `minor` / `maj` /
   `min`, case-insensitive) or a leftover `m` (minor) / `M` (major). Adjacent
   pitch + quality tokens are accepted. Explicit quality words outrank short
   `m` / `M` matches.
4. **Key filters nest Major and Minor under pitch.** Checking `B` includes
   unspecified B, B Major, and B Minor. Checking `B Major` includes only B
   Major. Graph key edges, color-by-key, and cluster labels use the leaf groups
   `b`, `b|major`, and `b|minor`.

## Consequences

- Keys remain outside `tag_hierarchy`. Filter nesting is a UI/query convention
  on `pitch` and `pitch|quality` ids.
- Bare-pitch samples no longer share key edges with major or minor samples of
  the same pitch.
- Pack codes such as `DBM` are rejected because the token is not fully consumed
  as a key.
