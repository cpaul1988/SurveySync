# SurveySync 9.5.4-beta.4 — Guided field-book review

## Try the guided workflow

1. Open a project on Home and choose **Process field books**. The dashboard shows the next step. **Quick tour** includes a practice question that leaves your data untouched.
2. Select a client profile. Drop a job folder or choose **Choose job folder**. Tick only the point files and field-book pages for this job. Check the filenames and import each group. Replacing an input clears the previous results. Save a project snapshot first if you need them.
3. Analyze the field book and choose **Review structures**. **Exceptions only** includes flagged measurements, unresolved review statuses and missing points. **Review next** opens a record without a final decision in the filtered list.
4. Compare each result with the original page. **Find point** centers on a recorded location when one is available. **Accept & next** or **Ctrl+Enter** saves and accepts the current point. Use **Save** to keep corrections without accepting.
5. Choose **Check before export** to see outstanding items for the entire project. The filters only affect review. Check your coordinates, units and output format before exporting.

## Optional ChatGPT review

Choose **Optional ChatGPT review**, connect your account and choose **Load models & pages**. Select a model and page, then choose **Preview & read page locally**. An elapsed timer shows progress. You can see the selected image while OCR runs locally. Errors appear beside the preview button. The approval box stays locked until the returned image matches the local preview. Review the final status before approving any upload.

Local browser tests used a synthetic page and simulated OCR. They covered early rendering, selection changes, unavailable files and errors without uploading data. Windows installer testing and Defender evidence are recorded separately. The installer is unsigned. Do not disable Windows protection.

## Repeatable checks for this draft

Run `node --test tests/fieldbook_guide.test.cjs` from the repository root. Run `python scripts/check_guided_review.py` with Playwright and Chromium installed. The latter loads both desktop pages against synthetic API responses. It exercises folder selection, review filters, save failure, keyboard acceptance, the empty-evidence case, export checks and returning to a point.

These checks do not establish handwriting accuracy, live authentication, installer safety or compatibility with a particular laptop. The Windows release gate still includes the dependency audit. Resolve outstanding advisories before shipping.

## Earlier builds

# SurveySync 9.5.4-beta.3 — Windows test candidate

- Import both ends of a pipe in the same planar survey grid. Review explicit destination references in FieldBookSync, then check written and calculated angles separately.
- Use Analysis Engine → Grid azimuths → Recalculate a saved review locally for earlier JSON. This operation sends no data to a provider. Check the active project before using a saved review.
- Preview uses the installed OCR worker. Whole measurement phrases are compared on a single OCR line. Human verification is still required.
- Public update channels remain paused. This build requires fresh Windows and Defender evidence. The upgrade fixture uses the preceding version label on the current source and is not the previously distributed installer.

# SurveySync 9.5.4-beta.2 — Windows test candidate

- Open FieldBookSync → Analysis Engine → ChatGPT plan connection for optional single-page review. Check the page image, account and model before approval. The cloud service can use plan allowance or existing credits. Automatic processing stays local.
- Review pipe relationships on the original page. OCR matches and proposed measurements remain advisory. Verify point IDs, units and pipe assignments manually.
- Verified database migration backups, finite coordinate checks and safer CSV and archive exports are included.
- The Windows build retains the Defender and installed update checks. Version 9.5.3 remains withdrawn. Public updates remain paused pending workstation acceptance.

## Earlier repair history

# SurveySync 9.5.4-beta.1 QA checkpoint

## Scope

Security-related build hardening after Defender detected Trojan:Win32/Bearfoos.A!ml in a user's 9.5.3 launcher. No antivirus bypass or project-data migration is part of the change. FBR-0018 remains implemented.

## Original 9.5.3 analysis, not candidate clearance

Exact installer extracted without execution; 207 comparable shipped source files matched the tested source snapshot. Extracted launchers identify Go 1.23.12. Updated Defender on an isolated Windows runner did not detect either original launcher; the recorded bytes survived unchanged. See original investigation run 38949172536 and docs/SECURITY_INCIDENT_953.md. Linux cross-compiler reproduction produced different hashes and is not treated as a source/binary identity proof; matching-host Windows reproduction is tracked separately.

## Candidate checks

The initial 20 local evidence-validator tests passed. Added integration cases also require security-hold errors and two build-time scan boundaries. All current regression counts, Windows SDK resource builds, native runtime behavior, Defender scans of the new executable/installer, installed lifecycle and update replacement must be obtained from this candidate's actual CI results. They are **pending at this written checkpoint**; no earlier run is substituted.

All scan results must identify engine/signature versions, real-time and antivirus state, exact pre/post file hashes and raw no-threat output. Missing, stale, modified, detected, or unknown-format scan results fail closed. Artifacts are not automatically published by these tests. The public update feeds remain held. Microsoft analyst clearance has not been obtained, and no guarantee is made about every workstation's cloud/reputation verdict.

## Resumed build correction

The interrupted candidate at `f7916ed18f49f195c44db31e6a19998794d43096` passed Quality and Remaining Audit checks but failed native compilation with `sectnum < 0!` before candidate scans could run (Native Security run 38953507213). Microsoft CVTRES emits absolute compiler metadata that Go's internal COFF linker rejects.

The correction retains Microsoft RC and copies its numeric icon/version/manifest payloads byte-for-byte into a minimal read-only AMD64 COFF resource object with positive section symbols. This replaces only the intermediate object wrapper, not executable instructions, and adds no external package. Go linker and PE-format requirements are documented in `scripts/res_to_coff.py`. Both actual product resource checks and all antivirus gates remain mandatory.

Local validation: **42 tests passed**, comprising 20 resource-conversion/real cross-link cases and 22 existing security-evidence cases. The cross-link test builds but never executes a PE and independently checks that its linked resource bytes match its input. Windows build, Defender, installer and lifecycle acceptance of this correction must be read from its new CI runs; they are not claimed complete in this checkpoint.

## Installed lifecycle follow-up

Resumed head `f9b21e1114b2f04ccdce2ef8866f5730ee524032` passed Quality, Native Security, UI Validation and Remaining Audit. Native Security and UI evidence explicitly show no threats in both rebuilt native files, and UI Validation also scanned its complete installer. Defender engine 1.1.26090.9 / definitions 1.461.64.0, all protection flags active, unchanged pre/post hashes. No Microsoft analyst verdict is claimed.

Installed Repair run **38995899435** passed installation, native controls, exports and shutdown/reopen, then failed **1 of 24** stress cycles (cycle 22). The other 23 passed. The child Python runtime exited with access violation `0xc0000005` during shutdown; the native launcher correctly displayed the unexpected-exit dialog. Evidence archive **12087506655** is retained. This failure is not an antivirus detection and is not counted as successful acceptance. The Windows full regression gate recorded **775 passed, 1 skipped, 1 warning**.

Inspection found an unsafe cleanup boundary: the HTTP service was a daemon thread, a timed join did not confirm it had stopped, and the session was marked clean before drainage. The follow-up uses a non-daemon server, always requests graceful stop on normal exit or WebView startup failure, joins the service before closing project storage, and writes the clean-session marker only after successful cleanup. It neither force-kills a process nor lengthens/removes the native acceptance deadlines. The exact cause of the native memory fault is not conclusively attributed from the available stack; the unsafe ordering is corrected and must pass another full installed run.

Focused local verification of this follow-up: **51 passed**, including five new shutdown-order contracts, existing exit/watch contracts, resource-conversion tests and security-evidence tests. Static and release-documentation gates also pass. Final Windows stress/upgrade acceptance of the follow-up is pending at this written checkpoint. Public Beta/Stable feeds remain held.


## Unreleased FieldBook relationship-review pilot — 2026-10-19

This source change is stacked on the Defender repair candidate. It adds original-page geometry proposals, explicit local Paddle spotting, record-aware text comparison, private benchmarks, and review UI changes. Every pipe binding remains a human-review item during the pilot. The inherited release identity stays `9.5.4-beta.1`; no release promotion or antivirus clearance follows from the FieldBook tests.

### Scope of evidence

- Synthetic regression coverage exercises swapped pipe fields and complete-record swaps, ambiguous/crossing/gapped leaders, original-resolution continuity, exact PointIDs and leading zeros, crop/EXIF mapping, original-source preservation, bounded graphs, cancellation, and saved-project round trips.
- The real supervisor, subprocess event transport and compressed caches are tested with synthetic OCR workers. No Paddle weights or model inference are used in those tests. Verified receipt hashes distinguish actual observations from configured but unused model assets.
- A real threaded overlap regression verifies that a later Paddle locator update cannot move the coordinate frame of an already submitted Qwen crop. Explicit spotting cannot silently fall back when its runtime is absent.
- The real embedded review controller, shell bridge, DOM and styles passed **20 synthetic Chromium checks**, with zero page errors and zero unexpected requests. These cover original-image overlay alignment, per-pipe filters, enhanced-mode hiding, project-scoped graph/download requests, delayed-response/close races, unsaved draft preservation, readable verdicts and notes, and narrow layout. The harness intercepts synthetic API responses and disables startup coordination; it is not backend, native application or OCR acceptance.
- The private benchmark uses raw evidence, unique geometry pairing and a conservative duplicate-observation policy fixed before gold lookup. Conflicting observations cannot gain field credit by choosing the favorable reading. Synthetic fixtures do not establish field-book accuracy.

### Validation status

The complete local source quality gate passed on 2026-10-19 with **1,030 passed, 2 skipped, 1 dependency deprecation warning** in the regression suite, **68.52% coverage** against the unchanged **54%** floor, passing release identity/documentation/static checks, Ruff lint and formatting, mypy, Python compilation and JavaScript syntax checks. The required audit of **105 exact dependency pins** reported no known vulnerabilities. The two skips are the suite’s platform/capability skips; no new acceptance claim is made from a skipped test. Real private-page accuracy, installed PaddleOCR-VL 1.6 initialization, target Windows / GTX 1650 Max-Q 4 GB performance, current native installer/Defender checks, and independent Windows lifecycle acceptance remain separate gates. Historical checks above do not validate new executable or installer bytes.

The live feedback tracker was re-read at **2026-10-19T14:58:37Z** across the complete `Intake!A1:R1001` range and metadata: **18 records**, latest **FBR-0018**, no newer intake. Tracker records were not edited.

### Confirmed BRT profile follow-up — 2026-10-19

The original full-gate and browser counts above belong to implementation commit
`c53b749b017d5c8fff35c09f00d9bf817f024369`. This later follow-up updates BRT
grammar to version 2 from the confirmed layout conventions: north is distinct
from connection flow; note boxes and blank labels in the Excel illustration are
not input requirements or measured values; connection count is variable; and
undefined abbreviations remain raw notes pending a confirmed glossary.

Older locked built-in BRT profiles receive the current canonical grammar when
loaded. Stored JSON, timestamps, custom profiles, and labeled examples remain
intact. Custom, unlocked, and future-version profiles retain their own grammar.
The changed profile context produces a different interpretation-cache key.

Focused validation passed: **14 profile tests** and **5 existing FastAPI
training-workflow tests**, with one existing AnyIO deprecation warning in the
workflow suite. The profile tests cover selected and AUTO composition, complete
delivery of all 10 rules within the existing prompt limits, cache separation,
and preservation of local profile/example data. Ruff `E9,F`, release identity,
documentation validation, and whitespace checks passed. This is a profile and
loading change; it adds no deterministic arrow detector, external-ID geometry
support, dedicated flow field, or real-page accuracy result. Fresh hosted
validation and all release acceptance gates remain separate from these focused
checks.

The feedback tracker and metadata were re-read at **2026-10-19T16:11:02Z** using
the complete `Intake!A1:R1001` range. It still contained **18 records**, latest
**FBR-0018**, with no newer intake. No tracker records were changed.
