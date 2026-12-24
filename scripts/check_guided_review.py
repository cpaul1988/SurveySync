"""Exercise the actual desktop HTML and scripts with in-memory synthetic project responses."""
import json
import os
import tempfile
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def check(browser):
    page = browser.new_page(viewport={"width": 1440, "height": 900})
    page.set_default_timeout(8500)
    errors, writes = [], []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    project = dict(project_id="demo", name="Drainage survey", root="test", crs="EPSG:2278",
                   counts=dict(points=4, open_qa=2))
    state = dict(project_name="Demo", selected_profile="Test", survey_count=4, page_count=1,
                 status_counts={"YES": 4}, qa_review_count=2, settings={"provider": "manual"},
                 project_revision=1, project_context={"project_id":"demo"}, result_count=4, job={"complete": True}, import_job={})
    rows = [
        dict(point_id=str(i), status="YES", dip_status="YES", code="MH", category="Structure",
             review_state="ACCEPTED" if i == 3392 else "UNREVIEWED", qa_needs_review=i != 3390,
             pipes=[dict(dip=0 if i == 3389 else 4.75, diameter_in=12, material="PVC")],
             evidence_records=[dict(page_number=1, page_id="test", source_name="Book",
                                    bbox=[260, 280, 490, 430])] if i != 3390 else [])
        for i in (3389, 3390, 3392, 3394)
    ]
    data = {
        "/api/v9/status": {"project": project},
        "/api/v9/config": {"brands": []},
        "/api/v9/fieldbook/context": dict(**project, bound=True, token="demo-session"),
        "/api/v9/projects/recent": {"projects": [dict(name="Other survey", valid=True, exists=True, path="test2")]},
        "/api/state": state, "/api/profiles": [dict(name="Test", codes=[])],
        "/api/results": rows, "/api/unmatched": [], "/api/field-note-profiles": [],
        "/api/import-job": {"phase": "complete", "running": False, "kind": "survey"},
    }
    fail = {"save": True}

    def route(req):
        request = req.request
        url = urlsplit(request.url)
        path = url.path
        if url.netloc != "survey.test":
            errors.append("Unexpected external request " + url.netloc)
            return req.abort()
        if path in ("/", "/fieldbook"):
            name = "surveysync" if path == "/" else "fieldbook_sync"
            return req.fulfill(path=ROOT / name / "static/index.html")
        if path == "/api/page/test":
            return req.fulfill(content_type="image/svg+xml", body=(
                '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1050">'
                '<rect width="100%" height="100%" fill="#fffdf1"/>'
                '<text x="220" y="350" font-size="26">Sample note</text></svg>'))
        if path.startswith("/api/"):
            if request.method in ("PUT", "POST"):
                writes.append((path, request.method))
            if path.startswith("/api/results/"):
                row = next(r for r in rows if r["point_id"] == path.split("/")[3])
                if request.headers.get("x-surveysync-project") != "demo-session":
                    errors.append("Missing project scope")
                if request.method == "PUT":
                    if fail["save"]:
                        return req.fulfill(status=409, json={"detail": "Simulated revision conflict"})
                    row.update(json.loads(request.post_data))
                elif path.endswith("/accept"):
                    row["review_state"] = "ACCEPTED"
                return req.fulfill(json=row)
            return req.fulfill(json=data.get(path, {}))
        name = path.replace("/surveysync-static/", "surveysync/static/")
        if name.startswith("/static/"):
            name = "fieldbook_sync" + name
        file = ROOT / name.lstrip("/")
        if file.is_file() and ROOT in file.resolve().parents:
            return req.fulfill(path=file)
        return req.fulfill(status=404)

    page.route("**/*", route)
    try:
        page.goto("http://survey.test/")
        expect(page.locator("#jobHeading")).to_have_text("Drainage survey")
        expect(page.locator("#jobRecents")).to_contain_text("Other survey")
        page.locator('[data-task="book"]').click()
        frame = page.frame_locator("#fieldbookFrame")
        f = frame.locator
        expect(f("#nextTitle")).to_have_text("Review the results")
        with tempfile.TemporaryDirectory() as folder:
            source = Path(folder)
            (source / "points.csv").write_text("id,n,e,z,code",encoding="utf-8")
            (source / "spec.pdf").write_bytes(b"example")
            (source / "ignore.doc").write_bytes(b"ignore")
            f("#jobFolder").set_input_files(folder)
            expect(f(".job-files input")).to_have_count(2)
            f(".job-files input").first.check()
            f("#stageJob").click()
            expect(f("#nextAction")).to_contain_text("Import selected files")
            expect(f("#analyzeBtn")).to_be_disabled()
            f("#nextAction").click()
            assert not any(path.startswith("/api/import-") for path, _ in writes)
            f("#clearStaged").click()
            expect(f("#nextTitle")).to_have_text("Review the results")
        f("#walkthrough").click()
        f("#tourNext").click()
        f("#tourNext").click()
        f("#tourWrong").click()
        expect(f("#tourHint")).to_contain_text("angle")
        f("#tourNext").click()
        f("#tourNext").click()
        f("#advancedView").check()
        expect(f("#metricCards")).to_be_visible()
        f("#advancedView").uncheck()
        expect(f("#metricCards")).to_be_hidden()
        f("#nextAction").click()
        expect(f("#remainingCount")).to_contain_text("3 awaiting")
        f("#focusFilter").select_option("dips")
        expect(f("#remainingCount")).to_contain_text("0 shown")
        f("#focusFilter").select_option("issues")
        expect(f("#remainingCount")).to_contain_text("2 awaiting")
        f("#reviewFirst").click()
        expect(f("#editPointId")).to_have_value("3389")
        f('[data-zoom="in"]').click()
        f("#editNotes").fill("Confirmed in book")
        f("#nextResultBtn").click()
        expect(f("#editPointId")).to_have_value("3389")
        f("#acceptNext").click()
        expect(f(".toast.error").last).to_contain_text("revision conflict")
        expect(f("#editNotes")).to_have_value("Confirmed in book")
        assert not any(path.endswith("/accept") for path, _ in writes)
        fail["save"] = False
        f("#acceptNext").click()
        expect(f("#editPointId")).to_have_value("3394")
        assert rows[0]["notes"] == "Confirmed in book" and rows[0]["review_state"] == "ACCEPTED"
        page.set_viewport_size({"width": 1024, "height": 700})
        expect(f("#acceptNext")).to_be_visible()
        f("#editNotes").press("Control+Enter")
        expect(f("#modal")).to_be_hidden()
        assert rows[-1]["review_state"] == "ACCEPTED"
        assert not any(path.endswith("/analyze") or "/chatgpt/" in path for path, _ in writes)
        f("#checkPackage").click()
        expect(f("#modalBody")).to_contain_text("1 awaiting review")
        f("#seePending").click()
        expect(f("#remainingCount")).to_contain_text("1 shown")
        f("#reviewFirst").click()
        expect(f(".evidence-pane")).to_contain_text("No field-book image")
        f("#modalClose").click()
        page.locator('.module-tab[data-module="Home"]').click()
        expect(page.locator("#jobResume")).to_contain_text("Review structures")
        page.locator('[data-task="book"]').click()
        expect(f("#continueReview")).to_contain_text("3390")
        f("#continueReview").click()
        expect(f("#editPointId")).to_have_value("3390")
        assert not errors, errors
        print("PASS guided home, tour, modes, filters, save conflict, next, shortcuts, export and project scope")
    except Exception:
        print("Browser errors", errors, "writes", writes)
        print(page.locator("body").inner_text()[:600])
        for child in page.frames[1:]:
            print(child.locator("body").inner_text()[:700])
        raise
    finally:
        page.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        check(pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH") or None))
