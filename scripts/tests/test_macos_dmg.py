import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from macos_dmg import (  # noqa: E402
    is_repo_temp_dmg,
    leftover_temp_dmgs,
    parse_hdiutil_images,
    should_retry_dmg,
)

HDIUTIL_INFO = """
================================================
image-path      : /System/Library/AssetsV2/simulator.dmg
================================================
image-path      : /Users/dev/Coding/samplegraph/backend/target/release/bundle/macos/rw.6330.SampleGraph_0.1.0_aarch64.dmg
/dev/disk6\tGUID_partition_scheme\t
/dev/disk6s1\t48465300-0000-11AA-AA11-00306543ECAC\t/Volumes/dmg.eJS64Y
================================================
image-path      : /Users/dev/Downloads/SampleGraph_0.1.0_aarch64.dmg
/dev/disk7\tGUID_partition_scheme\t
/dev/disk7s1\tApple_HFS\t/Volumes/SampleGraph
"""


def test_parse_hdiutil_images_reads_path_and_whole_disk():
    images = parse_hdiutil_images(HDIUTIL_INFO)
    assert (
        Path(
            "/Users/dev/Coding/samplegraph/backend/target/release/bundle/macos/"
            "rw.6330.SampleGraph_0.1.0_aarch64.dmg"
        ),
        "/dev/disk6",
    ) in images


def test_leftover_temp_dmgs_ignores_unrelated_images(tmp_path):
    macos = tmp_path / "macos"
    macos.mkdir()
    leftover = macos / "rw.6330.SampleGraph_0.1.0_aarch64.dmg"
    leftover.write_bytes(b"dmg")
    images = [
        (Path("/System/Library/AssetsV2/simulator.dmg"), "/dev/disk4"),
        (leftover, "/dev/disk6"),
        (tmp_path / "SampleGraph_0.1.0_aarch64.dmg", "/dev/disk7"),
    ]
    assert leftover_temp_dmgs(images, macos) == [(leftover, "/dev/disk6")]
    assert is_repo_temp_dmg(leftover, macos)
    assert not is_repo_temp_dmg(tmp_path / "SampleGraph_0.1.0_aarch64.dmg", macos)


def test_retry_only_when_dmg_packaging_failed():
    output = "Running bundle_dmg.sh\nhdiutil: couldn't unmount \"disk6\" - Resource busy\n"
    assert should_retry_dmg(output, app_exists=True, dmg_exists=False)
    assert not should_retry_dmg(output, app_exists=True, dmg_exists=True)
    assert not should_retry_dmg("error: could not compile", app_exists=True, dmg_exists=False)
    assert not should_retry_dmg(output, app_exists=False, dmg_exists=False)
