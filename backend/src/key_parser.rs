use crate::models::SampleRow;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ParsedKey {
    pub pitch: String,
    pub quality: Option<String>,
}

const CONF_BARE: u8 = 0;
const CONF_SHORT: u8 = 1;
const CONF_EXPLICIT: u8 = 2;

/// Group key for graph edges and filters (`c`, `c|major`, `c|minor`).
/// Bare pitch (no quality) stays pitch-only so "G" is not treated as G Major.
pub fn key_group_id(sample: &SampleRow) -> String {
    let pitch = sample.audio_key.as_deref().unwrap_or("");
    if pitch.is_empty() {
        return String::new();
    }
    match sample.key_quality.as_deref() {
        Some(q) if !q.is_empty() => format!("{pitch}|{q}"),
        _ => pitch.to_string(),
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

/// Normalize Splice `chord_type` (or similar) to `major` / `minor`.
pub fn normalize_key_quality(raw: Option<&str>) -> Option<String> {
    let value = raw?.trim();
    if value.is_empty() {
        return None;
    }
    match value.to_ascii_lowercase().as_str() {
        "major" | "maj" => Some("major".into()),
        "minor" | "min" => Some("minor".into()),
        _ => None,
    }
}

fn normalize_pitch(letter: char, accidental: Option<char>) -> Option<String> {
    let base = letter.to_ascii_lowercase();
    if !('a'..='g').contains(&base) {
        return None;
    }
    match accidental {
        None => Some(base.to_string()),
        Some('#') => Some(format!("{base}#")),
        Some('b') => match base {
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

/// Consume a pitch at the start of `token`. Flat accidental is lowercase `b` only.
fn parse_pitch_prefix(token: &str) -> Option<(String, usize)> {
    let chars: Vec<char> = token.chars().collect();
    let letter = *chars.first()?;
    if !letter.is_ascii_alphabetic() {
        return None;
    }
    let mut consumed = 1;
    let accidental = chars.get(1).copied().filter(|c| *c == '#' || *c == 'b');
    if accidental.is_some() {
        consumed = 2;
    }
    let pitch = normalize_pitch(letter, accidental)?;
    Some((pitch, consumed))
}

fn parse_quality_word(token: &str) -> Option<&'static str> {
    match token.to_ascii_lowercase().as_str() {
        "major" | "maj" => Some("major"),
        "minor" | "min" => Some("minor"),
        _ => None,
    }
}

fn parse_quality_remainder(rest: &str) -> Option<(Option<String>, u8)> {
    if rest.is_empty() {
        return Some((None, CONF_BARE));
    }
    if let Some(q) = parse_quality_word(rest) {
        return Some((Some(q.into()), CONF_EXPLICIT));
    }
    match rest {
        "m" => Some((Some("minor".into()), CONF_SHORT)),
        "M" => Some((Some("major".into()), CONF_SHORT)),
        _ => None,
    }
}

fn parse_key_token(token: &str) -> Option<(ParsedKey, u8)> {
    let token = token.trim();
    if token.is_empty() {
        return None;
    }
    let (pitch, consumed) = parse_pitch_prefix(token)?;
    let rest: String = token.chars().skip(consumed).collect();
    let (quality, confidence) = parse_quality_remainder(&rest)?;
    Some((ParsedKey { pitch, quality }, confidence))
}

fn filename_stem(filename: &str) -> String {
    let base = filename
        .rsplit('/')
        .next()
        .unwrap_or(filename)
        .rsplit('\\')
        .next()
        .unwrap_or(filename);
    match base.rsplit_once('.') {
        Some((name, _ext)) => name.to_string(),
        None => base.to_string(),
    }
}

fn tokenize_stem(stem: &str) -> Vec<String> {
    stem.split(|c: char| c == '_' || c == '-' || c == ' ' || c == '.')
        .filter(|t| !t.is_empty())
        .map(|t| t.to_string())
        .collect()
}

fn consider_match(
    best: &mut Option<(u8, usize, ParsedKey)>,
    confidence: u8,
    index: usize,
    parsed: ParsedKey,
) {
    match best {
        Some((best_conf, best_idx, _))
            if confidence < *best_conf || (confidence == *best_conf && index < *best_idx) => {}
        _ => *best = Some((confidence, index, parsed)),
    }
}

/// Parse a musical key from a sample filename using a full-token grammar.
pub fn parse_key_from_filename(filename: &str) -> Option<ParsedKey> {
    let stem = filename_stem(filename);
    let tokens = tokenize_stem(&stem);
    let mut best: Option<(u8, usize, ParsedKey)> = None;

    for (i, token) in tokens.iter().enumerate() {
        if let Some((parsed, confidence)) = parse_key_token(token) {
            consider_match(&mut best, confidence, i, parsed);
        }
        if i + 1 < tokens.len() {
            if let Some((pitch, consumed)) = parse_pitch_prefix(token) {
                let rest: String = token.chars().skip(consumed).collect();
                if rest.is_empty() {
                    if let Some(quality) = parse_quality_word(&tokens[i + 1]) {
                        consider_match(
                            &mut best,
                            CONF_EXPLICIT,
                            i + 1,
                            ParsedKey {
                                pitch,
                                quality: Some(quality.into()),
                            },
                        );
                    }
                }
            }
        }
    }

    best.map(|(_, _, parsed)| parsed)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn parse(name: &str) -> ParsedKey {
        parse_key_from_filename(name).unwrap_or_else(|| panic!("expected key in {name}"))
    }

    #[test]
    fn parses_eb_minor() {
        let p = parse("loop_Ebmin.wav");
        assert_eq!(p.pitch, "d#");
        assert_eq!(p.quality.as_deref(), Some("minor"));
    }

    #[test]
    fn parses_f_sharp_major() {
        let p = parse("MO_DT_122_songstarter_F#maj.wav");
        assert_eq!(p.pitch, "f#");
        assert_eq!(p.quality.as_deref(), Some("major"));
    }

    #[test]
    fn parses_amin_mixed_case_and_short_forms() {
        for name in [
            "loop_AMin.wav",
            "loop_Amin.wav",
            "loop_AMIN.wav",
            "loop_Am.wav",
        ] {
            let p = parse(name);
            assert_eq!(p.pitch, "a", "{name}");
            assert_eq!(p.quality.as_deref(), Some("minor"), "{name}");
        }
    }

    #[test]
    fn parses_mixed_case_major_words() {
        let eb = parse("loop_EbMaj.wav");
        assert_eq!(eb.pitch, "d#");
        assert_eq!(eb.quality.as_deref(), Some("major"));
        let g = parse("loop_G#Maj.wav");
        assert_eq!(g.pitch, "g#");
        assert_eq!(g.quality.as_deref(), Some("major"));
    }

    #[test]
    fn parses_short_minor_and_major_letters() {
        let bm = parse("stack_Bm.wav");
        assert_eq!(bm.pitch, "b");
        assert_eq!(bm.quality.as_deref(), Some("minor"));
        let fsharp = parse("bells_F#m.wav");
        assert_eq!(fsharp.pitch, "f#");
        assert_eq!(fsharp.quality.as_deref(), Some("minor"));
        let bb = parse("loop_Bbm.wav");
        assert_eq!(bb.pitch, "a#");
        assert_eq!(bb.quality.as_deref(), Some("minor"));
        let csharp = parse("Destructed_School_92_C#M_Harmonic_PL.wav");
        assert_eq!(csharp.pitch, "c#");
        assert_eq!(csharp.quality.as_deref(), Some("major"));
    }

    #[test]
    fn parses_mid_name_and_two_token_keys() {
        let mid = parse("ESM_Loop_Cmin_Ethereal_Airy.wav");
        assert_eq!(mid.pitch, "c");
        assert_eq!(mid.quality.as_deref(), Some("minor"));
        let two = parse("DFH1_kit3_drop_brass_hit_126_c#_minor.wav");
        assert_eq!(two.pitch, "c#");
        assert_eq!(two.quality.as_deref(), Some("minor"));
    }

    #[test]
    fn later_explicit_quality_beats_pack_short_token() {
        let p = parse("TL_EM_Pad_Loop_Bell_Texture_Am_127.wav");
        assert_eq!(p.pitch, "a");
        assert_eq!(p.quality.as_deref(), Some("minor"));
    }

    #[test]
    fn rejects_non_key_tokens() {
        assert!(parse_key_from_filename("drum.wav").is_none());
        assert!(parse_key_from_filename("loop_minimal.wav").is_none());
        assert!(parse_key_from_filename("DBM_SDHHIII_CRASH_06.wav").is_none());
        assert!(parse_key_from_filename("BOS_AA_FX_Impact_One_Shot_Liminal.wav").is_none());
        assert!(parse_key_from_filename("kick_dopamine.wav").is_none());
        assert!(parse_key_from_filename("kick_mint.wav").is_none());
    }

    #[test]
    fn parses_bare_pitch() {
        let p = parse("MO_AGTH_percussion_game_B.wav");
        assert_eq!(p.pitch, "b");
        assert_eq!(p.quality, None);
        let f = parse("loop_F#.wav");
        assert_eq!(f.pitch, "f#");
        assert_eq!(f.quality, None);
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
            genre_guess: None,
            tags: vec![],
        };
        assert_eq!(key_group_id(&s), "c|minor");
    }

    #[test]
    fn bare_pitch_stays_pitch_only() {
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
            genre_guess: None,
            tags: vec![],
        };
        assert_eq!(key_group_id(&s), "g");
    }
}
