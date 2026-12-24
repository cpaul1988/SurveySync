"""Read-only project overview. Explicit preflight remains the only QA writer."""
from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException, Request, Response

from . import review_workflow as workflow
from .desktop_context import require_panel_project
from .qa import evaluate_project_qa

router = APIRouter()


def fieldbook_summary(state, busy=False, failed=False):
    rows = state.results
    pending = [r for r in rows if r.review_state not in ("ACCEPTED", "REJECTED")]
    return {
        "running": busy, "failed": failed,
        "pages": len(state.fieldbook_pages), "points": len(state.survey_points),
        "results": len(rows), "pending": len(pending),
        "accepted": sum(r.review_state == "ACCEPTED" for r in rows),
        "rejected": sum(r.review_state == "REJECTED" for r in rows),
        "examples": [r.point_id for r in pending[:4]],
        "unmatched": len(state.unmatched),
        "connections": sum(e.status in ("REVIEW", "SUGGESTED") for e in state.network_edges),
    }


def compact_check(item):
    check = {key: item[key] for key in ("code", "name", "message", "status")}
    for key, field in (("duplicates", "point_id"), ("controls", "control_id"),
                       ("runs", "name"), ("results", "object_id")):
        rows = item["details"].get(key)
        if rows:
            check["examples"] = [str(r[field]) for r in rows[:4] if r.get(field)]
            break
    return check


def build_health(project):
    preview = evaluate_project_qa(project)
    with project.db.connect() as conn:
        points = conn.execute("SELECT COUNT(*) FROM canonical_points").fetchone()[0]
        # Recompute preflight rules above instead of counting the last saved run twice.
        issues = dict(conn.execute(
            """SELECT severity, COUNT(*) FROM qa_issues WHERE status='OPEN'
               AND NOT (module='QASync' AND code GLOB 'HEALTH_*') GROUP BY severity"""
        ))
    delivery = None
    try:
        data = workflow.snapshot(project)
        state = workflow.state(project)
        result = workflow.snapshot_readiness(project, data, state)
        delivery = {key: result[key] for key in ("checks", "required", "ready")}
        delivery["enforced"] = bool(state["policy"].get("enforce_delivery", False))
        delivery["unresolved"] = len(result["unresolved_issue_ids"])
    except (ValueError, OSError, KeyError, TypeError, IndexError, AttributeError):
        # Large surveys or inaccessible review files must not imply a clean project.
        pass
    return {
        "project_id": project.manifest["project_id"], "root": str(project.paths.root),
        "points": points, "issues": issues, "delivery": delivery,
        "checks": [compact_check(c) for c in preview["checks"]],
    }


@router.get("/api/v9/project-health")
def project_health(request: Request, response: Response):
    from . import router as shell
    from .fieldbook_session import current_context

    response.headers["Cache-Control"] = "no-store"
    if not request.headers.get("X-SurveySync-Project"):
        raise HTTPException(409, "Open a project before checking health.")
    with shell.project_lock:
        project = require_panel_project(request)
        revision = project.manifest.get("revision")
    # Source and report verification may read large files. Never hold UI locks here.
    result = build_health(project)
    with shell.project_lock:
        if project is not shell.current_project or revision != project.manifest.get("revision"):
            raise HTTPException(409, "Project changed. Refresh project health.")
        runtime = shell._fieldbook_app_module().runtime
        with runtime.lock, runtime.storage.lock:
            result["book"] = None
            if current_context()["bound"]:
                jobs = (runtime.job, runtime.import_job)
                result["book"] = fieldbook_summary(
                    runtime.storage.state, any(j.running for j in jobs),
                    any(bool(getattr(j, "error", None)) for j in jobs),
                )
    result["checked"] = datetime.now(timezone.utc).isoformat()
    return result
