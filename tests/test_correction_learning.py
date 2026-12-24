"""Exercise private opt-in learning with real result and page models."""
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import RLock
from types import SimpleNamespace
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

from fieldbook_sync import correction_learning as learning
from fieldbook_sync.models import AppState, PageEvidence, PipeMeasurement, ResultRecord, ReviewState

URL = "/api/correction-learning"


def point(pid, original="PYC", material="PVC", raw=None, dest=None, code="MH"):
    pid = str(pid)
    evidence = PageEvidence(
        matched_point_id=pid, page_id="page-" + pid, field_note_profile="BRT",
        source_name="Private field book", page_number=1,
        pipes=[PipeMeasurement(material=original, connected_point_raw=raw, dip=3.65)],
    )
    return ResultRecord(
        point_id=pid, code=code, manually_overridden=True, review_state="ACCEPTED",
        pipes=[PipeMeasurement(material=material, connected_point_raw=dest, dip=4.75)],
        evidence_records=[evidence], notes="confidential text",
    )


def setup_review(rows):
    storage = SimpleNamespace(
        lock=RLock(), survey_sync_context={"token":"bound", "project_id":"demo"},
        state=AppState(results=rows, selected_profile="Test", surveysync_project_id="demo"),
    )
    runtime = SimpleNamespace(lock=RLock(), storage=storage, job=SimpleNamespace(running=False),
                              import_job=SimpleNamespace(running=False))
    app = FastAPI()
    app.include_router(learning.build_router(lambda: runtime))
    return storage, TestClient(app)


def update(client, action, scope=None):
    return client.post(URL, json={"scope":scope or client.get(URL).json()["scope"],"action":action})


def test_opt_in_count_once_undo_redo_and_forget():
    a,b = point(3389), point(3394)
    storage, client = setup_review([a,b])
    with TemporaryDirectory() as tmp, patch.object(learning,"user_config_root",return_value=Path(tmp)), client:
        learning.record_acceptance(storage,a)
        assert not client.get(URL).json()["enabled"]
        assert not learning._path().exists()
        assert update(client,"enable").json()["rules"] == []
        for _ in range(3):
            learning.record_acceptance(storage,a)
        first = client.get(URL).json()["rules"][0]
        assert first["count"] == 1 and first["status"] == "pending"
        learning.record_acceptance(storage,b)
        rule = client.get(URL).json()["rules"][0]
        assert rule["status"] == "ready" and rule["examples"] == ["3389","3394"]
        assert rule["replacement"] == "PVC"
        contents = learning._path().read_bytes()
        for value in (b"Private field book",b"confidential text",b"page-3389",b"PYC",b"PVC"):
            assert value not in contents
        b.review_state = ReviewState.EDITED
        assert client.get(URL).json()["rules"][0]["status"] == "pending"
        b.review_state = ReviewState.ACCEPTED
        assert client.get(URL).json()["rules"] == [rule]
        b.pipes[0].material = "RCP"
        assert client.get(URL).json()["rules"][0]["count"] == 1
        learning.record_acceptance(storage,b)
        assert client.get(URL).json()["rules"][0]["status"] == "conflict"
        assert update(client,"forget").json()["stored"] is False
        assert not update(client,"enable").json()["rules"]
        assert b.pipes[0].material == "RCP" and b.evidence_records[0].pipes[0].material == "PYC"


def test_scope_pause_and_storage_failure():
    a,b = point(3389),point(3394)
    storage,client = setup_review([a,b])
    with TemporaryDirectory() as tmp, patch.object(learning,"user_config_root",return_value=Path(tmp)), client:
        scope = update(client,"enable").json()["scope"]
        learning.record_acceptance(storage,a)
        assert update(client,"pause").json()["rules"] == []
        learning.record_acceptance(storage,b)
        assert update(client,"enable").json()["rules"][0]["count"] == 1
        storage.state.selected_profile="Other"
        assert update(client,"forget",scope).status_code == 409
        assert not client.get(URL).json()["enabled"]
        storage.state.selected_profile="Test"
        storage.survey_sync_context["token"]="different-folder"
        assert not client.get(URL).json()["enabled"]
        storage.survey_sync_context["token"]="bound"
        with patch.object(learning, "_connect", side_effect=OSError("offline")):
            learning.record_acceptance(storage,b)
            assert client.get(URL).status_code == 503
        assert client.get(URL).json()["rules"][0]["count"] == 1
        storage.survey_sync_context = None
        assert update(client,"enable",scope).status_code == 409


def test_only_eligible_confirmed_points_and_supported_fields():
    rows = [point(i) for i in range(10)]
    rows[0].review_state = ReviewState.EDITED
    rows[1].review_state = ReviewState.REJECTED
    rows[2].manually_overridden = False
    rows[3].pipes.append(PipeMeasurement())
    rows[4].evidence_records[0].matched_point_id = "other"
    rows[5].point_id_reassigned_from = "different"
    rows[6].evidence_records.clear()
    rows[7].evidence_records[0].pipes.append(PipeMeasurement())
    rows[8].evidence_records.append(rows[8].evidence_records[0])
    rows[9].evidence_records[0].pipes[0].material = "RCP"
    storage,client = setup_review(rows)
    with TemporaryDirectory() as tmp, patch.object(learning,"user_config_root",return_value=Path(tmp)), client:
        update(client,"enable")
        for row in rows:
            learning.record_acceptance(storage,row)
        assert client.get(URL).json()["rules"] == []


def test_destination_character_and_conflicting_readings():
    rows = [point(3389,"PVC","PVC","to 31G4","3164"),
            point(3394,"PVC","PVC","pt 71G3","7163"),point(3164),point(7163)]
    storage,client = setup_review(rows)
    with TemporaryDirectory() as tmp, patch.object(learning,"user_config_root",return_value=Path(tmp)), client:
        update(client,"enable")
        for row in rows[:2]:
            learning.record_acceptance(storage,row)
        rule, = client.get(URL).json()["rules"]
        assert (rule["original"],rule["replacement"],rule["status"]) == ("G","6","ready")
        c = point(8888,"PVC","PVC","to 82G4","to 82G4")
        storage.state.results.append(c)
        learning.record_acceptance(storage,c)
        assert client.get(URL).json()["rules"][0]["status"] == "conflict"
        storage.state.results.pop()
        storage.state.results.append(point("31G4"))
        assert client.get(URL).json()["rules"][0]["status"] == "pending"
