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
    state["performance"] = {"hardware":{"nvidia_gpu_name":"GTX 1650", "nvidia_gpu":True,"nvidia_vram_gb":4}}
    state["settings"].update(
        ollama_base_url="http://127.0.0.1:11434",ollama_model="example",ollama_profile="custom",ollama_batch_pages=1,
        gemini_model="",openai_model="",anthropic_model="",gemini_batch_pages=4,confidence_threshold=0.85,
        status_rule="POINT_ID_FOUND",elevation_is_rim=False,network_max_distance=1500,network_bearing_tolerance=25,
        performance_mode="balanced",ocr_mode="blocks",spotting_model_dir="",rod_bust_enabled=False,rod_bust_search_radius=15,
        rod_bust_max_slope_percent=8,rod_bust_increment_tolerance=0.08,rod_bust_min_neighbors=2)
    rows = [
        dict(point_id=str(i), status="YES", dip_status="YES", code="MH", category="Structure",
             review_state="ACCEPTED" if i == 3392 else "UNREVIEWED", qa_needs_review=i != 3390,
             pipes=[dict(dip=0 if i == 3389 else 4.75, diameter_in=12, material="PVC")],
             evidence_records=[dict(page_number=1, page_id="test", source_name="Book",
                                    bbox=[260, 280, 490, 430])] if i != 3390 else [])
        for i in (3389, 3390, 3392, 3394)
    ]
    rows[0]["pipes"][0]["connected_point_id"] = "3394"
    rows[0]["pipes"][0]["azimuth_deg"] = 3394
    rows[0].update(easting=100, northing=100)
    rows[-1].update(easting=200, northing=120)
    rows[-1]["pipes"][0]["connected_point_raw"] = "to 3389"
    for example in (rows[0], rows[-1]):
        example["pipes"][0]["material"] = "PYC"
    rows[0]["pipes"][0]["dip"] = 3.68
    rows[0]["notes"] = "Trapped; B.O.S. 10.22; T.O.W. 7.82."
    rows[0]["evidence_records"][0]["ocr_text"] = "DIP 3.65 / 12 PVC"
    rows[0]["evidence_records"][0].update(
        matched_point_id="3389", relationship_status="supported", spatial_evidence_key="test-graph",
        pipes=[dict(material="PYC", dip=3.68, source_page_id="test", association_status="supported",
                    association_text_ids=["t"])])
    graph = dict(status="complete", truncated=False, source={"page_id":"test"},
                 paths=[dict(id="a", evidence="original_pixels", original_resolution_verified=True)],
                 associations=[dict(text_id="t", point_id="3389", status="supported", path_ids=["a"])],
                 text_regions=[dict(id="t", text="DIP 3.65", source="ocr", source_view="original",
                                    bbox=[260, 280, 490, 430])])
    learning = {"enabled":False, "scope":"local-demo", "stored":False, "rules":[]}
    rule = dict(code="MH", field="material", original="PYC", replacement="PVC", profile="", template="",
                count=2, examples=["3300","3301"], status="ready")
    network_data = {
        "geographic_ready":False, "live_preview":False,
        "structures":[
            dict(point_id="3389",easting=100,northing=100,code="MH",status="YES",
                 pipes=[dict(connected_point_raw="to 3394",material="PVC",diameter_in=12,dip=0)]),
            dict(point_id="3394",easting=200,northing=120,code="MH",status="YES",
                 pipes=[dict(connected_point_raw="3389",material="RCP",diameter_in=18,dip=4.75),
                        dict(azimuth_deg=0)]),
            dict(point_id="3390",easting=200,northing=160,code="MH",status="YES",pipes=[]),
        ],
        "edges":[
            dict(from_point="3389",to_point="3394",from_pipe_index=1,status="STRONG",distance=100),
            dict(from_point="3394",to_point="3389",from_pipe_index=1,status="STRONG",distance=100),
            dict(from_point="3394",to_point="3390",from_pipe_index=2,status="SUGGESTED",distance=60),
        ],
    }
    data = {
        "/api/network":network_data, "/api/map/state":{"layers":[], "bookmarks":[]},
        "/api/correction-learning": learning,
        "/api/fieldbook-spatial/test-graph": graph,
        "/api/chatgpt/status": {"csrf": "synthetic", "profiles": []},
        "/api/ai/status": {"automatic_plan":{"effective_provider":"hybrid"},"no_cloud_fallback":True,
                           "ollama":{"models":["qwen3-vl:2b-instruct"],"ready":True}},
        "/api/paddle/status": {"verified":True, "bridge_ready":True, "installed":True,"device":"cpu"},
        "/api/v9/status": {"project": project},
        "/api/v9/project-health": dict(project_id="demo", root="test", points=4, issues={},
            checked="2026-12-24T00:00:00Z", checks=[dict(code="HEALTH_CRS", name="crs", status="PASS")],
            book=dict(results=4, pending=3, accepted=1, rejected=0, examples=["3389", "3390", "3394"]),
            delivery=dict(checks={"report_present":False, "coordinate_context":True},
                          required={"report_present":True, "coordinate_context":True}, enforced=False)),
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
                '<text x="220" y="350" font-size="26">DIP 3.65</text></svg>'))
        if path.startswith("/api/"):
            if path == "/api/chatgpt/pipe-azimuth":
                # Local coordinate preview receives only the two IDs.
                assert json.loads(request.post_data) in [
                    {"source":"3389","destination":"3394"},
                    {"source":"3394","destination":"to 3389"},
                ]
                direction = json.loads(request.post_data)
                if direction["source"] == "3389":
                    return req.fulfill(json={"status":"calculated", "to_point":"3394",
                                             "calculated_deg":78.690068, "basis":"projected_grid"})
                return req.fulfill(json={"status":"unknown_crs"})
            if request.method in ("PUT", "POST"):
                writes.append((path, request.method))
            if path == "/api/correction-learning" and request.method == "POST":
                change = json.loads(request.post_data)
                assert change["scope"] == "local-demo"
                enabled = change["action"] == "enable"
                learning.update(enabled=enabled,stored=change["action"]!="forget",rules=[rule] if enabled else [])
            if path == "/api/settings" and request.method == "POST":
                saved = json.loads(request.post_data)
                assert saved["status_rule"] == "POINT_ID_FOUND" and saved["rod_bust_enabled"] is False
                assert saved["provider"] == "auto" and saved["performance_mode"] == "auto"
                assert not any("key" in k for k in saved)
                state["settings"].update(saved)
                return req.fulfill(json=state["settings"])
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
        f("#setupLocal").click()
        expect(f("#deviceSummary")).to_contain_text("Under 6 GB")
        auto = frame.get_by_role("button", name="Apply auto", exact=True)
        auto.click()
        assert not any(p == "/api/settings" for p, _ in writes)
        page.once("dialog", lambda dialog: dialog.accept())
        auto.click()
        expect(f("#modal")).to_be_hidden()
        assert state["settings"]["provider"] == "auto"
        with tempfile.TemporaryDirectory() as folder:
            source = Path(folder)
            (source / "points.csv").write_text("id,n,e,z,code",encoding="utf-8")
            (source / "spec.pdf").write_bytes(b"example")
            (source / "ignore.doc").write_bytes(b"ignore")
            f("#jobFolder").set_input_files(folder)
            expect(f(".job-files input")).to_have_count(2)
            f(".job-files input").first.check()
            f("#findFile").fill("spec.pdf")
            expect(f("#stageJob")).to_be_disabled()
            expect(f("#fileCount")).to_contain_text("hidden")
            f("#findFile").fill("")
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
        expect(f("#checkCount")).to_contain_text("2")
        f("#localLearning summary").click()
        frame.get_by_role("button",name="Enable local learning").click()
        expect(f("#localLearning summary")).to_contain_text("1 ready")
        expect(f(".learning-body")).to_contain_text("3300, 3301")
        f('[data-question="Field-note checks"]').click()
        expect(f("#remainingCount")).to_contain_text("2 shown")
        f("#reviewFirst").click()
        # The recognized data is prefilled and editable beside the untouched original.
        expect(f(".rw-evidence-head")).to_have_text("Original handwriting")
        expect(f(".rw-reading-head h3")).to_have_text("Digital field book")
        expect(f(".rw-ready-flag")).to_have_text("Ready to review")
        expect(f("#reviewImage")).to_be_visible()
        expect(f("#editPointId")).to_have_value("3389")
        expect(f(".p-dip")).to_have_value("3.68")
        expect(f(".p-dia")).to_have_value("12")
        expect(f(".p-mat")).to_have_value("PYC")
        expect(f("#editNotes")).to_have_value("Trapped; B.O.S. 10.22; T.O.W. 7.82.")
        expect(f(".p-to")).to_have_attribute("data-rw-empty", "true")
        expect(f(".p-to")).to_have_attribute("placeholder", "Not recorded")
        expect(f(".rw-reading-diagnostics")).to_have_js_property("open", False)
        assert f("#pipeEditors").evaluate(
            "el => !!(el.compareDocumentPosition(document.querySelector('.note-checks')) & Node.DOCUMENT_POSITION_FOLLOWING)"
        )
        assert f(".evidence-pane").bounding_box()["x"] < f(".review-form").bounding_box()["x"]
        before_manual = list(writes)
        # Use real draft inputs and the same local grid event as production.
        expect(f(".fb-dial #editPointId")).to_have_value("3389")
        expect(f(".fb-rim")).to_be_visible()
        expect(f(".fb-ray")).to_have_count(0)  # "3394" is a point, never 3394 degrees.
        expect(f(".fb-key")).to_contain_text("Check angle")
        f(".p-az").fill("130")
        expect(f(".fb-ray")).to_have_attribute("data-source", "written")
        expect(f(".fb-key")).to_contain_text("130°")
        line = f(".fb-stroke").first
        assert float(line.get_attribute("x2")) > 130 and float(line.get_attribute("y2")) > 130
        f(".p-to").fill("3394")
        expect(f(".p-grid")).to_contain_text("78.6901°")
        expect(f(".fb-ray")).to_have_attribute("data-source", "written")
        f(".p-az").fill("")
        expect(f(".fb-ray")).to_have_attribute("data-source", "grid")
        expect(f(".p-az")).to_have_value("")
        assert float(line.get_attribute("x2")) > 130 and float(line.get_attribute("y2")) < 130
        f(".p-to").fill("")
        expect(f(".fb-ray")).to_have_count(0)
        f(".p-az").fill("0")
        expect(line).to_have_attribute("x1", "130")
        expect(line).to_have_attribute("y1", "73")
        f("#addPipeBtn").click()
        f(".p-az").nth(1).fill("270")
        expect(f(".fb-ray")).to_have_count(2)
        expect(f('.fb-ray[data-pipe-number="2"] .fb-stroke')).to_have_attribute("x2","24")
        f('.fb-key button[data-pipe-number="1"]').click()
        expect(f(".p-az").first).to_be_focused()
        expect(f('.fb-ray[data-pipe-number="1"]')).to_have_attribute("data-active","true")
        f(".p-az").first.fill("130")
        f(".p-dip").nth(1).fill("4.75")
        evidence_dir = ROOT / "ui-evidence"
        evidence_dir.mkdir(parents=True, exist_ok=True)
        f(".review-form").evaluate("el => { el.scrollTop = 0; }")
        page.screenshot(path=str(evidence_dir / "digital-fieldbook-two-pipes.png"))
        f(".remove-pipe").nth(1).click()
        expect(f(".fb-ray")).to_have_count(1)
        f(".p-az").fill("3394")
        expect(f(".fb-ray")).to_have_count(0)
        f(".p-dip").fill("0")
        expect(f(".p-dip")).to_have_attribute("data-rw-empty", "false")
        expect(f(".rw-dirty-flag")).to_have_text("Unsaved changes")
        f(".p-dip").fill("")
        expect(f(".p-dip")).to_have_attribute("data-rw-empty", "true")
        f(".p-dip").fill("3.68")
        expect(f(".p-dip")).to_have_attribute("data-rw-empty", "false")
        f(".p-to").fill("3394")
        expect(f(".p-to")).to_have_value("3394")
        expect(f(".p-to")).to_have_attribute("data-rw-empty", "false")
        f(".p-to").fill("")
        expect(f(".p-to")).to_have_attribute("data-rw-empty", "true")
        expect(f(".rw-ready-flag")).to_have_text("Ready to review")
        assert writes == before_manual and rows[0]["pipes"][0]["dip"] == 3.68
        f(".review-form details").filter(has_text="Raw OCR observation (read-only)").locator("summary").click()
        expect(f(".review-form .raw-ocr")).to_have_text("DIP 3.65 / 12 PVC")
        f(".review-form details").filter(has_text="Raw OCR observation (read-only)").locator("summary").click()
        expect(f(".note-checks")).to_contain_text("outside the azimuth range")
        expect(f(".note-checks")).to_contain_text("3300, 3301")
        expect(f(".smart-pair")).to_contain_text("Current · 3.68")
        expect(f(".smart-pair")).to_contain_text("Page OCR · 3.65")
        expect(f(".p-dip.smart-flag")).to_have_count(1)
        frame.get_by_role("button", name="Show handwriting", exact=True).click()
        expect(f(".smart-ink")).to_be_visible()
        frame.get_by_role("button", name="Try 3.65 in draft", exact=True).click()
        expect(f(".p-dip")).to_have_value("3.65")
        assert rows[0]["pipes"][0]["dip"] == 3.68
        frame.get_by_role("button", name="Pipe map", exact=True).click()
        expect(f(".rw-map svg line")).to_have_count(1)
        expect(f(".evidence-pane")).to_be_hidden()
        frame.get_by_role("button", name="Show handwriting", exact=True).click()
        expect(f(".review-layout")).to_have_attribute("data-workspace", "book")
        expect(f(".smart-ink")).to_be_visible()
        frame.get_by_role("button", name="Review table", exact=True).click()
        expect(f(".rw-table tbody tr")).to_have_count(2)
        expect(f(".rw-table")).to_contain_text("3.65")
        expect(f(".rw-edit")).to_contain_text("Unsaved changes")
        frame.get_by_role("button", name="Pipe map", exact=True).click()
        page.once("dialog", lambda dialog: dialog.dismiss())
        f(".rw-links button[data-destination]").first.click()
        expect(f("#editPointId")).to_have_value("3389")
        expect(f(".p-dip")).to_have_value("3.65")
        assert rows[0]["pipes"][0]["dip"] == 3.68
        frame.get_by_role("button", name="Field book", exact=True).click()
        expect(f(".evidence-pane")).to_be_visible()
        evidence_dir = ROOT / "ui-evidence"
        evidence_dir.mkdir(parents=True, exist_ok=True)
        prev_vp = page.viewport_size
        prev_page_theme = page.evaluate("document.documentElement.getAttribute('data-theme')")
        prev_frame_theme = f("html").evaluate("el => el.getAttribute('data-theme')")

        def capture_workspace(name, theme=None, viewport=None):
            if viewport is not None:
                page.set_viewport_size(viewport)
            if theme is not None:
                page.evaluate("t => document.documentElement.setAttribute('data-theme', t)", theme)
                f("html").evaluate("(el, t) => el.setAttribute('data-theme', t)", theme)
            page.wait_for_timeout(150)
            page.screenshot(path=str(evidence_dir / name), full_page=False)

        try:
            capture_workspace("workspace-fieldbook-1440x900-light.png", theme="light", viewport={"width": 1440, "height": 900})
            capture_workspace("workspace-fieldbook-1440x900-dark.png", theme="dark")
            frame.get_by_role("button", name="Pipe map", exact=True).click()
            capture_workspace("workspace-pipemap-1440x900-light.png", theme="light")
            capture_workspace("workspace-pipemap-1440x900-dark.png", theme="dark")
            frame.get_by_role("button", name="Review table", exact=True).click()
            capture_workspace("workspace-reviewtable-1440x900-light.png", theme="light")
            capture_workspace("workspace-reviewtable-1440x900-dark.png", theme="dark")
            frame.get_by_role("button", name="Field book", exact=True).click()
            capture_workspace("workspace-combined-1366x768-light.png", theme="light", viewport={"width": 1366, "height": 768})
            capture_workspace("workspace-combined-1280x720-light.png", theme="light", viewport={"width": 1280, "height": 720})
            capture_workspace("workspace-combined-1280x720-dark.png", theme="dark")

            def assert_in_viewport(locator, label):
                expect(locator).to_be_visible()
                box = locator.bounding_box()
                assert box is not None and box["width"] > 0 and box["height"] > 0, f"{label} has empty box: {box}"
                vp = page.viewport_size
                tol = 2
                assert box["x"] >= -tol, f"{label} clipped left: {box} in {vp}"
                assert box["y"] >= -tol, f"{label} clipped top: {box} in {vp}"
                assert box["x"] + box["width"] <= vp["width"] + tol, f"{label} clipped right: {box} in {vp}"
                assert box["y"] + box["height"] <= vp["height"] + tol, f"{label} clipped bottom: {box} in {vp}"

            for vp in ({"width": 1366, "height": 768}, {"width": 1280, "height": 720}):
                page.set_viewport_size(vp)
                page.wait_for_timeout(150)
                frame.get_by_role("button", name="Field book", exact=True).click()
                assert_in_viewport(f(".rw-bar"), f"rw-bar@{vp['width']}x{vp['height']}")
                assert_in_viewport(f("[data-rw-maximize]"), f"maximize@{vp['width']}x{vp['height']}")
                assert_in_viewport(f(".review-actions"), f"review-actions@{vp['width']}x{vp['height']}")
                frame.get_by_role("button", name="Pipe map", exact=True).click()
                assert_in_viewport(f(".rw-links"), f"rw-links@{vp['width']}x{vp['height']}")
                frame.get_by_role("button", name="Field book", exact=True).click()

            page.set_viewport_size({"width": 1280, "height": 720})
            page.wait_for_timeout(150)
            orig_notes = f("#editNotes").input_value()
            try:
                f("#editNotes").fill("TEMP-MAX-CHECK")
                expect(f(".rw-dirty-flag")).to_be_visible()
                f("[data-rw-maximize]").click()
                expect(f("#modal.review-modal .modal-panel")).to_have_attribute("data-rw-maximized", "true")
                expect(f("[data-rw-maximize]")).to_have_attribute("aria-pressed", "true")
                capture_workspace("workspace-combined-1280x720-maximized-light.png", theme="light")
                capture_workspace("workspace-combined-1280x720-maximized-dark.png", theme="dark")
                frame.get_by_role("button", name="Pipe map", exact=True).click()
                frame.get_by_role("button", name="Review table", exact=True).click()
                frame.get_by_role("button", name="Field book", exact=True).click()
                assert f("#editNotes").input_value() == "TEMP-MAX-CHECK"
                f("[data-rw-maximize]").click()
                expect(f("#modal.review-modal .modal-panel")).to_have_attribute("data-rw-maximized", "false")
                expect(f("[data-rw-maximize]")).to_have_attribute("aria-pressed", "false")
                assert f("#editNotes").input_value() == "TEMP-MAX-CHECK"
            finally:
                f("#editNotes").fill(orig_notes)
        finally:
            if prev_page_theme is not None:
                page.evaluate("t => document.documentElement.setAttribute('data-theme', t)", prev_page_theme)
            else:
                page.evaluate("document.documentElement.removeAttribute('data-theme')")
            if prev_frame_theme is not None:
                f("html").evaluate("(el, t) => el.setAttribute('data-theme', t)", prev_frame_theme)
            else:
                f("html").evaluate("el => el.removeAttribute('data-theme')")
            if prev_vp:
                page.set_viewport_size(prev_vp)
        frame.get_by_role("button", name="Undo suggestion").click()
        expect(f(".p-dip")).to_have_value("3.68")
        frame.get_by_role("button",name="Use PVC",exact=True).click()
        expect(f(".p-mat")).to_have_value("PVC")
        assert rows[0]["pipes"][0]["material"] == "PYC"
        frame.get_by_role("button",name="Undo suggestion").click()
        expect(f(".p-mat")).to_have_value("PYC")
        move = frame.get_by_role("button", name="Move 3394 to destination")
        move.click()
        expect(f(".p-az")).to_have_value("")
        expect(f(".p-to")).to_have_value("3394")
        expect(f(".note-checks")).to_contain_text("Draft only")
        frame.get_by_role("button", name="Undo suggestion").click()
        expect(f(".p-az")).to_have_value("3394")
        expect(f(".p-to")).to_have_value("")
        assert rows[0]["pipes"][0]["azimuth_deg"] == 3394
        f("#modalClose").click()
        frame.get_by_role("button",name="Pause learning").click()
        expect(f("#localLearning summary")).to_contain_text("Paused")
        f("#reviewFirst").click()
        expect(f(".note-checks")).to_contain_text("outside the azimuth range")
        expect(frame.get_by_role("button",name="Use PVC",exact=True)).to_have_count(0)
        f("#modalClose").click()
        page.once("dialog", lambda dialog: dialog.accept())
        frame.get_by_role("button",name="Forget learning").click()
        expect(f("#localLearning summary")).to_contain_text("Off")
        f("#localLearning summary").click()
        f("#surveyQuestion").fill("Find point 3394")
        f("#surveyQuestion").press("Enter")
        expect(f("#surveyAnswer")).to_contain_text("1 of 4")
        expect(f("#resultsTable tbody")).to_contain_text("3394")
        f('[data-question="Missing reciprocal connections"]').click()
        expect(f("#remainingCount")).to_contain_text("1 shown")
        expect(f("#resultsTable tbody")).to_contain_text("3389")
        f("#surveyQuestion").fill("delete point 3389")
        f("#surveyQuestion").press("Enter")
        expect(f("#surveyAnswer")).to_contain_text("No filters changed")
        assert not any(path.startswith("/api/results/") for path, _ in writes)
        f("#resetFilters").click()
        f("#focusFilter").select_option("dips")
        expect(f("#remainingCount")).to_contain_text("0 shown")
        f("#focusFilter").select_option("issues")
        expect(f("#remainingCount")).to_contain_text("2 awaiting")
        f("#reviewFirst").click()
        expect(f("#editPointId")).to_have_value("3389")
        f('[data-zoom="in"]').click()
        move.click()
        f("#editNotes").fill("Confirmed in book")
        f("#nextResultBtn").click()
        expect(f("#editPointId")).to_have_value("3389")
        f("#acceptNext").click()
        expect(f(".toast.error").last).to_contain_text("revision conflict")
        expect(f("#editNotes")).to_have_value("Confirmed in book")
        expect(f(".p-to")).to_have_value("3394")
        assert rows[0]["pipes"][0]["azimuth_deg"] == 3394
        assert not any(path.endswith("/accept") for path, _ in writes)
        fail["save"] = False
        f("#acceptNext").click()
        expect(f("#editPointId")).to_have_value("3394")
        assert rows[0]["notes"] == "Confirmed in book" and rows[0]["review_state"] == "ACCEPTED"
        assert rows[0]["pipes"][0]["azimuth_deg"] is None
        assert rows[0]["pipes"][0]["connected_point_raw"] == "3394"
        expect(f(".note-checks")).to_contain_text("No conflicts")
        page.set_viewport_size({"width": 1024, "height": 700})
        expect(f("#acceptNext")).to_be_visible()
        f("#editNotes").press("Control+Enter")
        expect(f("#modal")).to_be_hidden()
        assert rows[-1]["review_state"] == "ACCEPTED"
        assert not any(path.endswith("/analyze") or "/chatgpt/" in path for path, _ in writes)
        f("#checkPackage").click()
        expect(f("#modalBody")).to_contain_text("1 awaiting review")
        expect(f("#seeChecks")).to_contain_text("0")
        f("#seePending").click()
        expect(f("#remainingCount")).to_contain_text("1 shown")
        f("#reviewFirst").click()
        expect(f(".evidence-pane")).to_contain_text("No field-book image")
        expect(f("#editPointId")).to_have_value("3390")
        expect(f("#continueReview")).to_contain_text("3390")
        f("#modalClose").click()
        page.locator('.module-tab[data-module="Home"]').click()
        expect(page.locator("#jobResume")).to_contain_text("Review structures")
        page.locator('[data-task="book"]').click()
        expect(f("#continueReview")).to_contain_text("3390")
        f("#continueReview").click()
        expect(f("#editPointId")).to_have_value("3390")
        f("#modalClose").click()
        page.set_viewport_size({"width":1440,"height":900})
        page.locator('.module-tab[data-module="Home"]').click()
        page.locator('[data-task="map"]').click()
        expect(f("#pipeToggle")).to_contain_text("2 flagged")
        before = list(writes)
        f("#pipeToggle").click()
        expect(f("#pipeItems .pair-card")).to_have_count(2)
        expect(f("#mapOverlay .pipe-mark")).to_have_count(2)
        f("#pipeScope").select_option("conflict")
        expect(f("#mapOverlay .pipe-mark")).to_have_count(1)
        f("#pipeItems [data-locate]").click()
        f("#mapOverlay .pipe-mark path").last.click()
        expect(f("#pairDetail")).to_contain_text("Different diameters")
        expect(f(".pipe-end").first).to_contain_text("Point 3389")
        expect(f(".pipe-end").last).to_contain_text("Point 3394")
        f("#pairPages").click()
        expect(f("#pairEvidence img")).to_have_count(2)
        f("#modalClose").click()
        f("#pipeScope").select_option("all")
        f("#pipeFind").fill("3390")
        expect(f("#pipeItems .pair-card")).to_have_count(1)
        f("#pipeItems [data-compare]").click()
        expect(f("#pairDetail")).to_contain_text("Inferred")
        f("#pairPages").click()
        expect(f("#pairEvidence")).to_contain_text("No linked page")
        f("#modalClose").click()
        f("#pipeDone").click()
        expect(f("#mapOverlay .pipe-mark")).to_have_count(0)
        expect(f("#networkEdges .edge-item")).to_have_count(3)
        data["/api/v9/project-health"]["book"].update(pending=1, accepted=3, examples=["3390"])
        page.locator('.module-tab[data-module="Home"]').click()
        expect(page.locator("#healthHome")).to_contain_text("1 of 2 delivery checks passed")
        page.locator('#healthHome [data-health="qa"]').click()
        expect(page.locator("#healthDetail")).to_contain_text("Generate a current review report")
        page.locator('#healthDetail [data-health="todo"]').click()
        expect(f("#focusFilter")).to_have_value("todo")
        expect(f("#remainingCount")).to_contain_text("1 shown")
        assert before == writes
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
