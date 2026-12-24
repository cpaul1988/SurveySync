from types import SimpleNamespace as Item

from surveysync import review_workflow as workflow
from surveysync.project import SurveyProject
from surveysync.project_health import build_health, fieldbook_summary
from surveysync.qa import evaluate_project_qa, run_project_qa


def test_preview_respects_delivery_policy_and_does_not_write(tmp_path):
    project = SurveyProject.create(tmp_path, "Demo")
    project.db.add_qa("ControlSync", "ERROR", "CHECK", "Inspect control")
    project.db.add_qa("QASync", "WARN", "HEALTH_CRS", "Last preflight")
    before = project.summary()["counts"]
    files = set(project.paths.root.rglob("*"))
    first = build_health(project)
    assert build_health(project) == first
    assert first["points"] == 0 and first["issues"] == {"ERROR": 1}
    assert not first["delivery"]["checks"]["report_present"]
    assert first["delivery"]["required"]["report_present"]
    assert set(project.paths.root.rglob("*")) == files
    assert project.summary()["counts"] == before
    preview = evaluate_project_qa(project)
    assert run_project_qa(project) == preview
    assert project.summary()["counts"]["audit_events"] == before["audit_events"] + 1
    state = workflow.state(project)
    state["policy"] = {"report_present": False, "enforce_delivery": True}
    workflow.save(project, state)
    new = build_health(project)
    assert new["delivery"]["enforced"]
    assert not new["delivery"]["required"]["report_present"]
    assert new["issues"] == {"ERROR": 1}


def test_unavailable_delivery_keeps_checks(tmp_path):
    project = SurveyProject.create(tmp_path, "Damaged")
    (workflow.root(project) / "state.json").write_text("{", encoding="utf-8")
    result = build_health(project)
    assert result["delivery"] is None
    assert any(c["code"] == "HEALTH_CRS" for c in result["checks"])


def test_field_review_counts_do_not_expose_notes():
    states = ["EDITED", "ACCEPTED", "REJECTED", "UNREVIEWED"]
    book = Item(results=[Item(point_id=str(i), review_state=s, notes="private") for i,s in enumerate(states)],
                fieldbook_pages=[1], survey_points=[], unmatched=[1, 2],
                network_edges=[Item(status=s) for s in ("SUGGESTED", "STRONG", "REVIEW")])
    result = fieldbook_summary(book)
    assert result["pending"] == 2 and result["examples"] == ["0", "3"]
    assert result["accepted"] == result["rejected"] == 1
    assert result["unmatched"] == result["connections"] == 2
    assert "private" not in str(result)


def test_health_route_guards_project_and_uses_bound_fieldbook(tmp_path):
    from threading import RLock
    from unittest.mock import patch

    from fastapi import HTTPException, Request, Response
    from surveysync.project_health import project_health

    p = SurveyProject.create(tmp_path, "Example")
    job = Item(running=False)
    storage = Item(lock=RLock(), state=Item(results=[], fieldbook_pages=[1], survey_points=[],
                                            unmatched=[], network_edges=[]))
    runtime = Item(job=job, import_job=job, storage=storage, lock=RLock())
    shell = Item(project_lock=RLock(), current_project=p, require_project=lambda: p,
                 _fieldbook_app_module=lambda: Item(runtime=runtime))

    def request(identity):
        return Request({"type": "http", "headers": [(b"x-surveysync-project", identity.encode())]})

    with patch("surveysync.router", shell, create=True), patch(
        "surveysync.fieldbook_session.current_context", return_value={"bound": True}
    ) as context:
        for invalid in ("", "wrong"):
            try:
                project_health(request(invalid), Response())
            except HTTPException as exc:
                assert exc.status_code == 409
            else:
                raise AssertionError("Missing or stale project should be rejected")
        response = Response()
        valid = request(p.manifest["project_id"])
        assert project_health(valid, response)["book"]["pages"] == 1
        assert response.headers["cache-control"] == "no-store"
        context.return_value = {"bound": False}
        assert project_health(valid, response)["book"] is None
