# SurveySync 9.5.4-beta.2 — Windows test candidate

- Open FieldBookSync → Analysis Engine → ChatGPT plan connection for optional single-page review. Check the page image, account and model before approval. The cloud service can use plan allowance or existing credits. Automatic processing stays local.
- Review pipe relationships on the original page. OCR matches and proposed measurements remain advisory. Verify point IDs, units and pipe assignments manually.
- Verified database migration backups, finite coordinate checks and safer CSV and archive exports are included.
- The Windows build retains the Defender and installed update checks. Version 9.5.3 remains withdrawn. Public updates remain paused pending workstation acceptance.

## Earlier repair history

# 9.5.4-beta.1 — security build hardening

Pinned supported Go toolchain, native product resources, mandatory active Defender scans of signed launchers and final installer, hash-bound scan evidence, and clear update-hold errors. Retains FBR-0018. Release remains held pending independent acceptance; this is not a Microsoft false-positive determination.

## Unreleased — FieldBook relationship review pilot

- Separate page-wide numerical agreement from complete pipe-record agreement, so values swapped between pipes cannot pass the text cross-check.
- Propose text-to-leader-to-structure relationships using bounded local CPU analysis of the original page. Exact surveyed PointIDs, original-resolution path continuity and ambiguity are recorded separately. Crossings, gaps, uncertain circles and conflicting leaders remain review items.
- Require human review of pipe bindings during this pilot, including apparently supported proposals. The primary PointID-found YES/NO rule remains independent of dip-detail review.
- Add explicit PaddleOCR-VL 1.6 spotting with a supplied local native model directory, CPU execution, capability errors, verified input/model provenance and separate caches. Block OCR remains the default.
- Show original-page review overlays, separate agreement checks, pipe filters and evidence-page selection. Keep unsaved corrections when changing evidence pages and preserve each in-flight interpretation's actual crop coordinates.
- Add private benchmark exports and a conservative scorer for raw PointID, field, pipe and structure predictions, incorrect automatic acceptance, and measured review time. Synthetic fixtures check swapped records; field accuracy and native Windows / 4 GB acceptance remain pending.
- Clarify the BRT note profile from the supplied layout example: separate north from connection flow, allow multiple unboxed note groups, and preserve undefined abbreviations and missing values. External-ID and automatic arrowhead geometry remain review limitations.
- Retain the Defender release hold and exact-artifact security gates. This source candidate does not publish an installer or promote Beta/Stable.

## 9.5.3-beta.1 — FBR-0018 shared FieldBook workspace

- Use the actual SurveySync shell/sidebar and persistent FieldBook content pane; keep module view state during tab switches.
- Bind the canonical project name, ID and real storage root; reject stale/mismatched requests, preserve identity on reset/import/recovery, and retain legacy titles as provenance.
- Protect project changes during API responses and active analysis/import/batch/network work. Preserve the old runtime when a new bind fails.
- Scope feedback retries to their original workspace, preserve no-project feedback and forward native pickers from embedded content.
- Add backend and real-browser regression coverage and fix stale hardcoded installer artifact names in UI validation.
- Unreleased candidate. See QA_REPORT_v9_5_3.md for observed validation and outstanding Windows acceptance.

## 2026-10-12 — Development dependency security maintenance

- Updated the development tool `uv` from 0.12.17 to 0.12.18 to address CVE-2026-104843 / GHSA-2cv4-cqwr-gwf7 (Windows wheel-extraction path traversal).
- Regenerated the development lockfile and SHA-256 hashes with the patched tool, preserving unrelated dependency pins.
- The existing Quality gate verifies hash-locked installation, application regressions, and all-platform dependency security. This is repository maintenance; the published SurveySync 9.5.2 installer and update channels retain their existing identities.

## 9.5.2-beta.1

CAD finding decisions with reasons and audit history, conservative revised-drawing comparison with before/after overlays, and expanded review packages. ControlSync now says "3-point workbook profile". No original geometry is changed. See docs/CAD_REVIEW.md.

## 9.5.1-beta.1

Read-only CAD Drawing & Geometry QA, explicit units, linked review, ordered 0.10-foot closure and immutable report evidence. See docs/CAD_REVIEW.md.

# 9.4.4-beta.1

## 9.5.0-beta.1 — shared workspace candidate

- Linked UUID selection, explicit map tools, source visibility and table scopes in Visual QA.
- Resizable keyboard-accessible panes, saved device layouts and configurable table columns.
- Read-only integration status; planned packages remain disabled. No new dependency.
- Existing review/export safeguards retained; Windows acceptance required before release.


- Added snapshot-bound Visual QA PDF/CSV review packages with saved decisions, separate correction histories, source references, exact evidence, and safe native/browser export.

# 9.4.3-beta.1 — Visual Survey QA candidate

Linked local plan, canonical point table, evidence-based issue selection, audit-backed review decisions and explicitly approved correction copies. Source records remain unchanged. See docs/VISUAL_SURVEY_QA.md.

# SurveySync 9.4.2-beta.2 - local field-book privacy and evidence

Enforces on-device document inference, blocks remote endpoints/cloud models, retains original plus grid-cleaned OCR views, widens original-image context crops, reserves low VRAM for vision, closes cancelled/incomplete streams, and fixes rod-height review units/latest-decision summaries. See docs/LOCAL_FIELDBOOK_PIPELINE.md for implementation and unverified field/hardware boundaries.

# SurveySync 9.4.2-beta.1 — remaining-audit candidate

Connects point-cloud intake, workflow automation, CRS diagnostics, Excel template mapping and external GIS panels. Preserves 9.4.1 repairs and approved themes. Full build identity now appears consistently in installers, About and update prompts. Candidate acceptance adds repeated native lifecycle and same-numeric-version beta replacement checks. Not promoted to Stable; signing and field-accuracy limits remain explicit.

# 9.4.1 — Verified audit repairs

Control integrity, numeric/unit calculations, import headers/repeats, native lifecycle, Windows recovery and verified update handoff. See RELEASE_NOTES_v9_4_1.md for scope and limits.

# 9.4.0 — Open-source integration, automation, interoperability, and brand refresh

## Beta.4 — Theme-only EDSI co-branding

- Non-EDSI themes use the SurveySync globe alone, including FieldBookSync.
- EDSI Adaptive, EDSI Dark and EDSI Light show the EDSI logo beside the globe in both shells: headers, sidebars, Home, splash markup, About and release notes.
- Switching away from an EDSI theme removes the companion immediately; saved preferences and project data are retained.
- Dark-mode client lettering remains readable without changing the globe colors. Windows icons and the installer remain SurveySync-branded.
- Adds live Options-switch, persistence, cross-window, module, dialog and responsive regression coverage. Full release quality gates remain required.

See `docs/THEME_BRANDING.md` for behavior and validation. This is a test candidate, not a Stable release or native-Windows acceptance signoff.


- **Beta.2 correction:** replaced the generated S/monogram product icon with the canonical SurveySync globe across Windows and shared product-brand surfaces, and made first-launch release notes release-specific so later 9.4 candidates are not suppressed by earlier 9.4 sessions.

- Adopted the new SurveySync **Surveying Navy / Topographic Gold / Canvas Cream** product identity and **UNIFYING GLOBAL DATA** tagline across the main SurveySync shell.
- Replaced Windows installer, shortcut, favicon and file-association icon surfaces with the new topographic globe artwork.
- Wired pywebview's native Windows icon support to the installed SurveySync ICO so the running desktop window/taskbar uses the product icon.
- Refreshed Inno Setup wizard graphics with the new globe and palette.
- Added the supplied 12-icon survey workflow library and mapped the icons into SurveySync module navigation and FieldBookSync module tabs.
- Replaced the legacy release-note logo image with the new lockup treatment and added a branded About panel.
- Updated FieldBookSync's global SurveySync ribbon and non-EDSI theme icons while preserving official EDSI branding profiles.
- Added permanent branding regression coverage for installer/native icon wiring, workflow assets, shell integration and palette tokens.
- Completed the 9.4 release stamp across the Python core, native launcher, Windows installer, main shell, and FieldBookSync shell.
- Added independent pySurveying-style network validation with analytic derivatives, residual/redundancy/error-ellipse cross-checks, and review-only data snooping.
- Hardened Trimble JobXML/JXL intake with namespace/version independence, nested-section support, UTF/BOM handling, safe field-text recovery, and broader regression coverage.
- Added optional LAS/LAZ point-cloud support with dependency-free LAS metadata inspection plus optional laspy/PDAL capabilities.
- Added project-scoped YAML workflow automation with persistent run state, automatic trigger dispatch, and hard human-approval gates for final deliverables and stakeholder notifications.
- Added pyproj/PROJ CRS diagnostics for units, axes, operation accuracy, area of use, and missing transformation-grid evidence.
- Added the ReportSync Excel Template Mapper for immutable company/client workbook templates, placeholders, reusable mappings, canonical-point tables, and DRAFT rendered deliverables.
- Added optional external QGIS and GRASS GIS processing bridges using validated argument arrays and shell-free subprocess execution.

# 9.3.2 — Open-source integration foundation (Unreleased)

- Added attributed MIT-derived horizontal and three-point curve calculations to COGOSync, with explicit 100-foot-arc degree-of-curve handling and project-unit safety.
- Added Phase B COGOSync production tools: polygon area/perimeter/centroid, polyline station-offset with LEFT-positive convention, and station-based simple-curve staking with PC/full-station/PT output.
- Added equal-tangent vertical parabolic curve geometry with BVC/PVI/EVC, K-value, high/low point, and station/elevation sampling using percent-grade inputs.
- Added cross-section cut/fill areas, average-end-area earthwork/mass-haul output, and 2D slope-catch intersection tools adapted from Cogokit construction calculations.
- Added a continuous tangent/circular-curve horizontal alignment model with LEFT-positive station offsets, station/offset stake-point generation, and LandXML 1.2 point/parcel/alignment import-export with immutable source preservation on import.
- Hardened installed-runtime dependency parity after Beta.1 startup acceptance exposed `defusedxml` being present in CI only; production requirements, runtime verification, and regression coverage now enforce the LandXML dependency.
- Added a separate ControlSync weighted least-squares network adjustment workflow with distance/azimuth/direction/angle observations, residual and redundancy diagnostics, optional Huber robust weighting, and 95% coordinate error ellipses. Ronald's validated best-three workflow remains unchanged.
- Added a separate weighted benchmark-network leveling adjustment with fixed-datum constraints, observation sigmas, redundancy/standardized-residual review, optional Huber weighting, and elevation uncertainty. Ronald's validated three-wire workbook workflow remains unchanged.
- Added a Buzz-inspired, SHA-256 chained project audit ledger with migration/backfill, tamper verification, Project Health enforcement, and audit-head inclusion in deliverable manifests.
- Added release workflow guards so Beta publication cannot run from main and Stable promotion cannot run before the tested candidate reaches main.
- Added THIRD_PARTY_NOTICES.md and a maintained open-source integration plan covering Cogokit, pySurveying, jxl2txt, Buzz, and major geospatial dependencies.
- Stable 9.3.1 remains unchanged while this work is validated on the v9.3.2-open-source-integration branch.

# 9.3.1 — Reliability, support, and review hardening

Adds the integrated Support Center, explicit interrupted-session recovery, Survey Data Inspector with SHA-256 caching and downstream handoff, TopoSync QC profiles/run history/review decisions, and advisory calibration summaries. Fixes startup-update event wiring, false recovery state from file-association maintenance, and stale project/CRS/unit context on Inspector cache hits. See `RELEASE_NOTES_v9_3_1.md`.

# 9.3.0 — Engineering hardening

Shared fail-closed build gates, exact hashed dependencies, gradual lint/types/coverage, domain extraction, visible diagnostic fallbacks and standalone TopoSync rod-height range QC with reviewable correction exports. The supplied SurveySync logo is integrated. See RELEASE_NOTES_v9_3_0.md.

# SurveySync Changelog

This is the canonical human-readable release history. Detailed per-build QA evidence remains in the versioned QA reports for reproducibility, but new feature/fix history should be added here first.

## 9.2.6 - ControlSync production quality
- Added ControlSync CSV/TXT/TSV header/mapping wizard with delimiter/header detection, source preview, user correction, headerless PNEZD defaults, and per-project remembered mappings for true headered layouts. Headerless mappings are deliberately re-reviewed every import so same-width files with different column orders cannot inherit a stale mapping.

### Added
- Rich Trimble Access JobXML occupation metadata: shot date/time, epochs, duration, satellite count, PDOP/HDOP/VDOP, fix type, receiver identity, antenna type and antenna height when the source JXL actually contains those fields. Missing source evidence remains UNVERIFIED.
- Dual-source control evidence merge: a coordinate/grid JXL can be enriched from a raw Access JXL by PointID without moving the accepted project coordinates; both source IDs remain in provenance.
- Project-scoped Control QC profiles for residual tolerances, horizontal/vertical spatial grouping, field-observation rules, satellite minimums and optional DOP ceilings.
- Human-reviewed spatial misnumber workflow with Confirm, Reject and Reassign decisions while preserving raw PointIDs.
- Import diagnostics that identify raw Access JXL versus TBC inventory-only JXL and show available/missing GNSS evidence.
- Complete ControlSync QC package ZIP containing accepted controls, reshoot list, XLSX QC workbook and JSON provenance.
- Rich observation table/filtering and status-aware Control map plus per-control Why? provenance for selected and alternate triplets.

### Improved
- Coordinate-system browser now follows the ArcGIS/Esri Projected Coordinate Systems and Geographic Coordinate Systems folder model, including State Plane datum/state folders, UTM, State Systems, County Systems, National Grids, Continental and World families for the locally available EPSG/ESRI catalog.
- SurveySync and FieldBookSync dialogs are resizable; SurveySync remembers dialog size by workflow and FieldBookSync remembers its modal size. The CRS picker opens large by default.
- Spatial grouping can enforce a separate vertical tolerance so nearby XY shots at materially different elevations are not automatically grouped.
- Duplicate/re-import preflight reports exact repeats and PointID/coordinate conflicts before data is added. Control observation indexes improve large-project lookup performance.

### Boundaries
- TBC inventory-only JXL files with an empty FieldBook cannot provide raw occupation time, DOP, satellite, epoch or receiver evidence; SurveySync reports those fields as missing rather than inventing values.
- `.job` remains a proprietary Trimble format and uses Trimble's official converter when available; `.jxl` is read directly.
- Esri's proprietary installed coordinate-system folder metadata is not exposed by PROJ, so SurveySync mirrors the documented ArcGIS folder organization across the EPSG/ESRI systems available locally rather than copying private ArcGIS installation metadata.

## 9.2.5 - Control Survey workflow, correctness and error visibility

### Added
- TBC-inspired Control Survey workspace: project coordinate setup → load all repeated control shots → spatial map/Project Explorer → run all-control QC → accepted/reshoot deliverables.
- Offline EPSG/ESRI coordinate-system library with an ESRI-style folder browser (Projected / Geographic, State Plane by state, UTM by datum family) plus project-level Local Site / modified-ground settings with explicit grid/local origins, grid-to-ground factor and clockwise rotation.
- Automated best-three control selection using Ronald's validated arithmetic-average/residual method with 0.045 H/V defaults, all-triplet provenance, immutable active solutions and next-available reshoot labels.
- Field-observation QC for selected shots: minimum 60-minute separation, 300 epochs OR 5-minute occupation, and at least 5 satellites, with strict metadata verification enabled by default in the Control Survey workspace.
- Reusable project-scoped ControlSync export profiles with selectable Point/Control ID, N/E/Z, Code, residuals, source shots, status, WGS84 Lat/Long and alternate projected CRS output.
- Direct ControlSync import of Trimble `.job` and JobXML `.jxl/.xml` files using the existing official Trimble converter path, with available GNSS shot time/epoch/duration/satellite metadata carried into field QC. JobXML exported by TBC with empty `Reductions` and populated `InventoryData` is supported directly.

### Fixed
- FBR-0015: GISSync Trimble JOB/JobXML Browse now falls back to the local Windows picker if the pywebview native dialog fails, and uses the universal unfiltered picker path for maximum Windows compatibility.
- Trimble JobXML intake now falls back to `InventoryData` when `Reductions` is empty, matching real TBC exports. Non-shot PRS/reference points remain in immutable source evidence but are not turned into false one-observation ControlSync groups.
- Control shot grouping now treats trailing alphabetic shot suffixes as observations of the same base control, so `100A`, `100B`, `100C` group under Control `100` whether the label arrives in Point ID or Control ID. Existing projects created by the older parser are auto-normalized without changing coordinates or source point labels.
- Spatial control grouping now cross-checks naming against horizontal location. A likely typo such as `2C` landing with `1A`/`1B` is flagged as a probable misnumber and may be associated with Control `1` for QC as inferred `1C`, while the raw `2C` PointID remains unchanged. Ambiguous nearby IDs are flagged for review instead of silently merged.
- Reshoot numbering now continues from the grouped base control (`100D`, `100E`, `100F`) instead of generating doubled suffixes such as `100AA`.
- Control CSV intake now stores shot time provenance, epoch count, occupation duration and satellite count when present; missing metadata is REVIEW/UNVERIFIED under strict field QC instead of being silently accepted.
- Coordinate sanity now validates Northing/Easting as row-aligned pairs instead of filtering each axis independently.
- Non-finite coordinate pairs are excluded explicitly and reported with their actual PointIDs.
- Remote-coordinate outlier attribution now keeps each distance tied to its source row, preventing the wrong PointID from being reported.
- Geographic custom exports no longer place angular values under Northing/Easting headers.

### Improved
- TBC-style `P,N,E,elev,Code` control files preserve original shot labels and Code/Description values.
- Accepted-control XLSX records CRS/units and Local Site metadata for traceability.
- SurveySync core fallback paths now log diagnostic context instead of silently swallowing broad exceptions.
- Added persistent rotating `surveysync.log` and a static-quality build gate.

### Architecture
- Project DB schema 4 stores project coordinate settings, Control QC runs/candidates, and per-shot field-observation metadata (time provenance, epochs, duration and satellites).
- No domain-route split is performed in 9.2.5. The large route files remain frozen pending the planned 9.3.0 mechanical modularization.

## 9.2.4 - Project database platform
- Formalized one-project/one-database architecture, template DB bootstrap, schema migration backups, project workflow templates, Project Data Manager, controlled edits, and database health/maintenance.

## 9.2.3 - Control database and universal Browse
- Made bulk Control Survey Database the primary ControlSync workflow and added native Browse controls to path inputs.

## 9.2.2 - Feedback Intake compatibility hotfix
- Restored the legacy-compatible feedback envelope so pending reports sync to both endpoint generations.

## 9.2.1 - Operations Center and safety
- Added project health/QA rules, staging, snapshots, comparison, export profiles, background queue, Review Center, map QC, and Why? explanations.

## 9.2.0 - Active solution revisions
- Added non-destructive control/level active revision management, comparison, restore, and active-revision-aware reporting.

## 9.1.4 - Reliability and diagnostics
- Added updater consent, atomic Save As, shared diagnostics/Error Log support, and Review layout hardening.

## 9.4.5-beta.1 — candidate

- Added project-bound revision comparison with coordinate movement arrows, signed elevation deltas, additions/removals and explicit matching of duplicate PointIDs.
- Added QA finding to crew recheck PDF/CSV packages, retained returned observations, point-range reservations and collision checks.
- Added hashed evidence attachments and selected evidence in review reports.
- Added configurable readiness checks and an opt-in gate for existing deliverable packages.

## 9.4.6-beta.1 — candidate

- Keep partial field rechecks open; detect and finish partial 9.4.5 returns.
- Add a project-bound, hash-verified review report download.
- Block readiness for unresolved revision matches and invalidate earlier report/acknowledgment readiness when review workflow evidence changes.

## 9.4.7-beta.1 — candidate

- Added project-bound ControlSync reshoot crew packets, staged returned shots, before/after QC, reviewer approval and hashed approved control export.
- Limited approved reshoot QC revision to the requested control and made same-second latest-run ordering deterministic.

## 9.4.8-beta.1 — candidate

- Added a crew recheck and reviewer approval loop for Ron’s three-wire level setups, with whole-loop closure preview, sight-level provenance and an approved evidence ZIP.
- Added schema 7 for immutable original readings and approved BS/FS overlays, including shared turning-point rows.
## 9.4.9-beta.1 — survey calculation safeguards

- Reject measured control and level rows missing PointIDs, with source row numbers.
- Require convergence for control and robust level network results; bound input size and compute redundancy without observation-square matrices.
- Persist level recheck review state in SQLite with the approved revision, importing 9.4.8 JSON requests once.
- Serialize level solve/activation with rechecks and validate truncated crew returns.
