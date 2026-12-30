use crate::models::SampleRow;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ParsedKey {
    pub pitch: String,
    pub quality: Option<String>,
}

/// Group key for graph edges and filters (`c|major`, `c|minor`).
/// Bare pitch (no quality) defaults to major so that samples tagged "G"
/// and "G Major" cluster together.
pub fn key_group_id(sample: &SampleRow) -> String {
    let pitch = sample.audio_key.as_deref().unwrap_or("");
    if pitch.is_empty() {
        return String::new();
    }
    match sample.key_quality.as_deref() {
        Some(q) if !q.is_empty() => format!("{pitch}|{q}"),
        _ => format!("{pitch}|major"),
    }
}

pub fn format_key_label(pitch: &str, quality: Option<&str>) -> String {
    if pitch.is_empty() {
        return "None".into();
    }
    let note = pitch.to_uppercase();
    match quality {
        Some("major") => format!("{note} Major"),
        Some("minor") => format!("{note} Minor"),
        _ => note,
    }
}

fn normalize_pitch(letter: char, accidental: Option<char>) -> Option<String> {
    let base = letter.to_ascii_lowercase();
    match accidental {
        None => Some(base.to_string()),
        Some('#') | Some('s') | Some('S') => Some(format!("{base}#")),
        Some('b') | Some('B') | Some('f') | Some('F') => match base {
            'e' => Some("d#".into()),
            'b' => Some("a#".into()),
            'd' => Some("c#".into()),
            'g' => Some("f#".into()),
            'a' => Some("g#".into()),
            _ => None,
        },
        _ => None,
    }
}

fn parse_key_segment(segment: &str) -> Option<ParsedKey> {
    let lower = segment.to_lowercase();
    for (suffix, quality) in [
        ("major", "major"),
        ("minor", "minor"),
        ("maj", "major"),
        ("min", "minor"),
    ] {
        if !lower.ends_with(suffix) {
            continue;
        }
        let key_part = &lower[..lower.len() - suffix.len()];
        if let Some(pitch) = parse_pitch_token(key_part) {
            return Some(ParsedKey {
                pitch,
                quality: Some(quality.into()),
            });
        }
    }
    None
}

/// Parse trailing key tokens from a sample filename (e.g. `_Ebmin.wav`, `_F#maj`).
pub fn parse_key_from_filename(filename: &str) -> Option<ParsedKey> {
    let base = filename
        .rsplit('/')
        .next()
        .unwrap_or(filename)
        .rsplit('\\')
        .next()
        .unwrap_or(filename);
    let stem = match base.rsplit_once('.') {
        Some((name, _ext)) => name,
        None => base,
    };
    if let Some(tail) = stem.rsplit('_').next() {
        if let Some(p) = parse_key_segment(tail) {
            return Some(p);
        }
    }
    parse_key_segment(stem)
}

fn parse_pitch_token(token: &str) -> Option<String> {
    let token = token.trim();
    if token.is_empty() {
        return None;
    }
    let chars: Vec<char> = token.chars().collect();
    let letter = *chars.first()?;
    if !letter.is_ascii_alphabetic() {
        return None;
    }
    let accidental = chars.get(1).copied().filter(|c| *c == '#' || *c == 'b');
    normalize_pitch(letter, accidental)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_eb_minor() {
        let p = parse_key_from_filename("loop_Ebmin.wav").unwrap();
        assert_eq!(p.pitch, "d#");
        assert_eq!(p.quality.as_deref(), Some("minor"));
    }

    #[test]
    fn parses_f_sharp_major() {
        let p = parse_key_from_filename("MO_DT_122_songstarter_F#maj.wav").unwrap();
        assert_eq!(p.pitch, "f#");
        assert_eq!(p.quality.as_deref(), Some("major"));
    }

    #[test]
    fn key_group_includes_quality() {
        let s = SampleRow {
            id: 1,
            local_path: "/a.wav".into(),
            filename: None,
            audio_key: Some("c".into()),
            key_quality: Some("minor".into()),
            bpm: None,
            duration_ms: None,
            sample_type: "loop".into(),
            pack_name: None,
            pack_genre: None,
            tags: vec![],
        };
        assert_eq!(key_group_id(&s), "c|minor");
    }

    #[test]
    fn bare_pitch_defaults_to_major() {
        let s = SampleRow {
            id: 2,
            local_path: "/b.wav".into(),
            filename: None,
            audio_key: Some("g".into()),
            key_quality: None,
            bpm: None,
            duration_ms: None,
            sample_type: "loop".into(),
            pack_name: None,
            pack_genre: None,
            tags: vec![],
        };
        assert_eq!(key_group_id(&s), "g|major");
    }
}