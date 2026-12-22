"""Local survey-coordinate checks. All observations and points here are synthetic."""

import csv
import io
from threading import RLock
from types import SimpleNamespace

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from fieldbook_sync import cloud_review
from fieldbook_sync.azimuths import SurveyGrid, review_directions
from fieldbook_sync.exporter import _pipes_csv
from fieldbook_sync.models import AppState, PipeMeasurement, ResultRecord, SurveyPoint
from fieldbook_sync.survey import merge_survey_points


def point(name, east, north):
    return SurveyPoint(point_id=name, code="MH", easting=east, northing=north)


@pytest.mark.parametrize(
    "east,north,expected",
    [
        (0, 1, 0),
        (1, 1, 45),
        (1, 0, 90),
        (1, -1, 135),
        (0, -1, 180),
        (-1, -1, 225),
        (-1, 0, 270),
        (-1, 1, 315),
        (-1e-10, 1, 0),
        (3, 4, 36.869898),
    ],
)
def test_grid_direction(east, north, expected):
    grid = SurveyGrid(AppState(survey_points=[point("001", 0, 0), point("B", east, north)]))
    assert grid.direction("001", "b") == (expected, "calculated")
    assert grid.direction("1", "B")[0] is None
    assert grid.direction("B", "001")[0] == pytest.approx((expected + 180) % 360, abs=1e-6)


def test_references_and_observations_stay_separate():
    state = AppState(
        map_project_crs="EPSG:2278", survey_points=[point("8010", 100, 200), point("8030", 90, 210)]
    )
    data = [
        {"point_id": "8010", "measurements": ["Dip=2.10", "AZ=to 8030", "AZ=130°", "AZ=8030"]},
        {"point_id": "8030", "text": "AZ = TO PT 8010\nAzimuth: 270°"},
    ]
    result = review_directions(data, SurveyGrid(state))
    assert result["basis"] == "projected_grid"
    forward, written, bare, reverse, other = result["rows"]
    assert forward["calculated_deg"] == 315 and forward["written_deg"] is None
    assert reverse["calculated_deg"] == 135 and reverse["reverse_reference_present"]
    assert written["written_deg"] == 130 and written["calculated_deg"] is None
    assert other["written_deg"] == 270
    assert bare["status"] == "unclear_reference"
    assert all(r["review_required"] for r in result["rows"])
    assert forward["raw"] == "AZ=to 8030" and forward["to_point"] == "8030"


@pytest.mark.parametrize(
    "points,crs,reason",
    [
        ([], "", "no_survey_points"),
        ([point("A", 0, 0)], "", "missing_target"),
        ([point("A", 1, 2), point("B", 1, 2)], "", "coincident_points"),
        ([point("A", 1, 2), point("B", None, 2)], "", "invalid_target_coordinates"),
        ([point("A", float("inf"), 2), point("B", 1, 1)], "", "invalid_source_coordinates"),
        ([point("A", 1, 2), point("B", 2, 2), point("b", 1, 3)], "", "duplicate_target"),
        ([point("A", 1, 2), point("B", 2, 2)], "EPSG:4326", "non_projected_crs"),
        ([point("A", 1, 2), point("B", 2, 2)], "invalidCRS", "unknown_crs"),
    ],
)
def test_unsafe_geometry_has_no_angle(points, crs, reason):
    grid = SurveyGrid(AppState(survey_points=points, map_project_crs=crs))
    assert grid.direction("A", "B") == (None, reason)
    assert grid.direction("A", "A") == (None, "self_reference")


def test_duplicate_conflict_after_survey_merge():
    points, issues = merge_survey_points([[point("A", 0, 0), point("B", 1, 1), point("B", 3, 3)]])
    grid = SurveyGrid(AppState(survey_points=points, survey_issues=issues))
    assert grid.direction("A", "B") == (None, "duplicate_target")


def test_pipe_export_retains_observation():
    state = AppState(survey_points=[point("A", 0, 0), point("B", 2, 0)])
    pipe = PipeMeasurement(connected_point_raw="to B", azimuth_deg=93.25)
    state.results = [ResultRecord(point_id="A", code="MH", pipes=[pipe])]
    (row,) = csv.DictReader(io.StringIO(_pipes_csv(state.results, state=state)))
    assert float(row["AzimuthDeg"]) == 93.25
    assert float(row["CalculatedGridAzimuthDeg"]) == 90
    assert pipe.azimuth_deg == 93.25


def test_local_recheck_is_project_bound_and_does_not_upload(tmp_path, monkeypatch):
    monkeypatch.setattr(
        cloud_review, "request", lambda *a, **k: pytest.fail("unexpected cloud call")
    )
    monkeypatch.setattr(cloud_review, "ChatGPTAuth", lambda: SimpleNamespace(status=lambda: {}))
    storage = SimpleNamespace(
        lock=RLock(), state=AppState(survey_points=[point("A", 2, 2), point("B", 4, 4)])
    )
    app = FastAPI()
    app.include_router(
        cloud_review.build_router(lambda: SimpleNamespace(storage=storage), app_root=tmp_path)
    )
    with TestClient(app, base_url="http://127.0.0.1") as client:
        data = {"entries": [{"point_id": "A", "measurements": ["AZ=to B"], "calculated_deg": 42}]}
        url = "/api/chatgpt/azimuths"
        assert client.post(url, json=data).status_code == 403
        headers = {"X-SurveySync-AI": client.get("/api/chatgpt/status").json()["csrf"]}
        assert (
            client.post(url, json=data, headers=headers).json()["rows"][0]["calculated_deg"] == 45
        )
        storage.state.survey_points[1].northing = 0
        assert (
            client.post(url, json=data, headers=headers).json()["rows"][0]["calculated_deg"] == 135
        )
        pipe = client.post(
            "/api/chatgpt/pipe-azimuth", headers=headers, json={"source": "A", "destination": "B"}
        ).json()
        assert pipe["calculated_deg"] == 135
        assert not storage.state.results


def test_cached_review_recalculates_after_coordinate_change(tmp_path, monkeypatch):
    from PIL import Image
    from fieldbook_sync.models import FieldBookPage

    path = tmp_path / "example.png"
    Image.new("RGB", (12, 10)).save(path)
    state = AppState(
        survey_points=[point("A", 0, 0), point("B", 3, 4)],
        fieldbook_pages=[
            FieldBookPage(
                page_id="p",
                page_number=1,
                image_path=str(path),
                source_name="sample",
                mime_type="image/png",
            )
        ],
    )
    storage = SimpleNamespace(root=tmp_path, lock=RLock(), state=state)
    auth = SimpleNamespace(status=lambda: {}, credentials=lambda: ("local", "dummy"))
    monkeypatch.setattr(cloud_review, "ChatGPTAuth", lambda: auth)
    monkeypatch.setattr(cloud_review, "_local_preview", lambda *a: ("", "no_text"))
    calls = []

    def fake_review(self, model, access, image):
        calls.append(model)
        return cloud_review.NoteResult(
            entries=[dict(point_id="A", text="AZ=to B", measurements=["AZ=to B"], uncertainty="")]
        )

    monkeypatch.setattr(cloud_review.ReviewService, "_infer", fake_review)
    app = FastAPI()
    app.include_router(
        cloud_review.build_router(lambda: SimpleNamespace(storage=storage), app_root=tmp_path)
    )
    with TestClient(app, base_url="http://127.0.0.1") as client:
        headers = {"X-SurveySync-AI": client.get("/api/chatgpt/status").json()["csrf"]}

        def review():
            token = client.post(
                "/api/chatgpt/preview", headers=headers, json={"page_id": "p", "model": "m"}
            ).json()["approval_token"]
            return client.post(
                "/api/chatgpt/review",
                headers=headers,
                json={"page_id": "p", "approval_token": token, "approved": True},
            ).json()

        first = review()
        assert first["azimuths"]["rows"][0]["calculated_deg"] == 36.869898
        state.survey_points[1].northing = 0
        second = review()
        assert second["cached"] and second["azimuths"]["rows"][0]["calculated_deg"] == 90
        assert calls == ["m"] and second["entries"] == first["entries"]
