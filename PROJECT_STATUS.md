# SurveySync Project Status

Last updated: 2026-12-24 (CST)

This file is the shared development record for transitions between Gemini and ChatGPT.

## Repository & PR Status
- **Repository:** `cpaul1988/SurveySync` (default branch `main`)
- **Latest `main` commit:** `23f24c6` (*"Resume Beta and Stable with verified 9.5.4 installer, preserve Devel..."*) — failing `SurveySync Quality #296` on `CVE-2026-137940`.
- **PR #29 (`feature/fieldbook-chatgpt-sign-in` -> `main`):** **Merged** (*"SurveySync 9.5.4-beta.3 — FieldBook grid azimuths, OCR fixes and Windows repair"*, 34 commits, +13,834 / -773 across 114 files). Passed 6/6 checks on `4ad0c17`.
- **PR #30 (`fix/fieldbook-preview-progress` -> `main`):** **Draft** (*"SurveySync 9.5.4-beta.4 — Smart FieldBook Review, project health and Windows packaging checks"*, commit `5005c95`, 50 files changed, +4,181 / -145).
- **PR #31 (`docs/project-status-record` -> `main`):** **Draft** — this shared development record.
- **PR #32 (`feature/surveysync-10-workspace` -> `fix/fieldbook-preview-progress`):** **Draft** — SurveySync 10 combined 3-view review workspace (7 files + CSS grid overlap fix `4b1a73f`). Not merged; targets PR #30, not `main`.

## Priority 1 — Pipe-Map / `.review-form` Overlap Fix (PR #32)
- **Failure observed on `f4f046e`:** `tests/test_guided_review.py::test_guided_review` timed out clicking `.rw-links button[data-destination]` (`← 3394`) because `<div class="review-form">` intercepted pointer events (runs `51698333072` and `51698332633`).
- **Root cause:** `guide.css` uses `.point-rail` (not `.review-rail`) with `grid-column: 1 / -1` at `<=1110px`, while `review-workspace.css` relied on CSS Grid auto-placement for `.rw-map`/`.review-form` and a self-referencing `@container review` query on `.review-layout`.
- **Fix committed (`4b1a73f`):** Replaced auto-placement and self-referencing `@container` queries with explicit non-overlapping `grid-column`/`grid-row` placement for `.rw-bar`, `.point-rail`, `.evidence-pane`, `.rw-map`, `.rw-table`, and `.review-form` at desktop (`>=1111px`), reduced-width (`<=1110px`), and narrow (`<=820px`) breakpoints. Added `display: none !important` for inactive views.
- **Verification:** Awaiting updated Windows CI run results on `4b1a73f` (do not force Playwright clicks or raise timeouts).

## Priority 2 — Pillow Security Blocker (`CVE-2026-137940`)
- **Advisory:** `CVE-2026-137940` / `GHSA-rr9w-vmjp-9cg9` — medium-severity integer overflow (`CWE-190`) in Pillow `ImageMath` `DIV_I` / `MOD_I` (`src/_imagingmath.c`) when dividing `INT32_MIN` by `-1` on a crafted mode-`I` TIFF.
- **Release status:** Upstream marks Pillow `13.1.0` as `(unreleased)`. Official Pillow release issue `#10276` schedules `13.1.0` for **January 2, 2027**. `13.0.0` (2026-10-16) remains the latest release on PyPI.
- **`scripts/check_pillow_update.py`:** Stages a Pillow-only `13.x` candidate (`> 13.0.0`) via `uv pip compile --generate-hashes` and verifies the `win_amd64` `cp312` binary wheel and `scripts/audit_locks.py` in a temp directory outside the repo. Cannot succeed until Pillow `13.1.0` publishes on PyPI.
- **Policy upheld:** Security checks were NOT disabled, vulnerabilities were NOT suppressed, and PR #30's temporary beta exception (`2026-12-24 00:00 UTC`–`2026-12-26 06:00 UTC`, scoped only to `browser-ui-and-installer` and `installed-windows`) was NOT extended.
- **Repo-wide `ImageMath` check:** GitHub code search returned 0 matches while indexing was in progress; verify locally across all source files once checked out.

## SurveySync 10 Workspace Status (PR #32 Commits)
- `939397d` — `fieldbook_sync/static/guide.js` (`isDirty()`, `canLeave()`, `reviewWorkspace.mount()`, `showEvidence()` locate wrapper)
- `26f0c7d` — `fieldbook_sync/static/index.html` (loads `review-workspace.css` / `review-workspace.js`)
- `39b2f9d` — `fieldbook_sync/static/note-checks.js` (`!img.getClientRects().length` guard, exports `destination`)
- `0d14966` — `scripts/check_guided_review.py` (test coordinates + 3-view Playwright assertions)
- `d519651` — `tests/fieldbook_workspace.test.cjs` (5/5 Node unit tests passing locally on Node v18.20.4)
- `42700b8` — `fieldbook_sync/static/review-workspace.css` (initial 3-view stylesheet)
- `f4f046e` — `fieldbook_sync/static/review-workspace.js` (shared draft + all 4 edge-case fixes: named unresolved destinations, case-normalized `id()`, `td[data-field="review_state"]`, attribute-safe `esc()`)
- `4b1a73f` — `fieldbook_sync/static/review-workspace.css` (explicit grid placement overlap fix)

## Beta Readiness & Next Steps
1. Verify PR #32 CI runs on commit `4b1a73f` (especially `SurveySync UI Validation` and `SurveySync Repair Acceptance` Playwright `test_guided_review`).
2. Keep beta promotion blocked until Pillow `13.1.0` ships on PyPI (scheduled Jan 2, 2027) and `scripts/check_pillow_update.py` + full `audit_locks.py` pass without exceptions.
3. Run local `ImageMath` grep and full Windows desktop/Playwright visual pass before any approved beta build (must carry unsigned-build disclosure, SHA-256 checksum, and preserve user configs/local AI models/projects).

## Standing Guardrails
- Development branches and PRs only; no direct pushes to `main`, PR merges, or public releases/auto-updates without explicit approval.
- Local-first OCR/AI (Windows 11, GTX 1650 Max-Q 4GB VRAM); Gemini cloud integration inside SurveySync stays disabled unless explicitly approved.
- Survey accuracy rules: 4-digit point IDs are NOT azimuths; preserve leading zeroes; never guess missing measurements or silently modify handwritten observations; distinguish written observations vs calculated values vs AI interpretations; flag discrepancies; maintain audit trail.
