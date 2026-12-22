# SurveySync 9.5.4-beta.4 — FieldBookSync preview

Select your model and page, then choose **Prepare upload preview and local OCR**. An elapsed timer shows progress. You can see the selected image while OCR runs locally. Errors appear next to Prepare. The approval box stays locked until the returned image matches the local preview. Review the final status before approving any upload.

Local browser tests used a synthetic page and simulated OCR. They covered early rendering, selection changes, unavailable files and errors without uploading data. Windows installer testing and Defender evidence are recorded separately. The installer is unsigned. Do not disable Windows protection.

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

# SurveySync 9.5.4-beta.1 — security build and artifact validation

This candidate retains the shared project, persistent FieldBookSync pane, common navigation and themes from FBR-0018 while hardening the Windows build and release checks after the 9.5.3 Defender report.

- Native builds require pinned Go 1.27.2 and include product/company/version/icon resources and an asInvoker manifest generated with Microsoft Windows SDK tools.
- Native symbols/debug metadata are retained for diagnosis. No obfuscation, antivirus exclusions, restoration, or protection-disable steps are introduced.
- The signed-or-explicitly-unsigned launchers are scanned before packaging, and the final installer is scanned after the signing step. Active Defender, fresh security intelligence, explicit no-threat output, and unchanged artifact hashes are required. Missing evidence fails closed.
- Scan logs, engine versions and exact file identities are validated and retained outside the installed application.
- New clients report an explicit security-review message when an update channel is on hold.

9.5.3 remains withdrawn. The exact original launcher/updater did not reproduce the detection on a fresh Windows Defender test runner, but Microsoft has not issued analyst clearance. Signing is not configured merely by adding product metadata. See `docs/SECURITY_INCIDENT_953.md` and the candidate Actions evidence for measured outcomes.

Do not restore the old blocked launcher, add exclusions, or disable Windows protection. Existing project folders and data are not removed or converted by this packaging change. Candidate availability depends on successful artifact scanning and Windows acceptance; these notes are written before that validation completes.
