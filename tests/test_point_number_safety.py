"""Numeric point IDs must never be truncated into measurements by the local OCR checker."""
from types import SimpleNamespace
from unittest.mock import patch

from fieldbook_sync.measurement_comparison import compare_measurement_records
from fieldbook_sync.ocr_local import (
    _comparison_measurements, _edit_distance_at_most_one, _near_targets, locate_target_ids,
)


def test_four_digit_ids_are_not_degrees_or_truncated_depths():
    for number in ("3389", "3394", "0130", "13001", "0000"):
        assert _comparison_measurements(f"AZ {number}") == ([], [], [])
        assert _comparison_measurements(f"DIP {number}") == ([], [], [])
        assert _comparison_measurements(f'{number}"') == ([], [], [])
    assert _comparison_measurements("AZ 361")[2] == []
    assert _comparison_measurements("AZ 360°")[2] == [360.0]
    assert _comparison_measurements("AZ 130.75°")[2] == [130.75]


def test_separate_written_angle_and_destination_on_same_page():
    text = "3394 DIP 4.75 12″ PVC AZ to 3389\nB.O.S 10.22 T.O.W 7.82 Trapped AZ 130°"
    assert _comparison_measurements(text) == ([4.75], [12.0], [130.0])
    assert _comparison_measurements("DIP 3.65 12'' PVC AZ to 3394") == ([3.65], [12.0], [])
    assert _comparison_measurements("12 DIP") == ([], [12.0], [])


def test_ambiguous_az_label_cannot_confirm_an_extracted_angle():
    pipe = SimpleNamespace(dip=3.65, diameter_in=12, material="PVC", azimuth_deg=339)
    candidate = SimpleNamespace(pipes=[pipe])
    text = 'DIP 3.65 12" PVC AZ 3394'
    match = compare_measurement_records(text, candidate)
    assert match.agreement is None and 'PointID' in match.summary
    pipe.dip = 4.75
    assert compare_measurement_records(text, candidate).agreement is False


def test_index_matches_exhaustive_distance_with_ambiguous_and_ignored_neighbors():
    ids = {str(i) for i in range(3200, 3600)} | {"03389", "33895"}
    for token in ("33B9", "33994", "33890", "0389", "33xx", "33.9", "3394", "00003389", "1234"):
        for ignore in (set(), {"3389", "3394"}):
            expected = {t for t in ids-ignore if _edit_distance_at_most_one(t, token)}
            actual = _near_targets(token,ids,True,ignore)
            assert len(actual) == min(2,len(expected))
            assert set(actual) <= expected


def test_numeric_lookup_preserves_exact_boundaries_and_separate_routing_hints():
    page = SimpleNamespace(page_id="example", source_name="book", page_number=1,
                           enhanced_image_path=None, image_path="synthetic")
    ids = {str(i) for i in range(6000,6400)} | {"3389","3394"}
    blocks = ["STA-3389-3394", "33B9", "X3394A", "13389", "3394.0"]
    payload = {"parsing_res_list": [{"block_content":t} for t in blocks]}
    with patch("fieldbook_sync.ocr_local.Image.open") as opened:
        opened.return_value.__enter__.return_value.size = (1200,1600)
        rows = locate_target_ids(page,payload,ids,include_near_matches=True)
    exact = {(r.raw_text,r.point_id) for r in rows if r.exact_match}
    assert exact == {("STA-3389-3394","3389"),("STA-3389-3394","3394"),("3394.0","3394")}
    assert any(r.raw_text == "33B9" and not r.exact_match and r.point_id == "3389" for r in rows)
