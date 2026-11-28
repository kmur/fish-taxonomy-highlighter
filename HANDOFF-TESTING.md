# Fish Taxonomy Highlighter — remaining release testing (0.11.9.1)

## Scope and checkpoint

Use **regular Google Chrome** with the already-loaded unpacked extension **0.11.9.1**, source folder:
`/Users/kenmurch/Documents/ChatGPT/Ebbe Nielsen/fish-taxonomy-highlighter`.

Feature freeze: do not add features, alter taxonomy, change existing permissions, host AKA data, publish or submit a store listing. Record problems in ISSUES.md and only propose targeted fixes for release blockers. Use public PDFs and project-owned synthetic fixtures only, not the user's private British Museum catalogue or member library.

## Tests already passed — do not rerun unnecessarily

- 254 JavaScript and 13 Python tests, no failure or skip.
- Radda (162 pages), exact baseline 167 distinct species / 810 species mentions / 521 higher rank / 98 review; page 158 rendered, 19 / 24 / 17 / 1. Reading mode and OCR search/return passed.
- Linked page 158 PDF (one page, 60 new links, 61 URI annotations), research PDF (four pages, 181 annotations, 175 URI actions), CSV (25 rows), all independently inspected.
- Scheel53c (28 pages) replaced Radda successfully; 4 species / 5 mentions / 38 higher rank / 3 review with pack disabled. German/English preserved page and scan.
- Nothobranchius Wikipedia scan 100 / 127 / 58 / 2; Quick Lookup, AKA preferred links, ambiguous ELO review verified. Restored English, highlighting off, local AKA pack disabled and code lookup off.
- Version 0.11.9.1 reloaded. Actual right-click selection menu contained five distinct actions; selected-name lookup opened matching side panel. Earlier duplicate-ID warnings remain in stored history; do not infer that they are new.

## Remaining test protocol (in order)

| ID | Test | Procedure | Pass criteria |
|---|---|---|---|
| R1 | Native local JPEG 2000 | In extension File > Open local PDF, select project-owned `tests/fixtures/pdfjs-jpx-color.pdf` (3 KB; use macOS Go to Folder and explicitly select exact file). | One page rendered; visible colored rectangles; no blank page, decoding error or missing image notice. No text matches expected. |
| R2 | Offline local PDFs and lookup | With network disabled **only for a dedicated test tab/profile**, not globally, open synthetic JPX and a previously downloaded public readable PDF. Use local Quick Lookup with a known fish name. Restore connectivity afterward. | Local PDF opens and renders, scan completes, lookup works without internet. Offline external links may fail gracefully; zero remote executable assets. |
| R3 | Native resource decode | Test public or project-owned ordinary text PDF, historical JPX, JBIG2, ICC color, and CMap/standard-font fixtures where available. Avoid assuming Radda alone covers every codec. Zoom, rotate if supported, navigate and revisit rendered pages. | No blank pages, incorrect font rendering, or decoder/resource errors; local resource requests resolve from extension. Document exact fixture and codec. Mark unavailable codec fixtures Not tested, not passed. |
| R4 | Reopen/cancel | Open a long public PDF; before scan completes open a second PDF; then reopen the first. | Latest document owns canvas/matches; no stale page, unhandled error, stuck rendering, or incorrect results. |
| R5 | Clean profile / permissions | Use a dedicated virgin Chrome profile only if the user approves any needed installation/permission dialogs; load the same 0.11.9.1 archive. Leave the user's existing settings alone. Try manual scan first, deny optional host permission if requested, then test explicit opt-in only if authorized. | Manual scanning with intended permission flow; restricted pages handled; declined optional access has clear guidance; no broad permissions added or unexpected network traffic. Re-test on Chrome 125 if available. Do not lower Chrome minimum without verification. |
| R6 | Context-menu recurrence | Select a scientific name on a public webpage; inspect five menu actions, test lookup and copy formats (clipboard only). Reload extension, switch locale twice, inspect menus again. Compare Chrome diagnostic history baseline; avoid clearing it without permission. | No duplicate menu actions or new unchecked errors; expected locale and valid output. Prior five historical warnings alone do not establish recurrence. |
| R7 | Webpage capture/export native | On public Wikipedia page scan, capture a small selection and webpage report; test Interactive HTML locally, CSV and print preview as applicable. Do not transmit captures. | Preview, links, source names and layout intact; downloadable file opens locally; changing scope is intentional. |
| R8 | Remaining locale/UX smoke | Check French, Spanish, Portuguese BR/PT, simplified/traditional Chinese and Russian; test sidebar narrow/wide and PDF controls; restore English. | No clipped controls, untranslated critical actions, changed scientific names, lost reading position or broken exports. |
| R9 | Final checks | Run npm test at project root only after a code change. Inspect archive SHA256/CRC, verify manifest and data/vendor unchanged, review SOFTWARE_DEPENDENCIES.json and AUDIT_EVIDENCE.json. | All regressions pass; no new permissions/runtime changes. Keep audit_complete=false until independently verified final codec/toolchain notices/advisory review, distribution rights, privacy URL and permission acceptance. |

Use public fixtures already known: https://www.killis.es/radda.pdf , https://aka.org/wp-content/uploads/2025/11/Scheel53c.pdf , https://en.wikipedia.org/wiki/Nothobranchius , https://en.wikipedia.org/wiki/List_of_freshwater_aquarium_fish_species . Record exact browser version, fixture URL/path, expected/actual, Pass/Fail/Not tested. On a failure document observable behavior, recover safely and report it. No external publishing or new data sharing. Preserve user's settings. Conclude with a blocker/non-blocker list and update QA.md/ISSUES.md; do not declare store ready until open audit gates clear.
