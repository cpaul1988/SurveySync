# SurveySync Project Status

Last updated: 2026-12-24 (CST)

Definitive shared development handoff for Gemini and ChatGPT. All feasible development work for SurveySync 10's 3-view review workspace is complete; release promotion is awaiting upstream **Pillow `13.1.0`** (scheduled **January 2, 2027**).

## PR & Branch Summary
- **`main` (`23f24c6`):** Baseline; failing `SurveySync Quality #296` on `CVE-2026-137940`.
- **PR #29 (`feature/fieldbook-chatgpt-sign-in` -> `main`):** **Merged** (`9.5.4-beta.3`, 6/6 checks passed on `4ad0c17`).
- **PR #30 (`fix/fieldbook-preview-progress` -> `main`):** **Draft** (`9.5.4-beta.4`, commit `5005c95`, 50 files changed).
- **PR #31 (`docs/project-status-record` -> `main`):** **Draft** — this status record.
- **PR #32 (`feature/surveysync-10-workspace` -> `fix/fieldbook-preview-progress`):** **Draft** — SurveySync 10 combined 3-view review workspace (CSS overlap fixed in `4b1a73f`, test view-reset fixed in `15f4d94`, listener/timer remount leak fixed in latest commit).

## Release-Readiness Checklist

### 1. Completed Work
- [x] Integrated 3-view workspace (`Field book`, `Pipe map`, `Review table`) sharing one draft (`guide.js`, `index.html`, `note-checks.js`, `review-workspace.css`, `review-workspace.js`, `check_guided_review.py`, `tests/fieldbook_workspace.test.cjs`).
- [x] Applied all 4 edge-case fixes: named unresolved destinations, case-normalized `id()` matching preserving leading zeroes, `td[data-field="review_state"]` Draft target, attribute-safe `esc()`.
- [x] Fixed `.review-form` / `.rw-links` pointer-event overlap (`4b1a73f`) with explicit grid placement across desktop (`>=1111px`), reduced-width (`<=1110px`), and narrow (`<=820px`) breakpoints.
- [x] Fixed `localStorage` `'map'` state leaking into zoom test (`15f4d94`).
- [x] Fixed duplicate `input`/`click` listeners and pending `setTimeout` leak on repeated `mount()` calls (`layout.__rwCleanup`).
- [x] Verified **0 test failures** across all 3 Windows CI runs on `15f4d94` (`UI Validation`: `1126 passed`, `Quality`: `1125 passed` / `69.56%` cov, `Repair Acceptance`: `1126 passed`).
- [x] Verified **5/5** Node unit tests + synthetic sanitary/storm workflow + 10k/20k JS module benchmarks (`10k`: `24.19 ms` index, `0.93 ms` 40-row render, `27.35 MB` RSS; `20k`: `40.30 ms` index, `1.39 ms` 40-row render, `43.57 MB` RSS — *Node sandbox only, not WebView2/GTX 1650 Max-Q*).
- [x] Confirmed **0 matches** for `ImageMath` across the entire repo (GitHub indexing banner cleared).
- [x] Audited `installer/SurveySync.iss`, `scripts/verify_update_cycle.py`, and `fieldbook_sync/ocr_local.py` (user data, `.fbs`, `.paddleenv`, appearance settings preserved; clean terminate/kill + port `8765` release).
- [x] Version consistency verified across `RELEASE_ID.txt` (`9.5.4-beta.4`), `VERSION.txt` (`9.5.4`), `BUILD_MANIFEST.json`, `installer/SurveySync.iss`, and `index.html` (`?v=9.5.4-beta.4`).

### 2. Unresolved Minor Code / Workflow Hygiene Items (Non-Blocking)
- [ ] `actions/setup-go@v5` in `ui-validation.yml` (L26–28) and `repair-acceptance.yml` (L28–30) omits `cache: false`, causing non-blocking `go.sum` cache-miss warnings.
- [ ] GitHub Actions Node.js 20 deprecation warnings on `actions/checkout@v4`, `setup-go@v5`, `setup-node@v4`, `setup-python@v5`, `upload-artifact@v4` (upgrade in a separate maintenance PR).
- [ ] Local grep for `TiffImagePlugin` (remote browser blocked that GitHub search URL).
- [ ] Note: `surveysync-ui-evidence` (`25.2 MB`, artifact ID `17815428820`, run `51701545399`) is a `.zip` with no inline preview on GitHub; screenshots have **not** yet been visually opened or reviewed.

### 3. Upstream Blocker (Cannot Be Fixed in Repo Without Weakening Security)
- [ ] **Pillow `CVE-2026-137940` (`GHSA-rr9w-vmjp-9cg9`):** Affects `pillow 13.0.0`. No `13.0.1` or `13.1.0` exists on PyPI yet; `13.1.0` is scheduled for **January 2, 2027** (issue `#10276`).
  - *Policy upheld:* Security checks NOT disabled, vulnerabilities NOT suppressed, PR #30 temporary beta exception NOT extended.

### 4. Physical-Computer Verification Tasks (CP & Ron — Windows 11, GTX 1650 Max-Q)
- [ ] Download and visually inspect `surveysync-ui-evidence` (`17815428820`) screenshots from run `51701545399`.
- [ ] Fresh install + upgrade over existing SurveySync confirming `.fbs` projects, SQLite points, review history, appearance, `.paddleenv` models, and correction-learning data survive intact.
- [ ] Test actual handwritten field books with Local OCR (cloud/Gemini disabled) — verify `Prepare Upload`, `Preview`, and `Local OCR` responsiveness and error messages.
- [ ] Verify `Field book`, `Pipe map`, and `Review table` across maximized, `1366x768`, `1280x720`, `1110px`, and `820px` widths in light and dark themes (no overlap, unsaved drafts preserved, cancelled map jump preserves `#editPointId`).
- [ ] Confirm survey accuracy spot-check: `03389` vs `3389` distinct, `3394` flagged `Check 3394`, missing dip `—`, zero dip `0`, `Undo suggestion` leaves handwritten evidence untouched.
- [ ] Verify clean shutdown during background work (no orphaned process on port `8765`).

## Release Procedure (When Pillow `13.1.0` Ships)
1. Run `scripts/check_pillow_update.py` to regenerate hashed locks for `pillow==13.1.0` (`win_amd64` `cp312` wheel verified).
2. Confirm full Windows CI passes **green** with zero exceptions (remove PR #30's expired `beta_test_exception`).
3. With explicit user approval: merge PR #32 -> PR #30 -> `main`, bump version/cache strings cleanly (keep unsigned installer disclosure + SHA-256 checksum).
