# SurveySync Project Status

Last updated: 2026-12-24 (CST)

**Status: SurveySync 10 feature set is frozen.** All feasible development, stabilization, and unit-test work is complete. Release promotion is awaiting upstream **Pillow `13.1.0`** security clearance (scheduled **January 2, 2027**) and physical Windows 11 validation by CP and Ron.

## Repository & Pull Request Summary
- **`main` (`23f24c6`):** Baseline; failing `SurveySync Quality #296` on `CVE-2026-137940`.
- **PR #29 (`feature/fieldbook-chatgpt-sign-in` -> `main`):** **Merged** (`9.5.4-beta.3`, 6/6 checks passed on `4ad0c17`).
- **PR #30 (`fix/fieldbook-preview-progress` -> `main`):** **Draft** (`9.5.4-beta.4`, commit `5005c95`, 50 files changed).
- **PR #31 (`docs/project-status-record` -> `main`):** **Draft** — this shared development record.
- **PR #32 (`feature/surveysync-10-workspace` -> `fix/fieldbook-preview-progress`):** **Draft** — SurveySync 10 combined 3-view review workspace (latest commit `62ff545`: 6th remount-cleanup test; runtime fix `e5d0cec`).
- **PR #33 (`chore/ci-go-cache-hygiene` -> `main`):** **Draft** — adds `cache: false` to `actions/setup-go@v5` in `ui-validation.yml` (`54b7c8d`) and `repair-acceptance.yml` (`31b4c26`) to silence `go.sum` cache warnings. *(Node.js 20 -> 24 major Action upgrades deferred until after Pillow `13.1.0` clears CI.)*

## Verified CI Results on PR #32 Commit `e5d0cec`
All 4 failing runs **passed pytest and coverage** with zero test failures and were blocked solely by `scripts/audit_locks.py` flagging **`pillow 13.0.0` / `CVE-2026-137940`** (fix versions blank):
| Workflow | Run ID | Status | Duration | Test Counts | Failing Gate |
| --- | --- | --- | --- | --- | --- |
| **Quality** (`#317`) | `51703905301` | **Failure** | `4m 17s` | `1125 passed, 2 skipped` (`69.56%` cov) | `scripts/audit_locks.py` (`CVE-2026-137940`) |
| **UI Validation** (`#133`) | `51703905300` | **Failure** | `6m 35s` | `1126 passed, 1 skipped` (`69.56%` cov) | `scripts/audit_locks.py` (`CVE-2026-137940`) |
| **Repair Acceptance** (`#120`) | `51703905326` | **Failure** | `6m 51s` | `1126 passed, 1 skipped` | `scripts/audit_locks.py` (`CVE-2026-137940`) |
| **Remaining Audit Acceptance** (`#107`) | `51703905325` | **Failure** | `5m 10s` | `connected-desktop`: `1126 passed, 1 skipped`; `actual-external-gis`: **Success** (`1m 30s`) | `scripts/audit_locks.py` (`CVE-2026-137940`) |
| **Native Security** (`#26`) | `51703905414` | **Success** | `1m 37s` | — (`native-security-evidence`, `3.58 KB`) | None |

## Local Test Verification
- **`node --test tests/fieldbook_workspace.test.cjs`:** **6/6 passed** (Node `v18.20.4`), including the new remount cleanup test (`62ff545`) confirming listeners do not accumulate, duplicate callbacks do not fire, stale drafts are not retained, and pending `setTimeout` timers are cleared.
- **Synthetic sanitary/storm workflow:** **PASS** (`03389` vs `3389`, missing dip `—`, zero dip `0`, azimuth `3394` flagged `Check 3394`, duplicate/unlocated/missing destinations flagged).
- **10k/20k JS benchmarks** *(Node sandbox only — not Windows 11 WebView2 / GTX 1650 Max-Q)*: `10k` (`24.19 ms` index, `0.93 ms` 40-row render, `27.35 MB` RSS); `20k` (`40.30 ms` index, `1.39 ms` 40-row render, `43.57 MB` RSS).

## Visual Inspection Artifacts (Download Required)
The remote cloud browser cannot unpack `.zip` artifacts or preview them inline on GitHub; screenshots have **not** been visually inspected yet:
- Run `51701545399` (`15f4d94`): `surveysync-ui-evidence` (ID `17815428820`, `25.2 MB`) — `https://github.com/cpaul1988/SurveySync/actions/runs/51701545399/artifacts/17815428820`
- Run `51703905300` (`e5d0cec`): `surveysync-ui-evidence` (ID `17816132673`) — `https://github.com/cpaul1988/SurveySync/suites/139731467161/artifacts/17816132673`

## Pillow `13.1.0` Upgrade Procedure (When Published — Scheduled Jan 2, 2027)
1. Confirm `pillow 13.1.0` (with `win_amd64` `cp312` binary wheel) is live on PyPI.
2. Run `python scripts/check_pillow_update.py` to stage the Pillow-only `13.x` candidate, verify hashes via `uv pip compile --generate-hashes`, confirm the `win_amd64` `cp312` wheel, and validate `scripts/audit_locks.py` passes with zero exceptions.
3. Apply the generated lockfile diff (`requirements.lock`, `requirements-dev.lock`) on a clean branch and remove PR #30's expired `beta_test_exception()` from `scripts/audit_locks.py`.
4. Run full Windows CI (`Quality`, `UI Validation`, `Repair Acceptance`, `Remaining Audit Acceptance`, `Native Security`) — confirm **all green** with zero exceptions.
5. Build the candidate unsigned Windows beta installer, record its SHA-256 checksum, verify the unsigned SmartScreen disclosure, and run CP & Ron's acceptance checklist before approving any merge or release.

## Manual Acceptance Checklist (CP & Ron — Windows 11, GTX 1650 Max-Q)
- [ ] Download and visually inspect `surveysync-ui-evidence` screenshots (`17815428820` or `17816132673`).
- [ ] Fresh install + upgrade over existing SurveySync preserving `.fbs` projects, SQLite points, review history, appearance, `.paddleenv` models, and correction-learning data.
- [ ] Test actual handwritten field books with Local OCR (cloud/Gemini disabled) — verify `Prepare Upload`, `Preview`, and `Local OCR` responsiveness and error messages.
- [ ] Verify `Field book`, `Pipe map`, and `Review table` at maximized, `1366x768`, `1280x720`, `1110px`, and `820px` widths in light and dark themes (no overlap, drafts preserved, cancelled map jump preserves `#editPointId`).
- [ ] Confirm survey accuracy spot-check: `03389` vs `3389` distinct, `3394` flagged `Check 3394`, missing dip `—`, zero dip `0`, `Undo suggestion` leaves handwritten evidence untouched.
- [ ] Verify clean shutdown during background processing (no orphaned process on port `8765`).

## Standing Guardrails
- Development branches and PRs only; no direct pushes to `main`, PR merges, public releases, or auto-updates without explicit approval.
- Local-first OCR/AI (Windows 11, GTX 1650 Max-Q 4GB VRAM); Gemini cloud integration inside SurveySync stays disabled unless explicitly approved.
- Survey accuracy: 4-digit point IDs are NOT azimuths; preserve leading zeroes; never guess missing measurements or silently modify handwritten observations.
