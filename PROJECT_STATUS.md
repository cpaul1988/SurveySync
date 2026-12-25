# SurveySync Project Status

Last updated: 2026-12-24 (CST)

Shared development record for transitions between Gemini and ChatGPT.

## Repository & PR Status
- **Repository:** `cpaul1988/SurveySync` (default branch `main`)
- **Latest `main` commit:** `23f24c6` (*"Resume Beta and Stable with verified 9.5.4 installer, preserve Devel..."*) — failing `SurveySync Quality #296` on `CVE-2026-137940`.
- **PR #29 (`feature/fieldbook-chatgpt-sign-in` -> `main`):** **Merged** (*"SurveySync 9.5.4-beta.3 — FieldBook grid azimuths, OCR fixes and Windows repair"*). Passed 6/6 checks on `4ad0c17`.
- **PR #30 (`fix/fieldbook-preview-progress` -> `main`):** **Draft** (*"SurveySync 9.5.4-beta.4 — Smart FieldBook Review, project health and Windows packaging checks"*, commit `5005c95`, 50 files changed).
- **PR #31 (`docs/project-status-record` -> `main`):** **Draft** — this shared development record.
- **PR #32 (`feature/surveysync-10-workspace` -> `fix/fieldbook-preview-progress`):** **Draft** — SurveySync 10 combined 3-view review workspace (latest commit `15f4d9485210d288727e9f405e6bbe46cc1d9399`). Zero test failures across all 3 runs on `15f4d94`.

## Exact CI Outcomes on PR #32 Commit `15f4d94`
All three runs **passed pytest with 0 test failures** (confirming both `4b1a73f` CSS overlap fix and `15f4d94` `Field book` view-reset fix resolved `test_guided_review`) and failed solely at `scripts/audit_locks.py` (`pillow 13.0.0` / `CVE-2026-137940`, because PR #30's temporary exception strictly applies only to PR #30):
- **UI Validation (`51701545399` / `browser-ui-and-installer`, #130):** **Failure** (`7m 28s` total) — `1126 passed, 1 skipped, 1 warning`. Artifacts: **`surveysync-ui-evidence` (`25.2 MB`, UI screenshots and trace)**, `source-for-ui-validation` (`6.77 MB`).
- **Quality (`51701545406` / `quality`, #314):** **Failure** (`4m 18s` total) — `1125 passed, 2 skipped, 1 warning`, coverage `69.56%` (req. `54.0%`). Artifact: `coverage` (`58.7 KB`).
- **Repair Acceptance (`51701545424` / `installed-windows`, #117):** **Failure** (`6m 29s` total) — `1126 passed, 1 skipped, 1 warning`. Artifact: `SurveySync_Repair_Acceptance_Evidence` (`6.84 MB`). Downstream 11 installer/lifecycle/migration steps skipped because the unchanged release gate exited 1.
- *Non-blocking annotations:* Node.js 20 deprecation warnings on GitHub Actions v4/v5 actions; `go.sum` cache miss warning on `ui-validation` / `repair-acceptance`.

## 10k & 20k Structure JS Benchmarks (`review-workspace.js`)
*Measured in Node.js `v18.20.4` sandbox (JS module timings only — NOT full Windows 11 WebView2 / GTX 1650 Max-Q startup or image-load measurements):*
| Structures | Index | Resolve | Plot | Filter Unreviewed | 40-Row Table Render | HTML Size | RSS | Heap Used |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 10,000 | `24.19 ms` | `0.34 ms` | `0.24 ms` | `0.26 ms` | `0.93 ms` | `9,708 B` | `27.35 MB` | `12.18 MB` |
| 20,000 | `40.30 ms` | `0.12 ms` | `0.12 ms` | `1.27 ms` | `1.39 ms` | `9,708 B` | `43.57 MB` | `21.88 MB` |

## Error-Handling & Upgrade-Preservation Review
- **`installer/SurveySync.iss`:** Stable `AppId`, `UsePreviousAppDir=yes`, `PrivilegesRequired=lowest`, excludes `.venv`, `.paddleenv`, `runtime`, and user data on overwrite. `[InstallDelete]` removes only legacy FieldBook executables/shortcuts, explicitly leaving `%LOCALAPPDATA%\FieldBookSync` and `.fbs` files untouched. `[UninstallDelete]` leaves `%LOCALAPPDATA%` user data intact.
- **`scripts/verify_update_cycle.py`:** Tests `same-version-numbered-beta`, `released-9.4.1-migration`, and `released-9.4.0-migration` via disposable local HTTPS CA, asserting confirmation gating, staged SHA-256 check, SQLite `canonical_points` snapshot preservation, unchanged CSV/sentinel hashes, persisted `/api/v9/config/ui` appearance, and clean shutdown/port `8765` release.
- **`fieldbook_sync/ocr_local.py`:** Validates `.paddleenv` Python version (`3.11`–`3.13`), strips conflicting `PYTHONHOME`/`PYTHONPATH`/`python314` `PATH`, bounds math-library threads, enforces UTF-8, verifies spotting model/source image SHA-256, handles `PaddleCancelled` with clean terminate/kill, reports per-page retries/failures without aborting the batch, and handles corrupt cache `OSError` safely.
- **Note / minor CI hygiene gap:** Restore-cache warnings for missing `go.sum` and Node.js 20 action deprecation warnings appear on Windows workflows (non-blocking).

## Pillow Security Blocker (`CVE-2026-137940`)
- **Advisory:** `GHSA-rr9w-vmjp-9cg9` — medium-severity integer overflow (`CWE-190`) in Pillow `ImageMath` (`DIV_I`/`MOD_I`) on crafted mode-`I` TIFFs.
- **Repo audit:** `repo:cpaul1988/SurveySync ImageMath` returned **0 matches** across all code, issues, PRs, discussions, and commits (indexing banner cleared).
- **Upstream fix:** Pillow `13.1.0` is `(unreleased)` and scheduled for **January 2, 2027** (issue `#10276`). `13.0.0` remains latest on PyPI.
- **Policy upheld:** Security checks NOT disabled, vulnerabilities NOT suppressed, PR #30's temporary beta exception NOT extended.

## Manual Acceptance Checklist (CP & Ron)
1. **Install & Upgrade (Windows 11, GTX 1650 Max-Q):** Verify fresh install and upgrade over existing SurveySync preserve projects (`.fbs`), SQLite points, review history, appearance/theme, `.paddleenv` local AI models, and correction-learning data.
2. **Unsigned Installer Warning:** Confirm Windows SmartScreen unsigned-build disclosure is clearly documented before distribution.
3. **Actual Handwritten Field Books:** Run Local OCR (no cloud/Gemini enabled) and confirm `Prepare Upload`, `Preview`, and `Local OCR` respond properly with clear progress/error states.
4. **3-View Review Workspace (`Field book`, `Pipe map`, `Review table`):** Verify switching preserves unsaved drafts, `Unsaved changes` indicator updates immediately, cancelling a map jump retains `#editPointId`/edits, and no panels overlap at maximized, `1366x768`, `1280x720`, `1110px`, and `820px` widths in light and dark themes.
5. **Survey Accuracy Spot-Check:** Confirm leading-zero IDs (`03389` vs `3389`) stay distinct, 4-digit IDs are flagged (`Check 3394`) rather than treated as azimuths, missing dips stay blank (`—`), zero dips stay `0`, and `Undo suggestion` restores original values without modifying handwritten evidence.
6. **Export & Shutdown:** Export accepted records, compare spot-checked measurements to handwritten notes, close mid-operation and confirm clean exit with no orphaned process on port `8765`.

## Draft Release Notes — SurveySync 10 Beta (HOLD — Blocked on Pillow `13.1.0`)
- **Status:** Draft only — **do not publish or promote** until Pillow `13.1.0` ships on PyPI and `scripts/audit_locks.py` passes cleanly.
- **Highlights:**
  - Combined 3-view FieldBook review workspace (**Field book**, **Pipe map**, **Review table**) sharing a single live draft with unsaved-change protection.
  - North-up, equal-scale pipe map plotting exact written links only, with named unresolved destination diagnostics (`not found`, `duplicate ID`, `missing coordinates`, `same coordinates as origin`).
  - Preserved leading zeroes, explicit flagging of out-of-range azimuths (`Check <value>`), zero-vs-blank preservation, and explicit grid layout fixing panel overlap across desktop and narrow viewports.
- **Local-First & Privacy:** Local OCR/AI remains the default on Windows 11 (GTX 1650 Max-Q 4GB VRAM). Cloud/Gemini integration inside SurveySync stays disabled unless explicitly approved. Free/no paid API credits required.
- **Unsigned Build Disclosure:** Windows beta installer is **unsigned**; Windows SmartScreen may display an unrecognized-app warning. Verify the published SHA-256 checksum before installing.

## Next Steps
1. Wait for Pillow `13.1.0` on PyPI (scheduled **January 2, 2027**), then run `scripts/check_pillow_update.py` to regenerate hashed locks and rerun full Windows CI without exceptions.
2. Review the `surveysync-ui-evidence` (`25.2 MB`) screenshots from run `51701545399` and run the CP & Ron manual acceptance checklist on Windows 11 / GTX 1650 Max-Q.
3. Only after green CI and explicit approval: merge PR #32 -> PR #30 -> `main` and prepare the unsigned beta release with SHA-256 checksum.
