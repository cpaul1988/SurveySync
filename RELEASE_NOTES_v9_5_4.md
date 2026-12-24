# SurveySync 9.5.4-beta.4 — Guided field-book review

## Beta 4 test installer notice

This unsigned test build uses Pillow 13.0.0, which has a known crash risk under specific image math operations ([CVE-2026-137940](https://github.com/advisories/GHSA-rr9w-vmjp-9cg9)). Use copies of trusted field books and avoid unfamiliar TIFF files. Keep Defender enabled and stop if it flags the download or setup.

Only the two Windows installer jobs on PR 30 allow this finding through December 25, 2026, Central time. The exception expires for new builds. It does not patch an installed copy. Normal release audits stay active. Do not promote these test artifacts.

## Check project health

Open a project on **Home** to see the highest-priority finding. Choose **See all checks** to inspect the checklist, jump to pending records, or review controls and delivery requirements. The progress bar counts only required delivery checks. Pending field reviews and suggested connections are shown separately. A clear preview still requires your final verification.

The preview runs locally on entry to Home or Project Health. **Refresh** checks again without recording findings. **Run Project Health Check** records the preflight and can trigger configured workflows. An unavailable review, disabled rule or unfinished analysis keeps the preview provisional.

## Try the guided workflow

1. Open a project on Home and choose **Process field books**. The dashboard shows the next step. **Quick tour** includes a practice question that leaves your data untouched.
2. Select a client profile. Drop a job folder or choose **Choose job folder**. Tick only the point files and field-book pages for this job. Check the filenames and import each group. Replacing an input clears the previous results. Save a project snapshot first if you need them.
3. Analyze the field book and choose **Review structures**. **Exceptions only** includes flagged measurements, unresolved review statuses and missing points. **Review next** opens a record without a final decision in the filtered list.
4. Compare each result with the original page. **Find point** centers on a recorded location when one is available. **Accept & next** or **Ctrl+Enter** saves and accepts the current point. Use **Save** to keep corrections without accepting.
5. Choose **Check before export** to see outstanding items for the entire project. The filters only affect review. Check your coordinates, units and output format before exporting.

## Local setup and search

- Open **Set up local AI** to test the local reader and review a recommendation. Recheck an existing installation before downloading anything. Settings only change after confirmation.
- The folder picker groups suggested files by folder and leading job number. Clear filters to see all selected files before staging.
- In **Review structures**, try “Find point 3394”, “Show me manholes missing dips” or “Missing reciprocal connections”. This local search recognizes common phrases. The reciprocal check looks for a reverse destination ID. Verify the actual pipe and direction on the drawing.
- OCR comparisons keep four-digit numbers separate from degrees. Check ambiguous AZ labels on the page. Numeric ID lookup now avoids repeated full-list scans.

## Smart FieldBook Review

In **Review structures**, open a point to see flagged fields beside the handwritten page. **Show handwriting** centers the original on the linked OCR line when there is one supported pipe and a verified ink path. Compare **Current** with **Page OCR**. **Try … in draft** changes only the open form. Use **Undo suggestion** to restore the previous value. Saving and accepting are separate decisions.

- The local comparison covers explicitly labeled depths, inch diameters and written angles. It does not fill in missing measurements or treat point numbers as degrees.
- With conflicting readings or uncertain links, check the note manually. The complete spatial evidence loads when you open a point, so the editor can reveal differences beyond those counted in the list.
- Previously edited or reviewed points do not receive automatic measurement proposals. Other QA warnings can still appear.

## Field-note checks

Choose **Review structures → Field-note checks** to see structures with possible errors, including previously accepted records. **Review next** starts with an unaccepted record. Open an accepted record directly with **Review**. The count covers the full project and also appears in **Check before export**.

- Use **Go to field** to compare a flagged value with the original page. Look for missing depths, status conflicts, invalid directions and unclear destinations.
- When the written destinations identify one pipe in each direction, compare material and diameter. A transition or a missing return note can be legitimate. Check both pages before changing anything.
- A matching point number in the angle box may be moved to an empty destination. A single misread character such as 33B9 may suggest 3389 if that point explicitly refers back. The app never invents a missing depth or substitutes a calculated azimuth.
- Suggestions change only the open draft. Use **Undo suggestion** before further pipe edits, or close without saving to discard changes. **Save** records your edit. **Accept** verifies the record. These checks are local and advisory.

## Learn from verified corrections

Under **Review structures → Local learning**, choose **Enable local learning** for this project and client profile. Learning starts off. It uses future acceptances from the current Windows account. People sharing the same Windows account and project share that learning history.

- Check the original page, correct the label and choose **Accept**. **Save** alone leaves the record editable and does not teach a correction.
- If you correct PYC to PVC on two different points with matching structure codes and field-note formats, the next matching unreviewed point can offer **Use PVC**. The panel lists supporting point IDs. A conflicting reading suspends the suggestion.
- Only records with one evidence entry and one pipe qualify. For a misread character in a destination ID, the proposed point must also have a unique written connection back. A suggestion edits your draft. The app never learns replacement depths, diameters, angles or coordinates.
- **Pause learning** stops new examples and hides learned suggestions. **Forget learning** clears local learning for this project and client and turns it off. Both leave the project, original pages, existing profile training and review history intact. Undoing an acceptance removes its support on refresh.
- Learning stores fingerprints in the local SurveySync settings folder. It uses no cloud service. The patterns depend on active accepted results, so moving the project or replacing its results can remove suggestions.

## Review pipe connections on the map

Open **Map & Network → Review pipes** after processing. Each pair of structures appears once. The count covers mapped network links, including links with an endpoint missing from the map. Check unlinked records separately under **Review structures → Field-note checks**.

- Solid red marks a conflict. Dashed amber marks a link to verify. Choose **Locate** to center both points. Enable **Network connections** and **QA highlighting** to see the colored lines.
- Click a highlighted line in Pan or Identify mode, or choose **Compare** in the list. Use **Show original pages** to inspect both ends. **Review point** opens the existing editor for that structure.
- Written destinations, geometry suggestions and manual links are labeled separately. Only unambiguous written pairs are compared for material and diameter. Multiple pipes between the same structures need individual review. Direction arrows describe references and do not establish flow.
- The comparison is read-only. **Done** returns to the regular connections list. Review highlights are excluded from SVG exports.

## Optional ChatGPT review

Choose **Optional ChatGPT review**, connect your account and choose **Load models & pages**. Select a model and page, then choose **Preview & read page locally**. An elapsed timer shows progress. You can see the selected image while OCR runs locally. Errors appear beside the preview button. The approval box stays locked until the returned image matches the local preview. Review the final status before approving any upload.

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
