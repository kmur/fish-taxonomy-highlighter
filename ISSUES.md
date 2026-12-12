# Fish Taxonomy Highlighter — Issue log

Companion to [ROADMAP.md](ROADMAP.md), [CHANGELOG.md](CHANGELOG.md) and [QA.md](QA.md).
Updated 2026-12-12. Local development / release prep (`v1.1.0`). Chrome Web Store `v1.0.0` published (`v1.0.5` submitted).

Status meanings: **Open** = unresolved; **Fixed / regression tested** = code and automated tests pass, live verification separately noted; **Verified** = the specified native Chrome test passed.

| ID | Priority | Status | Checkpoint | Finding |
|---|---|---|---|---|
| FTH-001 | High | Verified | 0.11.3.1 | Multiple AKA code records sharing a CoL ID collapsed into a confident match. |
| FTH-002 | High | Open | 0.11.3.1 | Historical documents may reuse a code differently from the current pack. |
| FTH-003 | Medium | Open | 0.11.3.1 | Shared CoL crosswalks need provider-record review for historically different names. |
| FTH-004 | Medium | Open | 0.11.3.1 | Native Chrome acceptance checks for optional online packs are pending actual hosting. |
| FTH-005 | Medium | Fixed / regression tested (guidance only) | 0.11.6 | Encrypted PDF renders but linked/research PDF export fails with a library-level error. |
| FTH-006 | Low | Fixed / regression tested | 0.11.4 | Shared-crosswalk candidate accessibility labels can describe the accepted CoL name instead of the linked AKA record. |
| FTH-007 | Medium | Verified | 0.11.4 | Dense settings/filter/export controls obscure the matches and lookup workflow. |
| FTH-008 | Medium | Verified | 0.11.4.1 | Opening the sticky export disclosure on long lists can jump to its natural location. |
| FTH-009 | Low | Verified | 0.11.6 | Native Chrome panel can remain open beside the PDF viewer, showing a redundant empty Matches view. |
| FTH-010 | Low | Fixed / regression tested | 0.11.6 | Former-genus popover repeats copy buttons and Roloffia includes a limited Epiplatys record. |
| FTH-011 | Medium | Verified | 0.11.7 | Toolbar wraps and OCR controls reduce reading space; PDF Tools can better use available space. |
| FTH-012 | Medium | Verified | 0.11.7 | Export defaults to all pages instead of the visible/current page; range, format and counts should be clearer. |
| FTH-013 | Medium | Verified | 0.11.7 | OCR search jumps away from the reading position. |
| FTH-014 | Medium | Verified on Radda page 158 (heuristic) | 0.11.7 | Badges can cover adjacent unrecognized text in dense scanned bibliography pages. |

| FTH-015 | High | Verified | 1.0.0 | PDF.js 6.5.438 legacy, 201 upstream files, `qcms 0.3.0`/`rustc 1.97.1` binary provenance, CVE review, and JPX/JBIG2/ICC/CMap R3 tests verified; `audit_complete: true`. |
| FTH-016 | High | Verified (clean-profile & permission audit) | 1.0.0 | Clean-profile default permissions (`origins: ["https://api.gbif.org/*"]`, `autoAll: false`, ungranted scripting blocked), permission audit (`clipboardWrite`, `api.gbif.org`), and `FTH-021` `activeTab` fix verified. |
| FTH-017 | High | Verified — ready for Web Store submission | 1.0.0 | Public repo https://github.com/kmur/fish-taxonomy-highlighter and Privacy Policy https://github.com/kmur/fish-taxonomy-highlighter/blob/main/PRIVACY.md live; `CITATION.cff` updated to `1.0.0`; owner rights/attribution sign-off completed; `audit_complete: true`. Remaining: Chrome Web Store submission. |

| FTH-018 | High | Verified on Chrome 125 & Chromium 145 | 1.0.0 | Migrated to PDF.js 6.5.438 legacy; JPX, JBIG2, ICC (`qcms_bg.wasm`), and CMap (`UniJIS-UTF16-H.bcmap`) decoding and CVE review verified (`CVE-2026-16633` patched/disabled; OpenJPEG CVEs encoder-only) on Chrome 125.0.6422.141 and Chromium 145. |
| FTH-019 | Medium | Verified (Chrome 125.0.6422.141) | 1.0.0 | All 15 E2E tests (R1–R8, 4 R3 codecs, 3 live Wikipedia pages) passed on Google Chrome for Testing `125.0.6422.141` (`HeadlessChrome/125.0.0.0`). |

| FTH-020 | Medium | Fixed / regression tested | 0.11.9.1 | Duplicate context-menu registration logs after reload; use serialized, callback-aware idempotent registration. |
| FTH-021 | High | Fixed / regression tested | 1.0.0 | Clean-profile toolbar click did not grant `activeTab` because `openPanelOnActionClick: true` bypassed `action.onClicked`; switched panel mode to `openPanelOnActionClick: false` + synchronous `chrome.action.onClicked` → `sidePanel.open()` and `page-changed` refresh. |

| FTH-022 | High | Fixed / regression tested | 1.0.1 | Persistent panel hid Highlighting when Tab.url was withheld; explicit scan failed until toolbar access/reopen. Pending manual scan now resumes after toolbar grant, with navigation and loading guards. Native retest pending. |

| FTH-023 | High | Fixed / regression tested | 1.0.2 | Native PDF disclosed after withheld-URL scan was treated as unavailable; route explicit scan to verified reader, show PDF-only controls and manual URL fallback. Native retest pending. |

| FTH-024 | High | Fixed / regression tested | 1.0.3 | Native PDF open launched an empty permission-gated reader, repeat consent reported after reload. Request site access within the original click, reuse actual grants, avoid blank reader, respect browser revocation. Native grant persistence requires retest. |

| FTH-025 | High | Hotfix implemented / native confirmation pending | 1.0.4 | User reports persistent webpage panel unscanned until toolbar click; resume missing same-site/automatic scanners on ready navigation, bounded retries and preserve Off. |

| FTH-026 | High | Implemented / live confirmation pending | 1.0.5 | Sidebar stays open across websites but manual access expires; add visible one-time optional sidebar browsing mode. |

## FTH-001 — Preserve every ambiguous code candidate

- Evidence: inspection of the installed local-review code pack and its matching local snapshot finds two records for ELO (*Nothobranchius elongatus* and *N. sylvaticus*) sharing one CoL ID. The old standalone-code resolver deduplicated by CoL ID and could incorrectly treat this as confirmed; an adjacent scientific name could also mask code ambiguity.
- Fix: treat each pack record as a separate review candidate; retain each profile link and the canonical CoL crosswalk. Use orange **Needs review** badges in live webpage/PDF badge, subtle and underline modes. Preserve independently matched binomials; retain review candidates in review-inclusive exports; no single confirmed destination or species count for the ambiguous code.
- Regression criteria: both names and links present; no extra confirmed species; code toggle works; canonical name is unchanged; adjacent names remain independent; review CSV includes both candidate URLs only when review is included.
- Automated tests: `tests/aka-codes.test.mjs` covers the shared-CoL collision, adjacent names, CSV and actual webpage renderer. Live Chrome post-reload verification passed: the installed pack remained enabled, Quick Lookup displayed Needs review and both distinct names/profile links, and scanning an online search results page containing ELO showed actual inline Needs review badges and both candidates in the Review list. The search result text was used only as a rendering fixture, not as a taxonomic source.

## FTH-002 — Historical code reuse

- Online test: [Scheel's Letters No. 53, part 3](https://aka.org/wp-content/uploads/2025/11/Scheel53c.pdf), 28 pages. Current code pack assigns MIL to *Nothobranchius microlepis*; historical prose appears to use MIL for *Rivulus milesi* (linked by core taxonomy to *Cynodonichthys magdalenae*). A unique modern code is not evidence of the historical author's intended taxon.
- Mitigation: turn off AKA codes on archival documents if code meanings are uncertain; full scientific-name matching continues.
- Next: investigate explicit document-local definitions and conflicting context; flag these for review, not silent remapping. Compare across online historical documents.

## FTH-003 — Review shared crosswalks

- Online Scheel PDF showed *Aplocheilus panchax* with a preferred AKA destination named *Aplocheilus dorsomarginatus*. Confirm the actual provider taxonomy and as-written mapping before changing any crosswalk; no claim is made here that either name is taxonomically incorrect.
- Acceptance: document or correct the specific crosswalk, retain authoritative CoL data, avoid promoting questionable shared mappings.

## FTH-004 — Real remote distribution verification

- Offline local pack import remains usable; the user has not configured Cloudflare.
- Acceptance: after separate authorization and setup, test actual HTTPS manifest/payload delivery, permissions, cache behavior, rights and rollback. Do not upload private review packs or contact hosting as part of this checkpoint.

## FTH-005 — Encrypted source PDF export

- Reproduced after the 0.11.3.1 reload: the online Scheel PDF opens and scans all 28 pages, but exporting page 1 with a reference sidebar reports `PDFDocument.load` cannot load the encrypted input. The reader itself is not blank or broken. No protection was bypassed and no Scheel export was confirmed.
- Control test passed: the online [BKA Nothobranchius elongatus species sheet](https://killis.org.uk/wp-content/uploads/2021/02/Nothobranchius-elongatus.pdf) rendered and downloaded as `Nothobranchius-elongatus-taxonomy-research.pdf`, one page with eight new reference links; Chrome showed the download as Done.
- Fix in 0.11.6: a localized export explanation now distinguishes protected PDF export failure and suggests permitted alternatives (read the PDF or CSV references). Automated regression passed; native protected-document export was not repeated in this pass. Do not ignore or defeat encryption.

## FTH-006 — Shared-crosswalk link accessibility

- Live Review sidebar correctly displayed both ELO candidate names and the two distinct AKA profile destinations. The AKA link for *N. elongatus* nevertheless had an accessible label using the shared accepted CoL name *N. sylvaticus*; redundant “1 AKA records” text appeared on each candidate.
- Fix in 0.11.4: use the actual provider record name for the accessible AKA link label, omit the repeated single-record note on review candidates, and preserve the authoritative CoL identity and both URLs. Covered by the new UI regression test; native acceptance noted in QA.md.

## Baseline native Chrome observations (before 0.11.3.1 reload)

- [Wikipedia freshwater aquarium fish list](https://en.wikipedia.org/wiki/List_of_freshwater_aquarium_fish_species): completed manual scan; 767 distinct species, 819 species mentions, 72 higher-rank mentions and 18 review entries. Rays and lungfish matched.
- Online Scheel PDF above: rendered all 28 pages; current-page references worked; turning off codes removed code-only matches. PDF download dialog accepted page 1 with a reference sidebar, but post-reload reproduction established that the protected PDF cannot be exported (FTH-005). No local British Museum catalogue used.

## FTH-007 — Side panel information hierarchy

- First UI pass: separate Matches, Lookup and Controls, leave quick switches available, show totals and search above compact expandable cards, and unify export access in a bottom drawer. Native PDF match sidebar uses the same summary layout.
- Acceptance: switching panes preserves lookup input and scanned matches; match card detail and links remain available; original export formats, filters and occurrence navigation work; test narrow panel widths and the native Chrome workflow. See QA.md.

- Native 0.11.4 verification: online Nothobranchius Wikipedia scan displayed 100 species, 127 species mentions, 58 higher-rank mentions, 2 review; seven compact cards visible at the current panel width. Expanded details remained open across tabs. Lookup showed both ELO candidate names; Controls hid the search and retained the reference pack settings. Returning to Lookup preserved ELO. Returning to Matches preserved scan results. The PDF BKA online sheet rendered and the compact reader cards appeared. The export drawer contained the original list and document options.

## FTH-008 — Export dock scroll position

- Native 0.11.4 screenshot showed the list jump down near the end of 100 species when the sticky export disclosure received focus/opened. This was an undesirable navigation change.
- 0.11.4.1 uses a separate flex-layout export region outside the scrollable match list in webpage and PDF summaries. Regression test checks the dock is outside the scroller and expansion does not modify the scroller's position. Native verification passed on the same online Wikipedia genus page: opening the fixed export drawer preserved the first match cards and summary counts instead of jumping to the end; CSV downloaded. The online BKA PDF reader drawer also successfully invoked and completed a reference-sidebar PDF export. See QA.md.

## FTH-009 — Redundant native panel on PDF viewer

- The native Chrome side panel may stay open when the user launches the extension PDF reader, whose own left Matches sidebar already displays the PDF references. Right-side Matches may then show no webpage matches; Lookup/Controls remain available.
- Resolved in 0.11.6: give each pane a distinct function rather than forcing either closed. Native Chrome verified the two-pane layout, current page status, match/review navigation, sidebar restoration, Lookup/Controls, OCR search and annotated download on the public 162-page Radda document. The same native panel returned to normal webpage Matches after switching to Wikipedia. See QA.md.

## FTH-010 — Compact former-genus candidate card

- Compact per-genus reference links and a shared copy action. Epiplatys remains last with Limited record for Roloffia only. User requested no testing or live installation for this patch.

## PDF reading follow-up — v0.11.6

- FTH-009: the native Chrome panel recognizes its own PDF reader URL. PDF tools replaces the disabled webpage scan/list view, while the reader's own match sidebar remains visible by choice. Lookup/Controls retain their function.
- FTH-005: protected documents may remain readable but annotation export is not performed when the PDF library rejects encryption. A clear message explains alternatives, including CSV. This is guidance, not an encryption workaround.
- FTH-010: the original targeted Split patch now has automated actual hover-card and Quick Lookup tests; all Roloffia concepts remain, with Epiplatys last and labeled Limited record.
- Deferred review workflow (v0.11.5) remains on the roadmap.


## PDF reading refinements — v0.11.7

- FTH-011: compact toolbar, secondary menus, right-pane statistics, reversible reading mode and independent native Chrome panel. Native Chrome verified single-row toolbar at 80% and 125% zoom, both File/View menus, document and current-page statistics and reversible reader-sidebar visibility. The one-page public BKA PDF retained the manual preference; restored both panes and original zoom.
- FTH-012: preset format and page range, current-page default, preview of eligible confirmed taxa/mentions and review inclusion. CSV uses the same range and inclusion rules. Native page-158 linked and research copies downloaded with 1 and 4 pages; actual range-scoped CSV confirmed 36 rows from pages 158–159 only. Additional continuation pages are possible; no exact count is claimed before rendering.
- FTH-013: capture a page-relative reading position when submitting a nonempty OCR search, restore with a dedicated action, cancel stale search jumps and retain the query until another document is opened. Verified Radda page 158 → OCR result page 3 → return to page 158, query preserved.
- FTH-014: use bounded surrounding-text geometry in the existing automatic underline heuristic on dense pages. Manual Show badges now applies to the particular page. Native Radda page 158 displayed automatic underlines and no detached badges across the bibliography. Embedded OCR geometry/quality is source-dependent; no claim all badges can be perfectly positioned. No new OCR engine or silent name corrections.


## First public release preparation — 0.11.8

- License and attribution updated to MIT for original source only; prior release notices and upstream code/data licenses retained. No public release or data redistribution has taken place.
- FTH-015: exact pinned official npm tarballs were not in the local cache. Offline comparator added with metadata integrity and byte checks; no claim of verification against official files. SOFTWARE_DEPENDENCIES.json audit_complete remains false. Before publication obtain and compare the official artifacts and verify embedded codec provenance and remaining notices.
- FTH-016: no manifest permission changes; preserve existing user-initiated clipboard/GBIF and opt-in site/pack workflows until clean-profile tests justify any removals. No full regression or live Chrome reload at user request.
- FTH-017: store drafts, attribution, privacy and reviewer instructions prepared locally; verify copyright, source rights, privacy URL, clean-profile screenshots and dashboard before public release. Official AKA pack approval is separate and does not block independent core release.


## v0.11.8.1 audit follow-up

- FTH-015: verified 5/5 official package bundle/license comparisons and OpenJPEG 2.5.3. Nested source and license checks discovered additional AFM/Adobe and XPDF/Opera attribution; retained notices. Compiler image was unpinned; contemporaneous runtime notices are precautionary. See AUDIT_EVIDENCE.json.
- FTH-018: upstream PDF.js maintainer identifies v4.10.38 as unsupported; newer OpenJPEG releases include important fixes and a reported issue affects 2.5.3/2.5.4. See https://github.com/mozilla/pdf.js/issues/21548 and https://github.com/uclouvain/openjpeg/releases. Assess a supported current PDF.js/codec build and retest before public release; no claim that the native-code vulnerability is exploitable in the extension's Wasm environment. Bundle bytes not changed.
- FTH-017: confirmed publisher registry DOI and CC BY metadata of CoL/FishBase/IUCN; exact iNaturalist snapshot EML statement retrieved; final copyright, derived-data rights and store launch checks remain open. See store/PUBLIC_LAUNCH.md. KMI publication has separate data authorization and hosting gates.

## v0.11.9 PDF dependency upgrade

- FTH-015/FTH-018: replaced obsolete PDF.js with official 6.5.438 legacy, pinned local worker and resources, verified release map/lock and notices. PDF-lib unchanged. Corrected document disposal to the loading-task API; keep UI and matching unchanged. Final audit and clean-profile acceptance not complete.
- FTH-019: Chrome minimum changed from 120 to 125 based on upstream legacy support; verify actual minimum and current browser native behavior in 0.11.9.1.
- Do not expand feature scope or delay standalone publication for official KMI hosting.

## v0.11.9.1 installed acceptance

- FTH-019: regular Chrome confirmed 162-page Radda baseline and 28-page Scheel replacement; native scans, export, OCR, language and webpage checks passed. Minimum Chrome 125 and clean-profile offline acceptance not tested.
- FTH-020: regular Chrome errors listed duplicate menu IDs for all five context actions. Replace removal/recreation with serialized update-or-create and consume callback errors; preserve permissions and actions. Dedicated tests cover existing IDs, repeated installation, locale changes, and duplicates from overlapping registration.

## FTH-025 — Persistent webpage navigation (1.0.4)

- User reports the fish toolbar icon restores scanning; this is a webpage, not a PDF. Screenshot is not sufficient to conclude that Chrome permanently denied site permission.
- Persistent panel observed old page state and refreshed results, but did not restart a missing scanner for an already highlighted same-site tab. Resume after load using current Chrome authority, retry delayed startup within bounds, retain explicit stop and paused settings.
- Targeted regression covers simulated collector-page navigation, auto/follow and negative cases. Live Chrome acceptance remains open; do not mark issue finally resolved until the user's reproduction passes.

## FTH-026 — Cross-website sidebar scanning (1.0.5)

- User reproduced the error on Wikipedia after v1.0.4; toolbar click works. Opening and retaining the panel does not confer a persistent Chrome website grant.
- One-time, explicit opt-in to existing broad optional host permissions; the new mode starts scans only from the visible side panel. Check real permission rather than a locally stored flag. First-install manual mode and separate global auto settings unchanged. Do not add mandatory access merely to mask a lifecycle failure.
- Focused tests passed; user-approved native cross-site acceptance pending.
