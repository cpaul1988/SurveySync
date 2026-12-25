# SurveySync Project Status

Last updated: 2026-12-24 (CST)

**Status: SurveySync 10 feature set is frozen and final verification pass is complete.** Stopping point: awaiting upstream **Pillow `13.1.0`** (scheduled **January 2, 2027**), CP & Ron's physical **Windows 11 / GTX 1650 Max-Q** verification pass, and explicit user merge approval.

## Outstanding Pull Requests & Check Statuses
| PR | Branch -> Base | Status | Latest Commit | Checks Snapshot |
| --- | --- | --- | --- | --- |
| **#29** | `feature/fieldbook-chatgpt-sign-in` -> `main` | **Merged** | `4ad0c17` | 6/6 passed (`9.5.4-beta.3`) |
| **#30** | `fix/fieldbook-preview-progress` -> `main` | **Draft** | `5005c95` | **4 passed, 2 failed** (`native-provenance-and-scan`, `installed-windows`, `actual-external-gis`, `browser-ui-and-installer` passed via PR #30 beta exception; `quality` & `connected-desktop` failed on `CVE-2026-137940`) |
| **#31** | `docs/project-status-record` -> `main` | **Draft** | *this commit* | `1 passed, 1 failed, 3 in progress` as of snapshot (`actual-external-gis` passed; `connected-desktop` failed) |
| **#32** | `feature/surveysync-10-workspace` -> `fix/fieldbook-preview-progress` | **Draft** | `62ff545` | **2 passed, 4 failed** (`native-provenance-and-scan`, `actual-external-gis` passed; `quality`, `connected-desktop`, `installed-windows`, `browser-ui-and-installer` failed strictly on `CVE-2026-137940`; `e5d0cec` passed 1,125–1,126 pytest tests with 0 failures) |
| **#33** | `chore/ci-go-cache-hygiene` -> `main` | **Draft** | `31b4c26` | `1 passed, 3 failed, 1 in progress` as of snapshot (`cache: false` on `actions/setup-go@v5`) |

## Cloud AI / Offline Guardrail Audit (`fieldbook_sync/cloud_review.py`)
- **Gemini / Google AI:** **0 references** in `fieldbook_sync/cloud_review.py`.
- **Disabled by default:** Optional single-page OpenAI/ChatGPT review uses `approved: StrictBool = False`; `ReviewService.run()` raises `ConnectionError` unless `approved is True`.
- **Explicit two-step consent:** `POST /api/chatgpt/preview-image` never issues a token; `POST /api/chatgpt/preview` runs local PaddleOCR first and issues a single-use 300s `approval_token` bound to project, page ID, client, model, local OCR text, and image SHA-256.
- **Data minimization & local-only:** Strips EXIF/ICC (`pixels.info.clear()`), caps PNG at 12 MB / 2400×2400, keeps survey coordinates out of AI payloads/caches, sends `"store": False`, restricts routes to localhost + CSRF header (`x-surveysync-ai`), and falls back to local OCR on error with no retry or paid fallback.

## Synthetic Verification, Benchmarks & Screenshot Limitation
- **`node --test tests/fieldbook_workspace.test.cjs`:** **6/6 passed** (Node `v18.20.4`), including remount cleanup test (`62ff545`).
- **Synthetic sanitary/storm workflow:** **PASS** (`03389` vs `3389`, missing dip `—`, zero dip `0`, azimuth `3394` flagged `Check 3394`, duplicate/unlocated/missing destinations flagged).
- **10k/20k JS benchmarks** *(Node sandbox only — not Windows 11 WebView2 / GTX 1650 Max-Q)*: `10k` (`24.19 ms` index, `0.93 ms` 40-row render, `27.35 MB` RSS); `20k` (`40.30 ms` index, `1.39 ms` 40-row render, `43.57 MB` RSS).
- **Sandbox Playwright / Screenshots:** `playwright_py` is **not installed** in the sandbox (no local FastAPI backend checkout), so full-host screenshots were **not** generated here. Real Windows CI UI evidence `.zip` artifacts:
  - Run `51701545399` (`15f4d94`): `https://github.com/cpaul1988/SurveySync/actions/runs/51701545399/artifacts/17815428820` (`25.2 MB`)
  - Run `51703905300` (`e5d0cec`): `https://github.com/cpaul1988/SurveySync/suites/139731467161/artifacts/17816132673`

## Upstream Blocker: Pillow `CVE-2026-137940` (`GHSA-rr9w-vmjp-9cg9`)
- Pillow `13.1.0` remains **`(unreleased)`** on PyPI (scheduled **January 2, 2027**, issue `#10276`); no `13.0.1` exists.
- Full-repo GitHub code search for `ImageMath`: **0 matches**.
- Security gates remain active; PR #30's temporary beta exception was **not** extended.

## Exact Stopping Point & Next Steps
1. **Upstream:** Wait for Pillow `13.1.0` (`win_amd64` `cp312` wheel) on PyPI, run `scripts/check_pillow_update.py`, apply lockfile updates, remove PR #30's expired `beta_test_exception()`, and verify all Windows CI workflows pass **green** without exceptions.
2. **Hardware QA (CP & Ron — Windows 11, GTX 1650 Max-Q):** Download and inspect `surveysync-ui-evidence` screenshots, test fresh install + upgrade preservation (`.fbs`, SQLite, review history, appearance, `.paddleenv`, correction learning), test real handwritten field books with Local OCR, verify 3-view layout across desktop/1366x768/1280x720/1110px/820px in light/dark themes, and confirm clean port `8765` shutdown.
3. **Authorization:** Only after green CI and hardware QA, explicitly approve merging PR #32 -> PR #30 -> `main` (and PR #33) and releasing the unsigned Windows beta with SHA-256 checksum and SmartScreen disclosure.
