from samplegraph.key_parser import key_group_id, parse_key_from_filename


def test_parse_eb_minor_tail():
    p = parse_key_from_filename("sweet_Bbmin.wav")
    assert p is not None
    assert p.pitch == "a#"
    assert p.quality == "minor"


def test_parse_f_sharp_major():
    p = parse_key_from_filename("MO_DT_122_songstarter_F#maj.wav")
    assert p is not None
    assert p.pitch == "f#"
    assert p.quality == "major"


def test_parse_amin_mixed_case_and_short_forms():
    for name in ("loop_AMin.wav", "loop_Amin.wav", "loop_AMIN.wav", "loop_Am.wav"):
        p = parse_key_from_filename(name)
        assert p is not None, name
        assert p.pitch == "a"
        assert p.quality == "minor"


def test_parse_mixed_case_major_words():
    eb = parse_key_from_filename("loop_EbMaj.wav")
    assert eb is not None
    assert eb.pitch == "d#"
    assert eb.quality == "major"
    g = parse_key_from_filename("loop_G#Maj.wav")
    assert g is not None
    assert g.pitch == "g#"
    assert g.quality == "major"


def test_parse_short_minor_and_major_letters():
    bm = parse_key_from_filename("stack_Bm.wav")
    assert bm is not None
    assert bm.pitch == "b"
    assert bm.quality == "minor"
    csharp = parse_key_from_filename("Destructed_School_92_C#M_Harmonic_PL.wav")
    assert csharp is not None
    assert csharp.pitch == "c#"
    assert csharp.quality == "major"


def test_parse_mid_name_and_two_token_keys():
    mid = parse_key_from_filename("ESM_Loop_Cmin_Ethereal_Airy.wav")
    assert mid is not None
    assert mid.pitch == "c"
    assert mid.quality == "minor"
    two = parse_key_from_filename("DFH1_kit3_drop_brass_hit_126_c#_minor.wav")
    assert two is not None
    assert two.pitch == "c#"
    assert two.quality == "minor"


def test_later_explicit_quality_beats_pack_short_token():
    p = parse_key_from_filename("TL_EM_Pad_Loop_Bell_Texture_Am_127.wav")
    assert p is not None
    assert p.pitch == "a"
    assert p.quality == "minor"


def test_rejects_non_key_tokens():
    assert parse_key_from_filename("drum.wav") is None
    assert parse_key_from_filename("loop_minimal.wav") is None
    assert parse_key_from_filename("DBM_SDHHIII_CRASH_06.wav") is None
    assert parse_key_from_filename("BOS_AA_FX_Impact_One_Shot_Liminal.wav") is None


def test_parse_bare_pitch():
    p = parse_key_from_filename("MO_AGTH_percussion_game_B.wav")
    assert p is not None
    assert p.pitch == "b"
    assert p.quality is None


def test_key_group_id():
    assert key_group_id("c", "minor") == "c|minor"
    assert key_group_id("c", None) == "c"
    assert key_group_id("g", "major") == "g|major"
