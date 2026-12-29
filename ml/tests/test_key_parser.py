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


def test_key_group_id():
    assert key_group_id("c", "minor") == "c|minor"
    assert key_group_id("c", None) == "c|major"
    assert key_group_id("g", "major") == "g|major"
