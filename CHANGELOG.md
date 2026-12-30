# Changelog

## Unreleased

- **Fewer names under Needs review:** a species name that is accepted today (*Leporinus desmotes*, *Pimelodus maculatus*) is matched even when the Catalogue of Life also lists it as a synonym of another species (308 names). The hover card, side panel and exports say "Also listed as a synonym of …". Names with two accepted records (*Salmo trutta*), synonyms shared by several species, and provisional or extinct names still go to review.
- **Names split across pages and columns:** the PDF reader finds *Oxydoras niger* when "Oxy-" ends one page and "doras niger" follows the running head of the next (`pdf-breaks.mjs`). Only names that match without review are joined; web pages are not affected.

## 1.3.0 — 2026-12-30 (Researcher tools, archival PDF indexes, common-name highlights & water ranges)

- **Dual-profile builds (`tools/build_release.py`):** Split packaging into `store` (Chrome Web Store release without unfinished BasinMap UI or `data/basinmap-species.json`) and `basinmap-test` profiles from one codebase.
- **Opt-in common-name highlighting & expanded multilingual vernaculars (`data/aquarium-aliases.json`, `common-name-matcher.mjs`):** Added an opt-in multi-word unambiguous common-name highlighting toggle (off by default, surfaced prominently in Controls and Quick Actions), expanded offline hobbyist/gamefish/biological vernaculars across `en`/`fr`/`de`/`es`/`pt_BR`/`vi`, L-number catfish codes, US game and NANFA native names, German compound lookups, and tightened homonym/family stoplists.
- **Offline water-temperature ranges & plain-English group labels (`data/water-ranges.json`, `taxonomy.mjs`):** Added harmonized freshwater/marine temperature & pH ranges combining Wikipedia aquarium data and ORNL CONUS freshwater thermal metrics (with °C/°F unit preference), short plain-English common-group/family labels for unfamiliar scientific names, and freshwater categorization across all `Fundulus` species.
- **Literature links, genus history & researcher exports (`summary.mjs`, `citation-formats.mjs`, `document-export.mjs`):** Added compact BHL, Wikipedia, and ECoF literature links on cards plus synonym → BHL search, "Formerly placed in this genus" species lists in Quick Lookup, clickable Order/Family lineage breadcrumbs, **Copy BibTeX**, **Copy RIS**, **Copy APA**, **Copy MLA**, **Copy HTML**, **Copy BBCode**, **Copy summary**, **Darwin Core CSV** with context snippets, **Synonyms** filter, and a **Check list** species verification tool.
- **Structured PDF catalogues, alphabetical back indexes & historical OCR recovery (`historical-pdf.mjs`, `context-matcher.mjs`, `pdf-hyphens.mjs`, `pdf-links.mjs`):** Added multi-column genus-led catalogue recognition, alphabetical back-of-book index parsing (inverted names, ditto lists, `æ`/`œ` ligatures), clickable PDF page-number jump links with `← Back to p. N` navigation and exported `/GoTo` links, bidirectional Index ↔ Body OCR cross-referencing, small-caps species headings and ALL-CAPS family recovery, abbreviated synonym/family combinations, historical OCR character folding (`0.`, missing-dot initials, long garbled genera, hyphenated line-break joins), dense-page badge collision improvements, and pruned partial-range PDF exports.
- **Provisional CoL species & scanner reload safety (`page.js`, `context-matcher.mjs`):** Promoted unambiguous Catalogue of Life provisional species to direct matches with an amber `Provisional` pill, explanation, and `"Provisional"` CSV status; retired stale content-script scanners on extension reload so duplicate badges never appear.

## 1.2.0 — 2026-12-13 (BasinMap biogeography, multi-species bridge, Quick tour & citations)

- **BasinMap biogeography (`settings.html`, `basinmap-bridge.js`, `data/basinmap-species.json`):** Enabled by default using a bundled offline snapshot (`3,349` species across `5` CoL XR maps from `https://data.basinmap.org/releases/species-maps.json`, toggleable in **Settings**), plus opt-in daily sync using the existing `optional_host_permissions` (`https://data.basinmap.org/*`) without adding required manifest permissions.
- **Range summaries, watch-list & conservation badges:** Species cards across the Side Panel, Quick Lookup (`lookup-ui.mjs`), and in-page Hover Popover (`preview.js`) show `BasinMap ↗` links (opening full Species Reports on both default and non-default maps via `report=species`), GBIF record and level-6 river basin counts, `1 basin (GBIF)`, `Invasive watch ↗`, `Sensitive`, and secondary `Also in {map} ↗` pills, plus covered genus and family `BasinMap ↗` links, **Mapped on BasinMap** / **Invasive watch only** filters, and click-to-load inline **Preview map** embeds (`?embed=1`).
- **Multi-species map bridge, Saved Species & CSV exports:** Added **Map N on BasinMap ↗** in the Side Panel metrics strip (with multi-map `&ov=` overlays and `?species=K1,K2,...` support on `basinmap.org`), **Map saved on BasinMap ↗** in Quick Lookup's **Saved species** panel, BasinMap URL/record/basin/flag columns in standard CSV exports (`document-export.mjs`), and a **BasinMap localities CSV** template export formatted for `basinmap.org` locality uploads.
- **One-click citations, embed HTML & provenance strip:** Added **Copy citation** and **Copy BasinMap embed** (`<iframe>`) in Side Panel cards and Quick Lookup results, **Copy citation** on Hover Popovers, and the active BasinMap group coverage summary + **All maps & DOIs ↗** (`?report=maps`) + **New-record alerts ↗** (`alerts.atom`) links in Settings and the Provenance Footer.
- **Interactive Quick Tour & Help guide:** Added a 5-step Side Panel **Quick tour** (`tour.mjs`, accessible from the header `?`, `⋮ → Quick tour`, and **Take a tour** in the welcome banner) and a **BasinMap biogeography** section in **Settings → Help** (`1,076` localized keys across 9 locales).
- **Side Panel UX & feature discoverability (`command-palette.mjs`, `summary.mjs`, `panel.mjs`, `ui.css`):** Added a searchable **Quick Actions / Feature Finder** (`Ctrl/Cmd+K` or `⌕`), header `?` tour button, one-time **"What's new"** card (`fthWhatsNewDismissedVersion`), clickable **`N on BasinMap`** summary filter pill, 2-row filter bar with **Clear filters**, grouped **Export…** drawer (**Quick copy**, **Files & BasinMap**, **Full page**), tighter top toolbar spacing, and descriptive tooltips across `⧉`, `★`, **Preview map**, and multi-species BasinMap links.

## 1.1.1 — 2026-12-12 (UI/UX & dark-mode polish)

- **Dark-mode parity & Theme selector:** Added a persistent **Theme → Appearance** setting (`System default`, `Light`, `Dark`) synced across the Side Panel, popup, PDF reader, Settings, Web Export chrome, and in-page hover popovers (`ui.css`, `pdf.css`, `settings.css`, `web-export.css`, `preview.js`).
- **Streamlined Side Panel workflow:** Collapsed the `Auto-scan` box cleanly once scanned, added a quick `Underline` toggle beside `Highlighting`, switched `Scan this page` to `Rescan` when already scanned, remembered `This webpage` vs `Visible section`, surfaced English common names on species cards, and moved redundant `As written:` lines under `Details`.
- **PDF loading progress & Review improvements:** Replaced the `"Choose PDF"` placeholder with an animated loading/download progress card (`#pdf-loading`) while large web or local PDFs open, made the `Review` metric pill clickable to jump straight to `Review`, and aligned `Review` card action/candidate rows cleanly.
- **Hover popover bookmarks:** Added a direct `☆`/`★` bookmark button to in-page species hover popovers.

## 1.1.0 — 2026-12-12 (common-name search, bookmarks, review actions & UX polish)

- Quick Lookup adds offline English common-name search powered by FishBase ChecklistBank dataset 1010 (`2026-11-01`, CC BY 4.0) via `data/vernacular.json` (`6,852` entries across `5,360` fish species).
- Local species bookmarks (`★`/`☆`) and editable personal notes in Quick Lookup and Side Panel cards, stored locally in `chrome.storage.local` with CSV export and clear controls (never touches Chrome browser bookmarks).
- Per-document `Needs review` **Confirm** / **Dismiss** / **Undo** / **Restore dismissed** controls persisted locally per source URL/PDF (`fthReviewDecisions`), plus 1-click **Copy checklist** in the summary metrics strip.
- Side Panel UX improvements: 1-click **Always scan this site** single-origin toggle (`panel-site-allow.mjs`), prominent `old name → accepted name` synonym mapping headlines on hover cards and Side Panel cards, dismissible first-run tip, and visual badge/text highlight pulse on **Show ‹ ›** / **Find in text** (`fth-pulse` / `::highlight(fth-jump)`).
- Added opt-in external reference provider hook (`fthExternalProviders`) for clean future `BasinMap` integration without altering core Catalogue of Life link logic. No new manifest permissions.

## 1.0.5 — 2026-11-29 (sidebar browsing opt-in)

- FTH-026: expose the persistent sidebar browsing switch directly above Matches. Explicitly request existing optional web access in the toggle gesture, persist the preference and recheck Chrome authority. Cross-site scanning initiates only from the visible panel. Replace the repetitive manual-grant error with friendly setup guidance. Added all nine locale translations. Preserve existing PDF behavior, explicit Off, paused sites, and global auto modes.
- Focused tests passed; native Chrome one-time approval and cross-site acceptance pending.


## 1.0.4 — 2026-11-29 (persistent webpage scan recovery)

- FTH-025: recover missing webpage scanners when the persistent panel follows an already highlighted tab within its current site, and on completed load for previously enabled automatic modes. Bound retries for delayed startup, share concurrent injection work, clear stale scan-unavailable status when a live scanner responds, and preserve Off, paused sites, and tab/document identity. No new permission, data, or PDF-reader change.
- Focused regressions passed; native Chrome acceptance of the reported navigation sequence remains pending.


## 1.0.3 — 2026-11-29 (one-click PDF permission handoff)

- FTH-024: restore the known-PDF user gesture permission request before opening the reader; launch once after grant, reuse Chrome-verified permissions, and keep asynchronous recovery on the original PDF if consent is needed. Reader/popup/panel share verified permission state and honor revocation and denial. No new permission scope.
- Focused 34-test run passed; native browser grant persistence and final acceptance pending.

## 1.0.2 — 2026-11-29 (native PDF side-panel handoff)

- FTH-023: recover an explicit scan when a withheld tab URL turns out to be a native PDF; verify the source URL and open the existing reader instead of injecting page scripts. Native PDF action replaces webpage summary, and unknown URLs offer a manual web-PDF fallback. No new permission requests outside the reader user gesture.
- Focused 31-test run passed; native verification pending.

## 1.0.1 — 2026-11-29 (persistent panel scan recovery)

- FTH-022: distinguish permission-withheld tab URL from a known restricted page, keep Highlighting visible, defer explicit requests until document load completes, retry a pending access-denied scan on a real toolbar grant without closing the panel, and discard stale requests. No permission or data changes.
- Focused automated tests pass; native Chrome acceptance remains pending.

## 1.0.0 — 2026-11-28 (first public release)

- Fix `FTH-021`: keep `openPanelOnActionClick: false` in panel mode and open the Side Panel synchronously inside `chrome.action.onClicked` so Chrome preserves `activeTab` grants on clean-profile toolbar clicks.
- Complete Step 1–3 release gates: verified `qcms 0.3.0` (`rustc 1.97.1`, `wasm-bindgen 0.2.126`) binary provenance and PDF/codec CVE review (`FTH-015`/`FTH-018`), verified all 4 PDF codecs (JPX, ICC, CMap, JBIG2) and all 15 E2E tests on Google Chrome for Testing `125.0.6422.141` (`FTH-019`) and Chromium `145`, confirmed data/software attributions (`FTH-017`), and published the standalone public repository (`https://github.com/kmur/fish-taxonomy-highlighter`) with public HTTPS Privacy Policy (`PRIVACY.md`).
- Mark `audit_complete: true` and build `--require-audit` Chrome Web Store and source archives for `1.0.0`.

## 0.11.9.1 — 2026-11-28 (release-candidate validation)

- Native installed Chrome PDF and webpage acceptance completed on 0.11.9; Radda match totals unchanged, export files inspected, local AKA reference and ambiguous code behavior verified.
- Fix duplicate context-menu registration warnings using idempotent, serialized callback-aware upserts; retain five menu actions and existing permission scope.
- No new features, taxonomy, PDF engine, permissions, hosting or publication changes. Final audit and minimum-browser/clean-profile gates remain open.

## 0.11.9 — 2026-11-28 (PDF.js dependency migration)

- Replace unsupported PDF.js 4.10.38 with upstream 6.5.438 legacy main/worker, Chrome 125+ baseline. Local Wasm/JS decoders, CMaps, fonts and ICC; omit upstream viewer and document scripting runtime.
- Adopt loading-task disposal API, local resource configuration and disable the new renderer worker to preserve the existing canvas pipeline. No new permissions or taxonomy/index changes; pdf-lib unchanged.
- Reverify official artifact integrity; retain new decoder/font/resource and core-js notices, update audit and source/Chrome packaging. Final release gates remain open.
- Focused PDF and synthetic JPX checks only; full native Chrome regression scheduled for 0.11.9.1.

## 0.11.8.1 — 2026-11-28 (dependency and licensing audit checkpoint)

- Verified upstream official pinned package archives and original licenses through npm integrity and exact-byte comparisons. Identified embedded OpenJPEG 2.5.3; reviewed source-map origins and added AFM/Adobe, XPDF/Opera and precautionary runtime notices. Recorded machine-readable audit evidence and independently checked CoL, FishBase and IUCN registry metadata.
- Keep audit gate open for the older reader's security/maintenance assessment, exact compiler/runtime and remaining source rights/clean-profile checks. No runtime vendor replacement, permissions, index, installation or publication changes.
- Documented personal GitHub first-publication and optional authorized KMI static-JSON hosting steps. Full regression not run; lightweight archive checks only.

## 0.11.8 — 2026-11-28 (local public-release preparation candidate)

- Original-code MIT license, consistent citation/notice/About and source data attribution; retain all applicable third-party licenses and unchanged bundled taxonomy.
- Updated localized store drafts and permission justification, first-install reviewer instructions and remaining release checks. Retained current permission behavior pending clean-profile minimization testing.
- Added an offline exact-package comparison helper and strengthened packaging validation. The upstream binary/codec and rights audit is not complete. No hosting or publication.
- Full regression and live Chrome reload skipped at the user's request; prior v0.11.7 remains the verified checkpoint.

## 0.11.7 — 2026-11-28 (compact PDF research workspace)

- Consolidated the PDF toolbar into core actions and File, View, More menus. Compact embedded OCR search and text actions menu.
- Added right-panel filtered document/current-page metrics, scan progress, reading mode and return-to-reading-position actions.
- Preserve reader sidebar visibility for new tabs; reading mode temporarily hides internal panels and restores prior visibility. Enhanced automatic crowded-page underlines using surrounding text geometry and page-specific badge override.
- Added current-page default, range presets, Linked copy / Research copy / Data only (CSV), preview counts and collapsible advanced options. Preserve source PDF, existing all-reference links and taxon-filter behavior; review remains explicit.
- Nine localized UI/help dictionaries and guides; new DOM and helper regressions. No matching, taxonomy or permission changes.

## 0.11.6 — 2026-11-28 (PDF reading and automated QA)

- Replace the redundant blank right Chrome pane on PDF reader tabs with independent PDF Tools, including document/page status, match-page and review-page navigation, OCR search and annotated download. Preserve the native reader sidebar and Lookup/Controls (FTH-009).
- Explain protected PDF export failures and CSV alternative without bypassing encryption (FTH-005).
- Automated 162-page PDF.js extraction and range-export fixture, cross-tab routing guards, dynamic pane-state regression and Split-card verification of 0.11.4.2. Update localized labels, help and documentation.
- Skip/defer the 0.11.5 review workflow per user request.

## 0.11.4.2 — 2026-11-28 (targeted, untested)

- Compact Split popover with one copy action; place Epiplatys last as Limited record for Roloffia only. No taxonomic data changes. Testing and live reload skipped by request.

## 0.11.4.1 — 2026-11-28 (live UI polish)

- Separate the export dock from the main scroll region on both webpage and PDF match lists. Prevent focus/expansion from scrolling to the end of long lists (FTH-008).
- Style CSV dropdown consistently, close the old export drawer on source changes, and keep the original 0.11.4 checkpoint.

## 0.11.4 — 2026-11-28 (first UI refinement)

- Three persistent Matches, Lookup and Controls tabs; reuse the same embedded view on a tab so lookup input and settings survive navigation.
- Result-first layout with compact filter controls, compact species cards and expandable match explanations. Retain reference links, mention navigation, the as-written name and review states.
- Sticky Export… drawer unifies document and list export access for web and PDF matches while retaining native PDF toolbar shortcuts.
- Correct accessible AKA destination names on shared-crosswalk candidate links and omit misleading repeated single-record notes (FTH-006).
- Add localized UI labels, updated guides and regression tests. Previous checkpoint retained.

## 0.11.3.1 — 2026-11-28 (local QA checkpoint)

- Fix FTH-001: ambiguous three-letter codes are reviewed by reference-pack record ID, not collapsed by accepted CoL ID. Orange Needs review badges remain visible in underline/subtle styles; hover, sidebar and Quick Lookup preserve candidate names and distinct profile destinations. Review entries do not inflate confirmed totals.
- Preserve candidate identities in review-inclusive CSV, interactive HTML and PDF reference lists; no speculative single primary link for the code.
- Add issue log linked from the roadmap and README. Record historical code-reuse and crosswalk issues separately. Retain the existing local development changes below in this checkpoint.

- Webpage research PDF: fix "Capture unavailable" on already-scanned tabs; auto-preview on open, re-capture on option changes, clear tab-closed / restricted-page / site-access messages.
- Readable full-color capture of article pages: page-structure grids (e.g. Wikipedia) become normal flow; card grids (e.g. auction lots) keep their columns. Tables auto-size with a minimum cell width and step down in font size for 7+ and 10+ columns; edit links and print-irrelevant chrome are removed; the print sidebar no longer indents every page.
- Webpage research PDF lays out A4 pages in the preview; each page ends with the references for the taxa on that page (no continuation pages). Tables split between rows with the header repeated; short blocks such as auction cards move whole. Standard-size images are used for smaller files.
- Images included by default, including cross-site images (loaded by HTTPS address, no referrer). Untick Available images to exclude them.
- Download interactive HTML: a self-contained annotated page with badges, links, a species index and hover/tap reference cards; works on phones.
- Name badges on matched names in the export, following the live page's badge colours and density settings: CoL blue, AKA green when preferred, higher ranks purple, review amber. New Name badges checkbox.
- Notes for a squeezed text column and for PDFs over about 100 pages.
- Matcher: abbreviated and uncertain parenthesized subgenera ("Aphyosemion (Scr.) bertholdi" → Scriptaphyosemion bertholdi; "(Ep.?)", "(Mes?.)"), and Code / Genus / (Subgenus) / species rows separated by "/" or "|" on short lines. Abbreviations resolve from the bundled taxonomy; non-genus subgenera are ignored; ambiguity goes to review. Ordinary prose is unchanged.
- Three-letter species codes on webpages and in exports: capitals only, and only beside their own species name ("BER · AKA ↗"); a code beside a different species is flagged ("RAC? · CoL ↗"). Off by default.
- Hobby spellings: long genus abbreviations with or without a space (Epiplat.fasciolatus, Fundulop. mamfensis); capitalised epithets of existing species; one-letter slips, Latin gender endings and misspelled genera as single-species review candidates.
- With AKA codes on, codes in capitals also match on their own (Scheel's letters: "CHR/PET 1958"), on webpages and in the PDF reader; skipped in all-caps headings, inside names and where already beside a name. PDF badges show codes.
- Highlight control: All fish / AKA only / Off when the AKA pack is enabled. AKA only marks species with an AKA record or a confirmed code on webpages, in the PDF reader and in exports, and opens the match list on the AKA pill.
- UI refinements (second pass): filter+sort row that sticks with a compact Highlight control; active card with occurrence index; mention count beside traits; ⧉ copy menu (main link / all links, newline-separated; also "Copy all links" in the hover card); taxonomy tree guide lines and single-branch breadcrumb rows; Taxon filter combobox ("Taxonomic group") with Emphasize | Show only; Review tab keeps pack totals; site card counts matches and says "Extension page"; single-line help for Highlight new pages; Testing and samples as a full-width row; export underlines offset 4px with skip-ink; PDF underlines spaced below the text; subtle AKA arrow #15803d.
- UI refinements: side-panel ⋮ menu, one-line counts, fixed-toolbar edge, no Hide panel / Back to matches; match cards with top-right Show ‹ ›, Copy link, text secondary links, compact shared-record note, no routine "Accepted name"; Export webpage as outline button, copy/download and CSV options inside Export tools; Highlight new pages (Off / Follow my links / All sites) with site override; Quick Lookup always on; Settings page: single language picker, install notes removed from Language, red Remove pack, samples under "Testing and samples", Matching options anchor.
- Hover card: 260 ms opening delay, hover bridge, light card in dark mode. Webpages: crowded lists underlined automatically (Show badges in the side panel; setting to turn off).
- Matcher: page title and earlier genera on the page resolve genus initials when the nearest genus does not fit (Wikispecies subgenus lists); subgenera/synonym genera count as their accepted genus; capitalised epithets with several candidates, unanchored initials fitting exactly one species, and ALL-CAPS names become review entries.
- Webpages: badges for clipped titles (line-clamp / ellipsis) go in front of the title link.
- Underline link style on webpages (CSS highlights, hover/click card), in the PDF reader (toolbar switch; automatic on crowded pages with "Show badges" override and an Options checkbox) and in exports (linked names carry the match). Card gains Copy link. Review legend colour updated.
- Webpages: a <br> inside formatting (<em>…</em><br>) now separates lines, so code-list rows such as "BER / Aphyosemion / (Scr.) / bertholdi" resolve on live pages; in underline style the species code beside a name is underlined too.
- AKA pack builder: a profile titled with a misspelling is linked to CoL through its own AKA alternative names when exactly one of them is a confirmed species (Callopanchax sidebeorum → C. sidibeorum).
- Side panel: Open local PDF… hands a local file to the PDF reader via the extension's IndexedDB (deleted on open, purged after 10 minutes).
- Exports keep the page's column count for card lists (grids and wrapping flex rows such as Bootstrap .row > .col-*), equal-height cards, and the source width in the interactive HTML on large screens; card grids narrow to 2/1 columns on phones.
- Needs-review badges: orange "Review ?" pills the size of CoL/AKA badges on webpages, in the PDF reader and in exports; subtle style shows an orange "?".
- Keep on as I browse (side panel switch, requests access to all sites): highlighting follows same-tab navigation and links opened in new tabs on any site; Off on a page stops it for that tab.
- Side panel dropdowns and match filter restyled to match the Taxon filter.
- Matcher: strain markers before capitalised epithets ("Poecilia (g) Reticulata").
- Side panel: "Export webpage as PDF…" renamed "Export webpage…"; the export page is titled "Export webpage".
- Exports: "Annotated copy, not the original" header with source title, link and capture date; personal-use notice on the export page and in every PDF/HTML export; footer lists only the sources used (CoL always; GBIF, FishBase, iNaturalist, IUCN when included; AKA pack and Scheel code list when used). Interactive HTML records source URL and capture date in page metadata.
- Full-colour PDF: wide pages scale down to the A4 width (never enlarged, minimum 65%); card grids keep the page's column count; repeated cards up to 85% of a page move whole; headings and table header rows keep with what follows.
- Interactive HTML: species index collapsed by default; card stays open once the pointer is on it (closes on click elsewhere or Escape); card links open in the same tab on touch devices.
- AKA-only names: exact names (or genus-initial abbreviations after the genus) of AKA records not in this CoL edition get the green AKA badge and an "AKA record, not in this Catalogue of Life edition" card.
- Matcher: hobby strain markers "(g)"/"(m)" between genus and epithet; common names hyphen-joined to a genus ("Kribensis-Pelvicachromis pulcher").
- Side panel: compact Highlighting and AKA codes switches above the Matches / Lookup & controls tabs. The codes switch appears when the AKA pack is enabled and explains when a pack has no codes.

## 0.11.3 — 2026-11-26

- Optional HTTPS static-manifest downloads, strict checksum/size/compatibility validation, explicit publisher and license review.
- Separate opt-in alarms for staggered monthly checks, unchanged manifest-only path, retained valid data and retry on failure.
- Atomic migration and update, previous-version rollback, pause/disconnect, localized UI and Cloudflare-ready synthetic deployment kit. No hosting configuration or private KMI publication.

## 0.11.2.1 — 2026-11-26

- Prefer exact as-written provider names and unique documented aliases over a shared-CoL fallback. Each mention is routed independently; mixed aggregate rows keep CoL.
- Use green AKA badges, pills and export highlights, preserving blue CoL and amber review.
- Core data, permissions and compatible local packs unchanged.

## 0.11.2 — 2026-11-26

- User-selected primary references, safe ambiguous-mapping fallback, preserved CoL authority and synchronized webpage/PDF/lookup links.
- Preferred/CoL/provider PDF URI choice, independent CSV provenance, publication and auction copy presets, citation control.
- Active-pack gold-ring toolbar, no numeric overlay, right-click selected-name lookup.
- Local-only; all nine dictionaries and help updated. No private KMI data or new permissions.

## 0.11.1 — 2026-11-26

- Schema v2 supports opt-in exact historical names, uppercase species codes and complete collection codes, multi-candidate lookup and provider-only records.
- Explicit shared-CoL warnings and distinct provider record links; independent persisted option controls; synthetic code test pack.
- Offline reviewed AKA lexicon converter and local-review-only data workflow; no actual KMI data bundled or public data distribution.
- All nine UI locales and help updated; existing schema v1 packs, core matcher, permissions and icons retained.

## 0.11.0 — 2026-11-26

- Optional local reference pack manager, validation, atomic IndexedDB storage, explicit review/install/enable, disable and confirmed removal.
- Synthetic three-record CoL crosswalk demo only; no actual AKA/KMI data or remote pack access.
- Secondary reference links and exact pack record lookup, active-pack list filters in web/PDF summaries and provenance-aware CSV. Core taxonomy and default matching/primary links unchanged.
- Localized management and offline guide; stale-tab summary clearance.

## 0.10.2 — 2026-11-26

- Replace the generic fish artwork with the project-designed stylized *Nothobranchius rachovii* icon in all four sizes, with transparent rounded corners and toolbar-size sharpening.
- Use the new icon for browser tab favicons. No other functional changes.

## 0.10.1 — 2026-11-26

- Side-panel-first toolbar action, prominent scan and PDF controls, shared Quick Lookup and controls, and configurable compact popup.
- Explicit offline support and localized bounded missing-ID lookup with retry.
- Third-party dependency notice inventory and original upstream notices; iNaturalist citation.
- Separate reproducible source and Chrome store candidate packages.

## 0.10.0 — 2026-11-26

- Local UI language selection, localized Chrome metadata, offline help, and data/licensing information.
- Machine-readable data provenance and citation metadata, privacy and contribution guides, third-party software notices, and draft release/store information.
- Retains the 0.9.0 local taxonomy index and matcher.

## 0.9.0

- Full-color webpage research PDF capture, webpage species/reference sidebar, OCR selection/overlay/search and document-only confirmed corrections.
- Curated Chromaphyosemion combinations.

For earlier changes, see the release history in README.md.
