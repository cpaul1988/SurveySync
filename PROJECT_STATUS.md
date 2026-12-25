
# SurveySync Project Status

Last updated: 2026-12-24 (CST)

This file is the shared development record for transitions between Gemini and ChatGPT.

## Repository & PR Status
- **Repository:** `cpaul1988/SurveySync` (default branch `main`)
- **Latest `main` commit:** `23f24c6` (*"Resume Beta and Stable with verified 9.5.4 installer, preserve Devel..."*) — failing `SurveySync Quality #296` on dependency audit (`CVE-2026-137940`)
- **PR #29 (`feature/fieldbook-chatgpt-sign-in` -> `main`):** **Merged** (*"SurveySync 9.5.4-beta.3 — FieldBook grid azimuths, OCR fixes and Windows repair"*, 34 commits, +13,834 / -773 across 114 files). Passed 6/6 checks on `4ad0c17`.
- **PR #30 (`fix/fieldbook-preview-progress` -> `main`):** **Draft** (*"SurveySync 9.5.4-beta.4 — Smart FieldBook Review, project health and Windows packaging checks"*, 12 commits ahead of `main`, latest commit `5005c95`, 50 files changed, +4,181 / -145).

## CI Blocker: `CVE-2026-137940` (`pillow 13.0.0`)
All three inspected failing workflows passed their full test suites with zero test failures and failed only at `scripts/audit_locks.py` (`pip-audit` flagging `pillow 13.0.0` for `CVE-2026-137940`, with no fix version listed on PyPI yet):
- **PR #30 — SurveySync Quality #308 (`quality`):** `1125 passed, 2 skipped, 1 warning`, coverage `69.56%` (req. `54.0%`).
- **PR #30 — SurveySync Remaining Audit Acceptance #98 (`connected-desktop`):** `1126 passed, 1 skipped, 1 warning` (`actual-external-gis` passed). Downstream native, LAS/LAZ, desktop, and DXF checks were skipped.
- **`main` (`23f24c6`) — SurveySync Quality #296 (`quality`):** `1105 passed, 1 skipped, 1 warning`, coverage `69.24%` (req. `54.0%`).

### Vulnerability & Exception Status
- **CVE-2026-137940:** Medium-severity integer overflow (`CWE-190`, CVSS 3.1: 4.7) in Pillow `ImageMath` integer divide/modulo (`DIV_I` / `MOD_I` in `src/_imagingmath.c`) when dividing `INT32_MIN` by `-1` on a crafted mode-`I` TIFF.
- **Fix availability:** Advisory lists fix in Pillow `13.1.0`, but `13.0.0` (released 2026-10-16) is still the latest release on PyPI.
- **Existing PR #30 exception:** Commit `5005c95` already added a time-limited `beta_test_exception()` in `scripts/audit_locks.py` (active `2026-12-24 00:00 UTC` to `2026-12-26 06:00 UTC`) intentionally scoped to `GITHUB_JOB` in `{"browser-ui-and-installer", "installed-windows"}`. Regular `quality` and `connected-desktop` jobs intentionally remain failing, enforced by `tests/test_beta4_audit_scope.py`.
- **Pending verification:** GitHub code search for `ImageMath` was still indexing on 2026-12-24 (0 matches returned with indexing banner). Confirm locally across the repo that `ImageMath` is not used on untrusted mode-`I` TIFFs before deciding whether to widen the exception or wait for Pillow `13.1.0`.

## SurveySync 10 Workspace Patch Status
Not yet committed on `main` or PR #30 (`fix/fieldbook-preview-progress`):
- Missing files: `fieldbook_sync/static/review-workspace.js`, `fieldbook_sync/static/review-workspace.css`, `tests/fieldbook_workspace.test.cjs`
- Already modified in PR #30 (check for merge conflicts before applying): `fieldbook_sync/static/guide.js`, `fieldbook_sync/static/index.html`, `fieldbook_sync/static/note-checks.js`, `scripts/check_guided_review.py`

### Main-Thread Review Notes (`SurveySync-10-Workspace.patch`, 542 lines)
- One shared review draft across Field book, Pipe map, and Review table (`guide.js` exposes `isDirty()` and passes `canLeave`; `drawMap` and `makeTable` read `collectPipes()` without mutating `rows`; `note-checks.js` guards `!img.getClientRects().length`).
- Preserves leading zeroes (`03389` vs `3389`), plots only exact written links via `noteChecks.destination()`, flags out-of-range azimuths like `3394` as `Check 3394`, equal-scale north-up plot.
- Minor edge cases to address during integration:
  1. Unresolved legend shows only a count rather than listing which destinations failed.
  2. `neighborhood()` checks `assignment.trim() !== current.point_id` without normalizing case via `id()`.
  3. Active table row `"Draft"` badge relies on the first `<td>` being Review.
  4. Confirm host `esc()` escapes double quotes for `data-destination` / `data-id` attributes.

## Standing Guardrails
- Development branches and PRs only; do not push directly to `main`, merge PRs, or publish releases/auto-updates without explicit approval.
- Local-first OCR/AI (Windows 11, GTX 1650 Max-Q 4GB VRAM); Gemini cloud integration inside SurveySync stays disabled unless explicitly approved.
- Survey accuracy rules: 4-digit point IDs are NOT azimuths; preserve leading zeroes; never guess missing measurements or silently modify handwritten observations; distinguish written observations vs calculated values vs AI interpretations; flag discrepancies; maintain audit trail.
- Any Windows beta installer must include unsigned-build disclosure.
