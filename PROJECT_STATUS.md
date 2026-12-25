# SurveySync Project Status

Last updated: 2026-12-24 (CST)

This file is the shared development record for transitions between Gemini and ChatGPT.

## Repository & PR Status
- **Repository:** `cpaul1988/SurveySync` (default branch `main`)
- **Latest `main` commit:** `23f24c6` (*"Resume Beta and Stable with verified 9.5.4 installer, preserve Devel..."*) — failing `SurveySync Quality #296` on `CVE-2026-137940`.
- **PR #29 (`feature/fieldbook-chatgpt-sign-in` -> `main`):** **Merged** (*"SurveySync 9.5.4-beta.3 — FieldBook grid azimuths, OCR fixes and Windows repair"*, 34 commits, +13,834 / -773 across 114 files). Passed 6/6 checks on `4ad0c17`.
- **PR #30 (`fix/fieldbook-preview-progress` -> `main`):** **Draft** (*"SurveySync 9.5.4-beta.4 — Smart FieldBook Review, project health and Windows packaging checks"*, commit `5005c95`, 50 files changed, +4,181 / -145).
- **PR #31 (`docs/project-status-record` -> `main`):** **Draft** — this shared development record.
- **PR #32 (`feature/surveysync-10-workspace` -> `fix/fieldbook-preview-progress`):** **Draft** — SurveySync 10 combined 3-view review workspace (CSS overlap fixed in `4b1a73f`; follow-up test view reset committed on `feature/surveysync-10-workspace`). Not merged; targets PR #30, not `main`.

## Exact CI Outcomes on PR #32 Commit `4b1a73f`
- **SurveySync Native Security ([`51700393178`](https://github.com/cpaul1988/SurveySync/actions/runs/51700393178)):** **Success** (1m 35s, artifact `native-security-evidence`).
- **SurveySync Remaining Audit Acceptance ([`51700393209`](https://github.com/cpaul1988/SurveySync/actions/runs/51700393209)):** `actual-external-gis` **Success** (1m 39s); `connected-desktop` **Failure** (5m 33s) — `1 failed, 1125 passed, 1 skipped`. Pipe-map button click passed; failed later at `[data-zoom="in"]` not visible because `localStorage` persisted `'map'` view from the new test block.
- **SurveySync Repair Acceptance ([`51700393133`](https://github.com/cpaul1988/SurveySync/actions/runs/51700393133)):** **Failure** (6m 4s) — `1 failed, 1125 passed, 1 skipped`. Same `[data-zoom="in"]` visibility failure after `'map'` persisted in `localStorage`.
- **SurveySync Quality ([`51700393134`](https://github.com/cpaul1988/SurveySync/actions/runs/51700393134)):** **Failure** (3m 49s) — `1125 passed, 2 skipped` (`69.57%` coverage vs `54.0%` required). Blocked strictly by `scripts/audit_locks.py` flagging `pillow 13.0.0` for `CVE-2026-137940`.
- **SurveySync UI Validation ([`51700393148`](https://github.com/cpaul1988/SurveySync/actions/runs/51700393148)):** Still running at last check (6m 45s elapsed inside `Run full release gate and compile candidate installer`).

## Priority 1 — Resolution Summary
1. **CSS overlap (`4b1a73f`) — RESOLVED & CONFIRMED:** Explicit non-overlapping `grid-column`/`grid-row` placement fixed `.review-form` intercepting `.rw-links button[data-destination]` across desktop (`>=1111px`), reduced-width (`<=1110px`), and narrow (`<=820px`) breakpoints.
2. **Persisted `'map'` view in `check_guided_review.py` — FIXED:** After verifying the cancelled map-jump dialog, `check_guided_review.py` now clicks `Field book` and asserts `.evidence-pane` is visible before the subsequent zoom test (`[data-zoom="in"]`).

## Priority 2 — Pillow Security Blocker (`CVE-2026-137940`)
- **Advisory:** `CVE-2026-137940` / `GHSA-rr9w-vmjp-9cg9` — medium-severity integer overflow (`CWE-190`) in Pillow `ImageMath` `DIV_I` / `MOD_I` (`src/_imagingmath.c`) when dividing `INT32_MIN` by `-1` on a crafted mode-`I` TIFF.
- **Full-repo `ImageMath` code search:** **0 matches** across all code, issues, PRs, discussions, and commits on GitHub (indexing banner cleared). `TiffImagePlugin` search URL was blocked in remote browser and should be verified locally if needed.
- **Release status:** Upstream marks Pillow `13.1.0` as `(unreleased)` with official release issue `#10276` scheduled for **January 2, 2027**. `13.0.0` (2026-10-16) remains latest on PyPI.
- **Policy upheld:** Security checks NOT disabled, vulnerabilities NOT suppressed, PR #30's temporary beta exception (`2026-12-24 00:00 UTC`–`2026-12-26 06:00 UTC`) NOT extended.

## Local Synthetic Test & Benchmarks (Node v18.20.4 Sandbox)
- **Unit tests (`tests/fieldbook_workspace.test.cjs`):** **5/5 passed**.
- **Synthetic sanitary + storm workflow:** **PASS** (leading-zero `03389` vs `3389`, multi-pipe MH, missing dip rendered as `—`, zero dip preserved as `0`, conflicting azimuth `3394` flagged `Check 3394`, duplicate `ST01`, unlocated `ST02`, missing `9999`).
- **2,000-structure JS benchmarks** *(Node sandbox only; not Windows 11 WebView2 / GTX 1650 Max-Q full-app timings)*: `neighborhoodIndexMs: 6.44`, `neighborhoodResolveMs: 0.07`, `plotLinksMs: 0.36`, `tablePage40RenderMs: 1.16` (`9352` bytes HTML), `rssMB: 17.8`.

## Beta Readiness & Next Steps
1. Watch the re-run of PR #32's Windows CI after the `check_guided_review.py` `Field book` return fix (`Repair Acceptance`, `Remaining Audit Acceptance`, `UI Validation`).
2. Keep beta release **blocked** until Pillow `13.1.0` publishes on PyPI (scheduled Jan 2, 2027) and `scripts/check_pillow_update.py` + `scripts/audit_locks.py` pass without exceptions.
3. Run final Windows desktop/WebView2 visual QA and prepare unsigned beta installer (with unsigned disclosure, SHA-256 checksum, and config/model preservation verification) only after all gates pass.

## Standing Guardrails
- Development branches and PRs only; no direct pushes to `main`, PR merges, or public releases/auto-updates without explicit approval.
- Local-first OCR/AI (Windows 11, GTX 1650 Max-Q 4GB VRAM); Gemini cloud integration inside SurveySync stays disabled unless explicitly approved.
- Survey accuracy rules: 4-digit point IDs are NOT azimuths; preserve leading zeroes; never guess missing measurements or silently modify handwritten observations; distinguish written observations vs calculated values vs AI interpretations; flag discrepancies; maintain audit trail.
