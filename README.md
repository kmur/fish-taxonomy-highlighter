# Fish Taxonomy Highlighter — v1.3.0

## v1.3.0 — Researcher tools, archival PDF indexes, common-name highlights & water ranges

- **Two build profiles from one codebase (`tools/build_release.py`):**
  - `--profile store` (`...-chrome.zip`, unpacked `dist/store/`): sets `basinMapFeatureAvailable: false` in `build-config.js` and excludes `data/basinmap-species.json` so the Chrome Web Store build ships cleanly without unfinished BasinMap UI/links while retaining all standalone researcher features.
  - `--profile basinmap-test` (`...-basinmap-test.zip`, unpacked `dist/basinmap-test/`): enables BasinMap coverage (`51` maps, `19,634` species), defaults to `staging.basinmap.org`, and provides instant On/Off and Staging/Production (`staging.basinmap.org` vs `basinmap.org`) switches in **Settings → BasinMap**, **Controls**, and **Quick Actions** (`Ctrl/Cmd+K`), plus `/genus?name=`, `/habitat?species=`, `/compare?species=`, and `all_fishes` multi-map links.
- **Standalone Pass 1 researcher tools (in both `store` and `basinmap-test` builds):**
  - **Literature links (`BHL` & `Wikipedia`) + synonym → BHL search:** Added compact Biodiversity Heritage Library and Wikipedia links on species and genus cards (Side Panel, Quick Lookup, and hover popovers), plus historical synonym BHL links when older binomials appear on the page.
  - **"Formerly placed in this genus":** Genus lookup cards in Quick Lookup list species historically placed in that genus (`source.aliases`) with one-click jump to the accepted name.
  - **Citation & export formats:** Added **Copy BibTeX**, **Copy RIS**, one-paragraph **Copy summary**, and **Darwin Core CSV** export in the Side Panel, Quick Lookup, and Export drawer.
  - **Goal-grouped Quick Actions & Scope strip:** Grouped `Ctrl/Cmd+K` actions by task goal, added collapsible **Scope & limits** in the provenance footer, clickable Family jump pills on cards, and clickable Order jump pills in the Taxonomy tree.
  - **Structured catalogues & alphabetical back indexes (PDFs & webpages):** Multi-column genus-led catalogues (`æ`/`œ` ligature folding, authority tails, `(con.)` continuations, OCR heading/consensus recovery) plus alphabetical back-of-book indexes (`epithet (Genus), page.`, ditto-mark genus lists under bare genera and binomial starters, ditto-mark epithet lists `„ (Genus), page.`, and historical `-ide`/`-idee`/`æ`/`œ` ligature OCR recovery).
  - **Clickable PDF index page links & Index ↔ Body OCR cross-referencing:** Calibrates printed book pages against PDF page indices via native `/PageLabels` (with running header/footer fallback), overlays clickable page-number jump links (including multi-page and wrapped continuation citations) with a **`← Back to p. N`** return pill and internal `/GoTo` links on exported PDFs, and runs bidirectional Index ↔ Body cross-referencing to surface rescued OCR entries as `Review` candidates with `"Cross-referenced from p. X (PDF p. Y)"` provenance.
  - **Provisional CoL species, common-name highlights, water ranges & PDF export refinements:** Promotes unambiguous Catalogue of Life provisional species to direct matches with an amber **Provisional** pill, inline explanation, and `"Provisional"` CSV status; adds opt-in in-page unambiguous multi-word common-name highlighting (off by default), freshwater water-temperature ranges, and short common-group labels for unfamiliar Latin names; prunes unexported pages in partial-range PDF exports via `PDFDocument.copyPages()` and includes BasinMap columns in PDF CSV exports when active.

## v1.2.0 — BasinMap biogeography, multi-species bridge, Quick tour & citations

- **BasinMap biogeography (enabled by default, offline-first):** Uses a bundled snapshot (`data/basinmap-species.json`, `3,349` species across `5` CoL XR maps from `https://data.basinmap.org/releases/species-maps.json`, toggleable in **Settings**) to display `BasinMap ↗` links (opening full Species Reports on both default and non-default maps via `report=species`), GBIF occurrence & HydroBASINS river-basin counts, `1 basin (GBIF)`, `Invasive watch ↗`, `Sensitive`, and secondary `Also in {map} ↗` pills across Side Panel cards, Quick Lookup, and in-page Hover Popovers, plus covered genus/family links and **Mapped on BasinMap** / **Invasive watch only** filters. Optional daily sync (off by default) reads only `https://data.basinmap.org/*` via `optional_host_permissions` without sending pages or species read.
- **Multi-species map bridge, Saved Species & CSV exports:** Added **Map N on BasinMap ↗** in the Side Panel metrics bar (with automatic multi-map `&ov=` overlays), **Map saved on BasinMap ↗** in Quick Lookup's **Saved species** panel, BasinMap coverage columns in CSV exports, and a **BasinMap localities CSV** template ready for upload on `basinmap.org`.
- **Click-to-load mini-preview, embeds & citations:** Added a click-to-load inline **Preview map** (`?embed=1`, `referrerpolicy="no-referrer"`, zero requests unless clicked), **Copy BasinMap embed** (`<iframe>`), one-click Catalogue of Life XR **Copy citation**, and **All maps & DOIs ↗** / **New-record alerts ↗** links in Settings and the Provenance Footer.
- **Interactive Quick Tour & Help guide:** Added a 5-step Side Panel **Quick tour** (`?`, `⋮ → Quick tour`, and **Take a tour** in the welcome banner) and a **BasinMap biogeography** section in **Settings → Help** (`1,076` localized keys across 9 locales).
- **Side Panel UX & feature discoverability:** Added **Quick Actions** (`Ctrl/Cmd+K` or `⌕`) to find features fast, header `?` shortcut, one-time **"What's new"** card, clickable **`N on BasinMap`** summary filter pill, 2-row filter bar with **Clear filters**, grouped **Export…** drawer (**Quick copy**, **Files & BasinMap**, **Full page**), tighter top toolbar spacing, and descriptive tooltips.

## v1.1.1 — UI/UX polish, dark mode & PDF loading progress

- Added **Theme → Appearance** (`System default`, `Light`, `Dark`) synced across the Side Panel, popup, PDF reader, Settings, Web Export chrome, and in-page hover popovers; streamlined the post-scan Side Panel (`Underline` switch, `Rescan` button, remembered scope, English common names on cards), added an animated PDF loading progress card (`#pdf-loading`), and added direct bookmarks in hover popovers.

## v1.1.0 — common-name search, local bookmarks, review actions & UX polish

- **Common-name search:** Quick Lookup now indexes `6,852` FishBase English vernacular names (`5,360` species, CC BY 4.0, `data/vernacular.json`) alongside Catalogue of Life scientific names and synonyms.
- **Local species bookmarks & notes:** Save species (`★`/`☆`) from Side Panel or Quick Lookup cards with editable personal notes, CSV export, and clear controls stored strictly in `chrome.storage.local`.
- **Actionable per-document review & checklist:** Confirm or dismiss `Needs review` candidates locally per page/PDF (`fthReviewDecisions`), undo/restore at any time, and copy a deduplicated species checklist in one click.
- **Side Panel & jump UX:** Added 1-click single-site **Always scan this site** opt-in, clear `old name → current name` synonym lines on cards, dismissible first-run tip, visual occurrence jump pulse, and an external provider hook for future distribution-map links.

## v1.0.5 — scan while the sidebar is open

- Turn on **Auto-scan while sidebar is open** at the top of the webpage panel and approve the existing optional HTTP/HTTPS all-site permission once. The preference is stored locally, and the actual Chrome grant is checked before new scans. Navigate across websites and tabs without repeating the toolbar action.
- The new mode starts missing scanners on completed ordinary webpages only from the visible side panel; it does not register all-site background content scripts. Already-highlighted pages retain their existing display and update behavior. The separate Controls modes (Off, Follow my links, All sites) remain unchanged. Paused sites, explicitly idle pages, native PDFs and restricted pages are not scanned by the new mode.
- Manual remains the first-install default. Turning the mode off stops its new-page auto-scans; the v1.0.4 same-site reading continuity and separately enabled automatic modes still apply. Chrome owns permission grants and revocation. No new manifest permissions, PDF engine or taxonomy data. Native acceptance pending.


## v1.0.4 — persistent webpage panel recovery

- When a highlighted webpage navigates within the same website in the same tab while the side panel is open, recover its missing scanner after load, if Chrome still allows injection. This narrow reading-continuity behavior does not enable automatic scanning on unrelated sites or tabs.
- For existing site/all-sites automatic highlighting or Follow my links mode, recover a missed scanner on page completion. A bounded refresh catches delayed content-script startup; concurrent startup requests share the same scan. Explicit Off, paused sites, and restricted/native PDF pages are respected.
- No additional site permission requests. If Chrome actually revokes access on navigation, a new browser grant is still required. Native PDF and prior permissions flow unchanged. Focused regression passed; actual persistent panel navigation on the reported collector website awaits live confirmation.


A Chrome browser extension for identifying scientific fish names in webpages and readable PDFs. Matches are summarized by order, family, genus and species using the Catalogue of Life taxonomic hierarchy.

- **Chrome Web Store:** https://chromewebstore.google.com/detail/fish-taxonomy-highlighter/keeaclfhfkembbiknmfgieingaikolkk
- **Privacy Policy:** https://kmur.github.io/fish-taxonomy-highlighter/PRIVACY.html

## v1.0.3 — one-click PDF opening and site access

- Open this PDF on a recognized native PDF requests that PDF site's optional permission during the original button gesture if necessary. The worker opens the reader only after access is granted; there is no extra Open button on the new page. Existing Chrome-verified site access is reused without a redundant permission request.
- Recovered asynchronous scans open automatically only when the browser already grants the origin; otherwise remain on the native PDF so its Open this PDF action can request access. The manual web-PDF form remains available for a genuinely hidden URL.
- On reload, query actual Chrome permissions; never treat a local flag as a browser grant. If Chrome withdraws or does not retain permission, user approval remains necessary. No permission removal or permission scope changes.
- Focused 34-test run passed; native Chrome grant persistence/reload retest pending.

## v1.0.2 — native PDF handoff

- A manual scan on a native Chrome PDF now opens the extension PDF reader rather than attempting webpage-script injection. A pending scan requested before Chrome discloses the URL resumes as a PDF open after the toolbar access gesture. For a known PDF, the primary action is Open this PDF and the webpage summary is hidden.
- If Chrome withholds the URL, the panel offers Open web PDF… beside the scan and local PDF actions. Paste the PDF URL in the reader if it cannot be identified automatically.
- The reader uses existing granted site access, or displays its explicit Open action to request only that PDF site's permission. No new permissions or PDF library changes.
- Focused tests: 31 passed, zero failures/skips; native Chrome retest pending.

## v1.0.1 — persistent side-panel scan recovery

- Keep Highlighting and Scan this page available when Chrome temporarily withholds the tab URL. Actual PDFs and known browser-only pages retain their existing controls.
- An explicit scan waits for page loading to finish. If access is unavailable, click the toolbar icon once with the panel still open; after Chrome grants access, the pending scan resumes automatically. No expanded permissions or automatic access requests.
- Ignore stale tab/document results, refresh on access and navigation changes, reset the switch on failed scans, and cancel queued requests on navigation or explicit Off. Targeted regression: 44 tests passed. Native Chrome retest of this patch is pending.

## v1.0.0 — first public release

- Fixed clean-profile toolbar `activeTab` grant (`FTH-021`) by keeping `openPanelOnActionClick: false` and opening the Side Panel synchronously inside `chrome.action.onClicked`.
- Completed upstream codec provenance (`qcms 0.3.0`, `rustc 1.97.1`, `wasm-bindgen 0.2.126`), PDF/codec CVE review (`FTH-015`/`FTH-018`), 4-codec Playwright verification (JPX, ICC, CMap, JBIG2), and full `15/15` E2E verification on Google Chrome for Testing `125.0.6422.141` (`FTH-019`) and Chromium `145`.
- Audited data and third-party notices (`DATA-ATTRIBUTION.md`, `THIRD_PARTY_NOTICES.md`, `AUDIT_EVIDENCE.json`, `PRIVACY.md`), set `audit_complete: true`, and built `--require-audit` release archives. See `QA.md` and `CHANGELOG.md`.

## v0.11.9.1 — release-candidate testing

- Native regular Chrome 0.11.9 passed online PDF scanning against the Radda 162-page baseline and Scheel 28-page publication, far-page rendering, OCR navigation, reading mode, German/English localization, linked/research/CSV export, webpage matching, and optional local AKA pack review behavior.
- Context-menu registrations now update existing entries and serialize localization changes; duplicate IDs are handled without unchecked errors. No feature or permission expansion.
- See QA.md for counts and limits. Current candidate is not cleared for public distribution: final dependency/rights review and clean-profile/minimum-Chrome acceptance remain open.

## v0.11.9 — PDF engine modernization

- Upgraded to the official PDF.js **6.5.438 legacy** main/worker pair with minimum Chrome 125 (upstream compatibility baseline; native minimum-version acceptance remains pending). PDF reader canvas/queue, matching, OCR tools, sidebar and export behavior are preserved.
- Bundled offline OpenJPEG, JBIG2/CCITT and qcms assets, local JavaScript decoder fallbacks, Adobe CMaps, standard fonts and ICC color profile. Upstream viewer, renderer worker, scripting sandbox and QuickJS are not included or invoked.
- Official package SHA-512 and exact-byte comparison of all 201 shipped upstream PDF.js files and the unchanged pdf-lib bundle/license; pinned core-js 3.51.0 notice retained. See [AUDIT_EVIDENCE.json](AUDIT_EVIDENCE.json), [SOFTWARE_DEPENDENCIES.json](SOFTWARE_DEPENDENCIES.json) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
- Focused PDF regressions and synthetic JPEG 2000 decoder checks, with full release-candidate/native Chrome testing deferred to 0.11.9.1. The dependency audit gate remains false pending final codec/toolchain/advisory and rights review.
- Feature freeze until the independent MIT original-code 1.0.0 launch. No new permissions, taxonomy data, official AKA hosting, browser reload or publication.

## v0.11.8.1 — upstream licensing audit checkpoint (historical)

- Verified official npm package SHA-512 integrity and exact byte equality for PDF.js main/worker and pdf-lib plus original licenses; identified OpenJPEG 2.5.3. Reviewed official source maps and nested package notices. Added upstream AFM/Adobe, XPDF/Opera and precautionary compiler-runtime notices.
- See [AUDIT_EVIDENCE.json](AUDIT_EVIDENCE.json), [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and [DATA-ATTRIBUTION.md](DATA-ATTRIBUTION.md). Confirmed registry DOI/CC BY metadata for CoL, FishBase and IUCN; retrieved the exact November 1 iNaturalist archive EML rights statement (factual taxonomy, not a blanket licence). Final redistribution rights review remains open.
- No feature, permission, data index or executable vendor changes. Full/native tests deferred. The public-release gate intentionally remains open: evaluate/upgrade the older decoder/reader, verify runtime licence coverage, rights and clean-profile acceptance.
- [Public launch checklist](store/PUBLIC_LAUNCH.md) is in the source archive. Personal GitHub and Chrome Web Store publication are separate authorized steps. Optional official KMI download can follow approval; no hosting configured or private pack published.

## Local release candidate 0.11.8 — preparing the first public release

- Original extension source code is now designated **MIT** (see [LICENSE](LICENSE)). Prior releases retain their original notices. Bundled third-party code and source datasets retain their applicable separate licenses; see [DATA-ATTRIBUTION.md](DATA-ATTRIBUTION.md), [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and [DATA_SOURCES.json](DATA_SOURCES.json).
- The working v0.11.7 taxonomy, PDF viewer, optional reference pack system and permission behavior are retained. Original-code licensing, citation, About panel, documentation and store drafts updated; the dependency audit remains an explicit public-release gate.
- [Store preparation checklist](store/REVIEW_CHECKLIST.md) and [reviewer instructions](store/TEST_INSTRUCTIONS.md) are included in the source archive. No official pack hosting, GitHub publication or Chrome Web Store submission has taken place. This is a local candidate, not a publicly cleared release. Full regression and native acceptance deliberately deferred.
  
## What's new in 0.11.7 — compact PDF research workspace

- **Compact toolbar:** page navigation, zoom, Find text, Matches, Download PDF and Reading mode remain visible. File contains opening/printing; View holds display, matching and optional-code settings; More (…) holds language, Help and About.
- **Two complementary panes:** the right PDF Tools panel now includes scan progress, filtered document statistics, current-page counts, match/review navigation and reading actions. The left document reference list remains independent.
- **Reading mode** temporarily hides the reader sidebar and OCR tools; exiting restores them. The last manually selected match-panel visibility is remembered for new reader tabs. Chrome's own panel remains independently closable. Find text preserves the query and Return to reading position restores the page-relative position before the search.
- **Crowded pages:** automatic underline detection considers surrounding OCR text rather than only names; Show badges overrides only the current page. Original name/link data is unchanged.
- **Export** defaults to Current page, with Page range and Entire document presets. Linked copy, Research copy and Data only (CSV) share the selected range, preview confirmed taxa and review inclusion, and retain advanced filters/provider options. Research copies may append continuation references; the preview warns instead of estimating an exact sheet count. The exported source publication remains intact.
- Updated all nine local UI/help languages. Full regression 249 JavaScript and 13 Python tests passed. Native regular Chrome verified the 162-page Radda PDF and one-page BKA PDF, compact layout, both panes, OCR return and all three export presets. See [QA.md](QA.md). Review workflow, occurrence navigation/bookmarks, and wider accessibility refinements remain separate milestones.

## What's new in 0.11.6 — PDF reading and automated QA

- When the extension's PDF viewer is open, the native Chrome panel switches the Matches tab to **PDF tools**. The reader's own (left or right, according to the user's preference) sidebar remains the document's match list; the Chrome panel is not automatically closed.
- PDF tools shows the loaded document and current page, opens the reader's match list, advances to the previous/next page with confirmed matches or the next review page, opens document OCR search, and invokes the existing annotated PDF download. Navigation respects the active taxon/show-only filter and AKA scope and stops at document boundaries.
- **Lookup** and **Controls** remain usable while reading; the lookup tab can locate existing mentions in the active PDF. Returning to a webpage restores the standard Matches and scan controls.
- Protected PDFs are never bypassed: annotated export reports a clear limitation and offers CSV references as an alternative.
- The previously deferred v0.11.5 review workflow is not part of this release. The PDF tests cover real bundled PDF.js extraction, long documents, rotated/cropped pages, OCR, render queue, export annotations and the new tab-specific panel actions. All 240 JavaScript and 13 Python tests passed; live regular Chrome verified the two-pane workflow on the public 162-page Radda PDF, including an annotated page-range download. See [QA.md](QA.md) and [ISSUES.md](ISSUES.md).

## What's new in 0.11.4.2 — targeted Split-card update

- Former-genus Split popovers display compact CoL, GBIF and iNaturalist links per candidate, one shared Copy all links action, and a bounded scrollable height. 
- For Roloffia only, Epiplatys is retained last and labeled Limited record in the hover card, match review and Quick Lookup. The source taxonomy and candidate IDs remain unchanged.
- Packaged without regression testing or live installation at the user's request. The tested 0.11.4.1 checkpoint remains available.

## What's new in 0.11.4.1 — live UI refinement follow-up

- The bottom **Export…** drawer now has its own fixed layout area, independent of the scrolling match list. Opening or closing it no longer focuses an element at the end of a long list. The same independent scroller is used in the native PDF reader.
- The CSV row selector is styled consistently with other controls; changing source closes the previous export drawer. Native Chrome verified the reading position, CSV download, and one-page BKA research PDF download with an annotated sidebar. The previous 0.11.4 checkpoint is retained. See [QA.md](QA.md) and [ISSUES.md](ISSUES.md).

## What's new in 0.11.4 — first UI refinement

- The extension's native side panel has three permanent tabs: **Matches**, **Lookup**, and **Controls**. Matches is the default. Switching tabs preserves the current scan and lookup query. The quick highlight scope and AKA codes remain available at the top.
- Summary counts and scope/search controls precede the cards; taxonomic and optional reference-pack filters are compact expandable controls. The list scrolls while the tabs remain visible.
- Species cards show the name, mention count, family, habitat, compact IUCN code and reference links; **Details** expands the full lineage, status and matching explanations. As-written names, occurrence navigation, copy actions and review candidates retain their existing behavior.
- One bottom **Export…** drawer at the bottom holds document export and the existing species/list formats and CSV options, in both webpage and PDF match summaries. Webpage export opens the existing full-color PDF/interactive HTML preview; the PDF reader keeps its toolbar Download PDF shortcut. The selected source and filters remain respected.
- Shared-CoL AKA links name the actual provider record in their accessible labels (FTH-006). Review candidates remain separate from confirmed taxa. All nine UI locales retain their local fallback and updated help.
- Local UI checkpoint only: existing pack and settings retained; no new host permissions, cloud configuration, dataset publication or matching changes. The next pass will focus on review workflows.

## What's new in 0.11.3.1 — local QA checkpoint

- **Ambiguous AKA codes:** a three-letter code assigned to multiple reference-pack records displays an orange **Needs review** badge, including in underline mode. The hover card and Review list show every candidate and its separate profile link, even when two records share the same accepted CoL ID. An independently matched scientific name is not downgraded. Quick Lookup also flags shared codes, and review-inclusive CSV and annotated exports keep the candidates separate from confirmed taxa.
- **Development tracking:** see [ISSUES.md](ISSUES.md) for findings, acceptance criteria and verification status; [ROADMAP.md](ROADMAP.md) for planned milestones; [CHANGELOG.md](CHANGELOG.md) for shipped changes. This is a local test checkpoint; Cloudflare is not configured and no publication has been performed. Native Chrome verified the shared-code badge and candidate links, online PDF viewing, and a successful annotated BKA PDF export; protected PDFs remain a documented limitation. See [QA.md](QA.md) and the issue log for the detailed results.

- **Webpage research PDF works on scanned pages.** *Export webpage…* (formerly *Export webpage as PDF…*) no longer reports "Capture unavailable" on a tab that was already scanned. The preview starts as soon as the export page opens and refreshes when you change any option. Clear messages explain a closed source tab, a browser page that cannot be captured, or missing site access; for site access, select **Capture preview** to grant it.
- **Readable article exports.** Page-structure layouts such as Wikipedia's are captured as normal flow at full width; repeating card layouts such as auction lots keep their columns. Tables keep a readable minimum cell width, scientific names are never hyphenated, header rows repeat when a table continues on the next page, and wide tables use a smaller font. Edit links and print-irrelevant page chrome are removed.
- **References on each page.** The export lays the preview out as A4 pages; each page ends with the references for the taxa that appear on it, instead of continuation pages at the end. Short blocks such as auction cards move to the next page whole.
- **Images included by default**, including images served from another site (loaded by their HTTPS address, without a referrer). Untick **Available images** to leave them out. Standard-size images are used to keep files smaller.
- **Interactive HTML export.** *Download interactive HTML* on the export page saves the annotated capture as one self-contained web page: badges, links, a species index, and cards on hover (tap on phones) with classification, habitat, IUCN status and every reference link. No extension is needed to view it.
- **Name badges in exports**, matching the live page: blue CoL, green AKA when preferred, purple higher ranks, amber review, and the same density settings. A **Name badges** checkbox turns them off.
- **Abbreviated subgenera and list rows.** `Aphyosemion (Scr.) bertholdi`, `Epiplatys (Ep.?) ansorgii`, `A. (Arch.) guineense` and code-list rows such as `BER / Aphyosemion / (Scr.) / bertholdi` resolve to one confirmed species (see *Parenthesized subgenera* below).
- **Hobby spellings and abbreviations.** Genus abbreviations of any length, with or without a space (`Epiplat.fasciolatus`, `Fundulop. mamfensis`), and capitalised epithets of existing species (`Geophagus Altifrons`) are matched. Likely misspellings become amber review candidates when they point to exactly one species: one-letter slips (`Nimbapanchax viridie` → *N. viridis*), Latin gender endings including synonyms filed under another genus (`Fundulopanchax nigerianus`), and misspelled genera (`Simsonichythys Santanae` → *Simpsonichthys santanae*).
- **Three-letter species codes** from an AKA reference pack (Jørgen Scheel's codes), off by default and quick to switch on (see *Three-letter species codes* below).
- **Highlight control:** with the AKA pack enabled, the side panel offers **All fish / AKA only / Off**.
- **Annotated-copy notice and attribution.** Every export opens with *Annotated copy, not the original*, the source page title and link, and the capture date, plus a personal-use notice (also shown on the export page). The footer lists the sources actually used: Catalogue of Life always; GBIF, FishBase, iNaturalist and IUCN when their links are included; the AKA pack and Jørgen Scheel's code list when used. The interactive HTML also records the source address and capture date in its page metadata.
- **PDFs keep the page's proportions.** Full-colour exports of a wide page are scaled down to the A4 width (never enlarged, at least 65%) so card grids keep the same number of columns as the page instead of being reflowed at full size. Repeated cards up to most of a page tall move to the next page whole, and headings and table header rows are no longer left alone at the foot of a page.
- **Interactive HTML:** the species index starts collapsed; a card stays open once the pointer is on it (moving, scrolling, clicking its links) until you click elsewhere or press Escape; on phones the card's links open in the same tab, so iNaturalist, GBIF, IUCN and other links work in WhatsApp, Files and Quick Look previews.
- **AKA-only names.** With the AKA pack enabled, exact names of AKA records that are not in this Catalogue of Life edition (for example *Aphyosemion ottogartneri*, also as `A. ottogartneri` after its genus) get the green AKA badge; the card says *AKA record, not in this Catalogue of Life edition*.
- **More hobby listings match:** strain markers such as `Poecilia (g) reticulata` (guppy) and `Poecilia (m) velifera` (molly), and common names joined to a genus with a hyphen (`Kribensis-Pelvicachromis pulcher`).
- **Exports match the page's layout.** Card lists (CSS grids and Bootstrap-style `.row > .col-*` lots) are captured with the page's own number of equal columns, and cards that fill their cell keep equal heights, in the PDF and the interactive HTML. The interactive HTML keeps a wide page's width on large screens and narrows card grids to two columns (one on small phones).
- **Orange review badges.** Names that need review show an orange **Review ?** badge the size of CoL and AKA badges (with a code: **ELO · Review ?**), on webpages, in the PDF reader and in exports. Subtle badges show an orange **?**.
- **Keep on as I browse.** A side-panel switch keeps highlighting on when you follow links, in the same tab or a new one, on any site, using your All fish / AKA only choice. Chrome asks once for access to all sites. Choosing **Off** on a page stops it for that tab; tabs you open yourself are not affected.
- **Side panel polish:** sort and CSV dropdowns and the match filter now share the Taxon filter's style.
- **Abbreviated species lists on Wikispecies-style pages.** `N. albertinensis – N. rachovii …` now resolves when a subgenus list or a heading sits between the genus and the list: the page title and genera named earlier on the page are used when the nearest genus does not fit the initial, and subgenera and synonym genera count as their accepted genus.
- **Marketplace listings (AquaBid).** Titles cut off with an ellipsis or line clamp get their badge in front of the title, so it stays visible. Capitalised names with several candidates (`Nothobranchius Eggersi`), an initial with no genus on the page that fits exactly one fish (`F. gardneri p82`), and names in capitals (`NOTHOBRANCHIUS RACHOVII`) become orange review entries. Hidden text is not counted, and cards that load later are scanned.
- **Underline style** (like the AKA Species Linker): **Link style → Underline** shows names with a dotted underline in the badge colours instead of badges; hovering or clicking a name opens the card, which now has a **Copy link** button. Works on webpages, in the PDF reader (toolbar **Underline** switch) and in exports. The PDF reader switches a crowded page (dense show-result tables) to underlines automatically; **Show badges** on that page or **Underline crowded pages** in Options turns this off.
- **Open local PDF from the side panel.** **Open local PDF…** beside *Scan this page* opens a PDF saved on your computer straight in the PDF reader; the file stays on your computer.
- **Tidier side panel.** Settings, Help and About sit in a ⋮ menu next to the language picker; the counts are one line (*3 Species · 3 Mentions · 1 Higher-rank · 1 Review*); *Hide panel* and *Back to matches* are gone (use Chrome's close button and the tabs). Match cards keep *Show ‹ ›* top right, add **Copy link**, show the main reference as a pill and the others as text links, and drop the routine "Accepted name" line. **Export webpage…** is an outline button; the copy/download buttons and CSV options are inside **Export tools**.
- **Highlight new pages: Off / Follow my links / All sites** (Lookup & controls) replaces *Keep on as I browse* and *Auto-scan all websites*; the current-site card is the per-site override and now holds *Clear page badges*. Quick Lookup is always available. Matching options live on the Settings page.
- **Crowded lists are underlined automatically.** With badge style, a dense list (such as a Wikispecies species overview) uses underlines instead of a wall of badges; the side panel says so and offers **Show badges**. *Underline crowded lists and pages* in Lookup & controls turns this off.
- **Hover card:** opens after a short pause, stays open while you move the pointer into it, and is light when the computer is in dark mode (dark otherwise), for strong contrast either way.
- **Match list, second pass.** *Filter matches…* and the sort sit on one row that stays on screen while you scroll, with a compact Highlight control. **Show** tints the card and shows which occurrence you are on (*2/2 ‹ ›*); the mention count sits with the habitat and Red List pills; a ⧉ menu copies the main link or **all links** (one per line; also in the hover card). The Taxonomy view uses thin guide lines and folds single-branch chains into one row (*Aplocheilidae › Aplocheilus*). The Review tab keeps the page totals on the pack buttons.
- **Taxon filter:** one **Taxonomic group** box that suggests as you type, and **Emphasize | Show only**.
- **Site card:** counts matches (*13 matches · 10 underlined*) instead of visible badges, and reads *Extension page* where scanning is not possible. Quick Lookup works there too.
- **Badge placement fix** for pages whose markup wraps text in an `<a>` without a link (for example the AKA Killie Code List): badges stay beside each name.



## What's new in 0.11.3 — optional static downloads

- Reference packs can be imported locally or downloaded from a user-entered approved HTTPS manifest URL. First installation is reviewed and starts disabled; no source is configured by default.
- Strict size, checksum, compatible CoL release, data schema, publisher and same-origin path validation. Downloads contain only declarative JSON; no remote code.
- Optional scheduling permission only when automatic updates are explicitly enabled. Enabled subscribed packs check small manifests about every 30 days with jitter; unchanged releases do not download again. Offline/failed checks preserve valid data and retry later.
- Existing packs and preferences survive database migration and reviewed updates. Pause, disconnect, remove or restore one previous version. Automatic updates wait for manual review when the source identity or license changes.
- The publishing helper and two synthetic demo releases are provided separately from the runtime. Cloudflare has not been configured; no public KMI redistribution or host changes have occurred.

See [REMOTE_PACKS.md](REMOTE_PACKS.md) for exact configuration, manifest schema and synthetic deployment tests.

## What's new in 0.11.2.1 — exact AKA destination and green badges

- AKA primary links have a dark-green badge with white lettering; CoL remains blue, higher ranks purple and unresolved reviews amber. The green style follows the destination, not taxonomic status. Hover, sidebars and exports use the same distinction.
- An exact as-written AKA name can now disambiguate several KMI records that share an accepted CoL ID. A confirmed full genus expansion, unique documented pack synonym or reader-verified combination can also resolve a destination. Only unresolved or incompatible mappings fall back to CoL. The underlying taxonomic identity remains unchanged.
- Each mention retains its own provider target in the web/PDF viewer and linked PDF. Grouped summary/CSV rows use CoL if their mentions resolve to different provider records; all provider links remain available. The auction preset preserves separately resolved names.
- Local data and permissions are unchanged. The existing private KMI JSON remains compatible and is not packaged.

## What's new in 0.11.2 — preferred reference provider

- The toolbar icon retains the original killifish artwork; a gold ring indicates any compatible enabled pack. Numeric toolbar overlays have been removed. Match counts remain in the side panel.
- In **Lookup & controls → Reference packs**, choose **Use as primary reference** for an enabled pack. The reviewed local AKA pack offers a checked, reversible preference at activation. Existing enabled packs retain CoL until the user chooses a provider. Disable/remove or select CoL to restore canonical destinations.
- Exact, unambiguous provider crosswalks can promote **AKA ↗** (or **Pack ↗** for generic providers) in webpage/PDF badges, hover cards, Quick Lookup, sidebar and linked exports. CoL remains the taxonomic authority and is retained as an independent reference. Several provider records sharing a CoL ID remain secondary candidates; no new species names are guessed.
- Select a scientific name and choose **Look up selected scientific name** in Chrome's context menu to open the side panel's search. The selected text is a short-lived local session handoff, not an external request. Availability in Chrome's built-in PDF viewer depends on Chrome's selection context menu.
- **Copy publication list** uses accepted scientific names with italics in rich text and verified authorship only if present in the dataset. **Copy auction list** uses the preferred unambiguous community name; no population code is inferred. Source-specific codes remain exact opt-in Quick Lookup queries.
- PDF export can choose preferred reference, CoL, or an active provider. CSV retains canonical taxon IDs and URLs, with independent provider, pack version, community name, mapping and primary destination columns. A compact citation control accompanies the source footer.
- This is a local-only release. The separate KMI review JSON is not bundled, and no public dataset publication, network permissions, or background downloads have been added.

## What's new in 0.11.1 — extended reference records and local AKA review

- Backward-compatible schema v2 supports provider-only records, shared CoL crosswalks and independently opt-in exact historical-name, uppercase three-letter species-code and full collection-code lookup. Schema v1 packs continue to work.
- A separately imported local AKA review pack can link verified CoL taxa to their source AKA species profile paths, while preserving provider-only names and multiple mapped KMI records separately. Shared codes show every candidate with pagination. No code is inferred from a prefix or ambiguous name. The CoL matcher is unchanged; codes are explicit Quick Lookup queries, not passive webpage or PDF annotations.
- The manager shows mapping, historical-name and code counts; empty code columns are disabled. All optional code switches start off. A separate synthetic code sample lets users test `DAX` and `DEMO 26-1` with two candidates each without using AKA data.
- The offline source-tool converter `tools/build-aka-local-pack.mjs` accepts a reviewed AKA fallback lexicon plus an optional separately authorized code list. Real KMI data is **not included in the Chrome or source archive**. A private local review JSON is delivered separately, based on the supplied AKA Species Linker 1.1.0 reviewed snapshot; it has no public redistribution grant. The snapshot IDs are not verified permanent WordPress species IDs.
- No new permissions, downloads, cloud hosting, AKA-primary links, gold toolbar state or passive matching. Preferred-reference destinations and the larger demo usability work remain planned for v0.11.2.

See REFERENCE_PACKS.md for schema v2, exact code lookup and the local conversion workflow.

## What's new in 0.11.0 — local reference packs

- **Settings → Optional data packs**, or **Lookup & controls → Reference packs**: load a sample pack or choose a local JSON file, review attribution, license, origin, release and count, install disabled, then explicitly enable. Disable preserves the local dataset; Remove requires confirmation.
- The sample is three confirmed Catalogue of Life species with synthetic DEMO identifiers. It is not an AKA/KMI export, and it links to existing CoL species pages solely to illustrate the optional-reference workflow.
- Strict schema validation checks one-to-one confirmed CoL species ID plus exact accepted name against the bundled release/dataset, count, limits, required attribution and public HTTPS reference origin. Unknown fields are rejected; no arbitrary scripts, patterns, images, private locality coordinates, or extra record metadata. Import requires explicit review; supplied provider URLs are not independently checked over the network.
- Validated packs are kept in a separate IndexedDB database. Metadata and payload are committed atomically; disabled payloads are not loaded for lookup. CoL records and passive scanning are unchanged. No new permissions or network endpoints.
- Active packs add secondary references in Quick Lookup and webpage/PDF match cards. Exact pack record ID or exact community name (when different from CoL) appears in a separate Quick Lookup section; it is not a passive alias or fuzzy correction. Core CoL remains primary.
- The match list provides All fishes / enabled pack pills with distinct confirmed species counts. Filters intersect current scope, rank/group and search. Copy list and list exports respect pack selection; CSV adds separate pack fields only when packs are enabled. Full-document annotations and primary URLs remain CoL; return to All fishes for webpage PDF capture.
- Stale active-tab results are cleared promptly. Nine UI languages and the offline help remain supported. Local demo integration is the first milestone; real authorized AKA data, codes, preferred reference destinations, gold-ring icon, new context-menu lookup, publication/auction copy presets and remote distribution remain future milestones.

For the exact import format, see REFERENCE_PACKS.md. Test the sample by choosing **Load sample pack → Install pack (disabled) → Enable pack**, then searching for `Aphyosemion australe` or `DEMO-001`. To test pack filtering, scan a page/PDF containing both that name and another fish.

## What's new in 0.10.2

- New original stylized *Nothobranchius rachovii* icon: orange-red and turquoise markings, white outline, and a midnight-navy rounded square. The 16, 32, 48, and 128 px PNGs have transparent corners; the 16 px variant is mildly sharpened. All extension-owned brand headers and tab favicons use the same identity.
- Icon-only maintenance release. No change to taxonomy, matching, permissions, PDF processing or offline/online behavior. Optional data packs remain planned for v0.11.

## What's new in 0.10.1

- The toolbar icon opens the native side panel by default. The **Matches** view follows the current tab; **Scan this page** is prominent, and **Lookup & controls** includes the original Quick Lookup, display, site permissions, PDF and export controls. Pin the toolbar icon and use Chrome's native close button. Settings → Toolbar click → Compact popup restores the previous behavior. The compact popup has an obvious Open side panel button. Chrome requires a user gesture to open the side panel; the extension does not force it open on page loads.
- The bundled taxonomic index and local PDF viewer, lookups, exports, languages and help are available offline. An unresolved CoL ID gives a localized offline, retry, or no-match status. Cached verified IDs remain available; remote lookups time out after 4.5 seconds and never guess a taxon ID. Opening external sites and web PDFs still requires connectivity.
- Added exact dependency versions from the pdf-lib release lock, original transitive licenses, machine-readable software inventory and SHA-256, and an iNaturalist archive citation. Exact compiled package/codec comparison remains a documented public-release gate.
- Reproducible source and production package builder; store package excludes development tools, source material and tests but retains attribution and licenses. The local fish index has not changed. No external repository or store submission was made.

## What's new in 0.10.0

- Nine local UI languages: English (default), Spanish, French, German, Brazilian and European Portuguese, Simplified and Traditional Chinese, and Russian. The header globe selector updates extension-owned UI and Help without restarting Chrome. An optional browser-language setting maps to supported regional locales.
- Settings / Help / About includes a searchable offline guide, source citations, actual index coverage, license texts and privacy details. The original scientific names, identifiers, IUCN codes and publication text remain unchanged.
- Localized Chrome metadata is separate from the in-app preference. Chrome itself chooses manifest metadata language.
- Browser-printed webpage research PDFs use localized reference labels. Native annotated PDF reference margins use localized text; for Chinese and Russian glyphs the local reader renders reference text as high-resolution images to preserve Unicode and clickable links. The source PDF remains native. CSV keeps stable English schema and data values for interoperability; linked tables and visual exports localize presentation labels.
- DATA_SOURCES.json records exact data release coverage, transformations and SHA-256. THIRD_PARTY_NOTICES.md retains the bundled upstream license texts, with an explicit remaining transitive-notice verification item before public release. At v0.10 the original extension code was designated Apache-2.0; v0.11.8 designates MIT for original code only. Dataset licenses and software notices remain separate.
- Localized draft store descriptions and permission rationale are included in store/. No publication, repository push or Zenodo DOI has been performed.

For development, edit src/i18n/phrases.tsv, regenerate dictionaries using tools/build_locales.py, and keep the separate locale JSON files reviewed. After taxonomy rebuilds run python3 tools/generate_provenance.py to update DATA_SOURCES.json. See CONTRIBUTING.md and PRIVACY.md.

## What's new in 0.9.0

- Webpage sidebar: flat species and reference cards, visible-section or entire-page views, pinning, sorting and occurrence navigation; CoL remains primary with available GBIF, FishBase, iNaturalist and IUCN references.
- Webpage PDF capture: open **Export tools → Webpage PDF**, choose the loaded page, visible section or selection, and use **Full-color webpage style** (default) or **Clean research layout**. Full color retains safe presentation styles, card/grid layout, colors and available loaded images. The optional reference sidebar includes counts, original spellings and match explanations, with overflow references in continuation sheets. Preview and select **Print / Save as PDF**; choose Save as PDF in Chrome, enable background graphics if necessary and disable browser headers/footers. The capture is static and approximate, not an exact screenshot: inaccessible cross-origin images, unloaded content, active controls, navigation, source stylesheets and scripts are omitted. Review before sharing, especially private pages. No webpage contents are sent to a remote conversion service.
- PDF OCR: selectable transparent text, visible overlay, text-only mode, literal text search, copy and session-only highlights. Existing embedded OCR is used; fresh OCR is not bundled. Noisy candidate names are review-only; manually confirm an exact accepted species to correct a selected occurrence in the current document session.
- Curated Chromaphyosemion combinations (including Chrom. bitaeniatum) resolve to the corresponding accepted CoL records; conflicting combinations stay in review.
- Large PDF rendering, matching and OCR selection are separate, so large documents need not rasterize all pages simultaneously.

## Install

1. Unzip the release to a folder on your computer.
2. Open `chrome://extensions` in Chrome and enable Developer mode.
3. Choose **Load unpacked** and select the folder containing `manifest.json`.
4. Pin **Fish Taxonomy Highlighter** to the Chrome toolbar.

The extension requires Chrome 125 or newer and is an unpacked development release.

## Upgrade

If the existing unpacked extension points to the updated source folder, use the Reload button on its card in `chrome://extensions`, then refresh any open webpages. For the ZIP release, extract the new folder and select it with Load unpacked. Accept Chrome's updated permission prompt if shown.

## Use

- Select **Scan this page** for a manual scan. By default, confirmed scientific names receive small **CoL ↗** link badges when a verified ID is available, or **CoL ?** lookup buttons otherwise. The original text and existing hyperlinks are preserved. Hover or focus a badge for the accepted name, name as written, classification, and available Catalogue of Life, GBIF, FishBase, iNaturalist and IUCN references. Environment and Red List category are displayed when available.
- Choose **Highlight new pages → All sites** in **Controls** (or the compact popup). Chrome requests permission once for automatic scanning. Future HTTP(S) pages scan on load, including existing tabs when activated. **Pause on site** and **Resume on site** exclude or restore individual websites. With global mode off, individual sites can still be enabled manually.
- Use **Controls → Badge / Subtle**, **Every mention / First per page**, and standalone higher-rank badge controls to adjust visual density. These controls affect displayed badges, while the summary retains all mentions.
- Open **Taxon filter** in the taxonomy summary. Choose an order, family, genus, Environment or IUCN conservation status from the local index (search by name), then **Show only this group** or **Emphasize this group**. Show-only filters badges, counts, CSV, species lists, and linked PDF export. Emphasis keeps other badges and adds amber highlights to the selected group. One filter can be active at a time and persists across webpages and PDFs until cleared. Use IUCN conservation status → Threatened (VU / EN / CR) or Environment → Freshwater. Missing categories and environments are unknown, not inferred. Environment filters include species with multiple environments, e.g. freshwater and marine. Ambiguous/provisional mentions are not assigned conservation or environment filters.
- Expand a taxonomic group or click **Highlight** to jump to and temporarily emphasize its mentions. **Clear focus** removes the temporary emphasis independently of the persistent filter.
- Copy the deduplicated species list or download a CSV of the selected results.

### Web badge compatibility

Badges explicitly reset their own transform, writing mode and direction. When a host page uses a reflected or rotated ancestor, the scanner places a badge outside a small unsafe inline wrapper if possible, preserving any existing links. In larger transformed containers where an upright inline badge cannot safely be placed, the scientific-name occurrence remains available in the summary and Quick Lookup. The popup reports these as summary-only rather than missing badges. The scanner reassesses affected annotations when their ancestor's class/style changes or the page is rescanned; arbitrary animation and stylesheet-only changes are not continuously monitored.

Displayed URLs, email addresses, URL breadcrumbs and semantic navigation paths are excluded from matching. Scientific names in ordinary result titles, links and snippets remain eligible. Geographic phrases including Sierra Leone and Niger River are not interpreted as fish names, even in an ichthyological paragraph. Standalone ambiguous words (Mars, Morocco, Niger, Sierra) require explicit taxonomic wording such as "genus Sierra". Full scientific names and the explicit Quick Lookup continue to use the catalogue index. All source text and hyperlinks remain unchanged.

### Quick Lookup

**Lookup** is always available in its own side-panel tab or in the compact popup. The lookup index initializes only when needed; using Lookup does not start or stop webpage/PDF scanning, alter scan permissions, or change badge settings.

- Enter at least three characters. Search all fish lineages, accepted species, genus, family and order names, documented synonyms, and reviewed spelling variants. Exact accepted names take priority over literal synonyms and partial names. Individual species epithets and genus initials plus epithets are supported.
- The index is created lazily in the lookup view from the same bundled taxonomy, only when a search is needed. It is not built or kept in the service worker. No search requests or selected text are sent to external services. The source dataset has not changed in this release.
- Diacritics and ligatures are folded in search keys; expanded umlaut spellings such as joergenscheeli and jorgenscheeli also match. The original catalogue spelling is shown. Normalized matches are labeled. Multiple exact concepts remain visible, including former genera split among several current genera.
- If no stronger name matches the query and active lookup filters, Latin ending suggestions and then bounded Damerau-Levenshtein spelling suggestions are tried. Fuzzy checks operate on individual name tokens, with no edits below five characters, one edit for lengths five to seven, and two edits for longer tokens with a matching first character. Suggestions are labeled separately from documented synonyms and do not modify the taxonomy or the passive matcher.
- Optional **Filter** controls select freshwater, brackish or marine environments, rank, and threatened species (VU, EN and CR). These lookup-only filters do not alter the document filter. Unknown source attributes are excluded when a specific environment or status is required.
- Exact higher-rank results offer **Browse species** and **Filter document**. Browsing species is local to Quick Lookup. Filter document explicitly applies the existing persistent show-only taxon filter, shared by webpage and PDF scans.
- Result cards expose the accepted name, matched synonym or spelling, rank, lineage, known environment and IUCN category, and available source-reference pills. CoL remains primary. Copy name writes the accepted scientific name; Copy linked name writes rich text with the verified CoL link and a plain-text fallback. Shift-click Copy linked name or click Markdown for a Markdown link. Missing CoL IDs do not produce guessed links.
- The default shortcut is **Alt+Shift+F** (Option+Shift+F on Mac), configurable at chrome://extensions/shortcuts. It opens the preferred toolbar view (side panel by default). In the compact popup, when Quick Lookup is enabled, its input is focused; in the panel select Lookup. A short (up to 60 characters), single-line selection from the active webpage is used as a prefilled, selected query. If access is unavailable or the selection is unsuitable, start with an empty search. No form autocomplete is injected. Up/down selects results, Enter focuses the selected card, and Escape clears the input; normal copy shortcuts are unchanged.
- If a webpage or the extension's PDF viewer already has confirmed matches, the result cards display presence/count and boost matching taxa within each ranking tier. Find on page / Find in PDF and Previous / Next move through visible occurrences. Higher-rank counts include their matched descendants. Existing show-only filters are respected; hidden mentions are identified rather than jumping outside the filter. Native browser PDFs require the extension viewer for scanned-match navigation.

Search results are paginated in groups of 24; spelling suggestions are capped at 24, ending suggestions at 48. The popup has a bounded results scrolling area. Typing does not trigger another webpage scan or change the page text. Browser-specific shortcut availability and clipboard behavior depend on Chrome and other installed extensions.

### PDF viewer

Open a local PDF or direct HTTP(S) PDF URL. The viewer includes fit-to-width, zoom, page navigation, bookmarks (when present), per-page link counts, and interactive badge previews. **Current page** references follow the visible PDF page by default. Pin a page to keep its references while reading another page, or choose **Entire document** (By page, A–Z, Taxonomy) or **Review**. The panel starts on the left and can be moved to the right or hidden. Jump to a specific occurrence and cycle through repeated mentions. Filters and search apply within the selected view.

**Large PDFs:** Display rendering and taxonomy scanning have independent statuses. The first page is rendered before the full-document scan. **Options → Large document mode** defaults to Automatic for documents with more than 150 pages; On and Off override it. Large mode limits rendering to one concurrent render, two cached canvases, a 2.5-million-pixel canvas budget and at most 1× device-pixel density. Standard mode permits two concurrent renders, three cached canvases and six million pixels per page. Zoom and rendering resolution are independent, so a 250% page remains readable without allocating a full high-DPI bitmap. Scroll, zoom or reopen cancels superseded work; distant page jumps are immediate. Offscreen canvases are released. Large documents discard accumulated text geometry and re-extract it if matching settings change.

**Scanned JPEG 2000 PDFs:** Chrome's extension policy now permits the locally bundled PDF.js WebAssembly JPEG 2000 decoder. No remote scripts or JavaScript eval are enabled. This resolves the missing image layers reproduced in the 548-page British Museum freshwater fish catalogue. Suspected all-white image pages are checked for missing decoded image layers; failed renders retry at lower resolution and show a visible failure message rather than a false Ready status. Genuinely blank scanned pages can display a non-blocking warning. Use **Options → Reload visible page** to retry without reopening or rescanning the document. Taxonomy scanning and exports remain available independently of the render status.

**Download PDF** opens export options:

- **Linked PDF** preserves the original page layout and includes clickable, highlighted verified CoL matches (default). Existing matching CoL URI annotations are not duplicated.
- **Research PDF** adds an optional printed reference panel at the left of each selected page. It can include the original names, match explanations, family, habitat, Red List category, review candidates, and selected available CoL, GBIF, FishBase, iNaturalist and IUCN hyperlinks. Source-page text and images remain native, and the panel widens the page rather than covering them. Overflow goes to linked continuation sheets at the end; the source and continuation panels show the source-page totals of distinct accepted taxa, confirmed mentions, review entries and review mentions, plus the reference range and continuation sheet numbering. Each More references link includes the number of entries remaining (including any continued entry). Counts reflect selected export filters, never the number of external site links. Whole reference entries stay together where possible; exceptionally long entries can continue across sheets without inflating the totals.
- Choose all pages, current page, or a range, species only, and whether to include inline CoL annotations. Exports respect the active show-only taxon filter. Review entries are not converted into confirmed linked taxa.
- Previously generated research panels are marked so another export does not duplicate them. To change the panel's options, start with the original PDF. Existing third-party annotations are preserved. Page ranges may leave links to excluded original pages unavailable, and source objects may still contribute to output size. Enlarged pages are normalized for readers that mishandle negative box origins; coordinate-specific original internal destinations may be offset. Unicode unsupported by the standard PDF font is folded in the printed panel only; the viewer/CSV retain original spelling.

The source PDF is never overwritten. **Original PDF** shows the original document in the native browser viewer. The panel's **Download CSV** and **Copy CSV** use the selected scope and search, with unique taxa or individual mentions and optional review. CSV names include the document basename and current page when appropriate, e.g. `Studies-of-fish-taxonomy-page-16.csv`. Rows include PDF page(s), original and inferred names, accepted name, classification, match explanation, traits, and separate available reference URL columns. Review rows identify possible taxa without claiming verified links.

### One-click web PDF opening

On a web URL ending in `.pdf` (query strings and fragments are supported), the popup displays **Open this PDF**. The same click requests optional site access if necessary and opens the viewer; the document downloads and starts scanning automatically once access is granted. No extra Open click is required for an already authorized site. If permission is declined, open a downloaded local copy or try again. The URL form remains available for PDF endpoints without a .pdf suffix. The viewer never automatically grants new permissions; web PDF fetches omit credentials and reject redirects, so authenticated/redirected PDFs may need a local copy.

**Automatically open web PDFs on allowed sites** is optional and off by default. It replaces a native PDF tab with the extension viewer only on a recognized PDF URL with existing site access, and respects paused sites. The Original PDF button opens the unmodified bytes in a native browser tab.

The toolbar shows the filename, page total, and scan status. The **Options** menu controls matching and badge density, and changing matching settings recalculates the current PDF without reopening it. Print prepares the unmodified page canvases and uses the browser's print dialog (large documents are opened in the original PDF viewer to avoid excessive memory usage). The current-page summary has Copy list, Copy CSV, and Download CSV. Inline PDF annotations continue to point to verified accepted CoL IDs.

### Historical PDF matching

In PDF **Options**, select Strict (explicit scientific names), Historical (default), or OCR-assisted. Historical mode recognizes tightly scoped genus-led lists, including parenthetical or colon-delimited lists and comma-separated species epithets, and repeated bare epithets after a confirmed binomial in the same bounded text scope. The author's historical genus is retained even when the accepted species has transferred to another genus. Tentative wording is retained in the match explanation. The contextual matching switch can disable these inferences; the quoted-name setting still applies.

OCR-assisted mode adds bounded candidate suggestions in explicit taxonomic context; these remain **Review**, not accepted matches or exported species links. It does not perform image OCR, guess globally from a bare epithet, or silently rewrite names. The PDF viewer's default mode does not enable general fuzzy correction of webpages. Exact uppercase taxonomic headings are also supported.

**Chrom.** is explicitly scoped to Chromaphyosemion. Existing documented combinations resolve to their accepted taxa. The separately reviewed combination Chromaphyosemion volcanum (including Chrom. volcanum) resolves to Aphyosemion volcanum (CoL FLDX); an ambiguous combination remains review rather than being assigned arbitrarily. This applies to webpage/PDF matching and Quick Lookup without enlarging or replacing the bundled CoL dataset.

### Parenthesized subgenera and historical combinations

The matcher recognizes genus (subgenus) species as a single scientific expression, including abbreviated genera, whitespace across PDF lines, outer parentheses around binomials and an explicitly repeated subspecies epithet (resolved at the supported species rank). It checks both parent and subgenus combinations against the local taxonomy and requires compatible family evidence; conflicting resolutions or Latin gender-ending variations without an indexed synonym remain review candidates. An unresolved subgenus does not seed a misleading ordinary bare-epithet match. Parenthesized authorship and genus-led species lists retain their existing behavior. The same rules are used by webpage and PDF scans and Quick Lookup.

Abbreviated and uncertain subgenera are also recognized: `Aphyosemion (Scr.) bertholdi`, `Epiplatys (Ep.?) ansorgii`, `Aphyosemion (Mes?.) hanneloreae`, `A. (Arch.) guineense`. An abbreviation resolves from the bundled taxonomy, never from a hand-written list: to the parent genus when it is the parent's own prefix (`(A.)` under *Aphyosemion*), otherwise to the one genus of the same family with that prefix (`Scr.` → *Scriptaphyosemion*, `Arch.` → *Archiaphyosemion*). An abbreviation that is not a genus in the Catalogue of Life (for example `Mes.`, `Zono.`) is ignored and genus + epithet is matched. More than one resulting taxon becomes a review candidate.

Hobby spellings: a genus abbreviation of any length is accepted when it is the start of a known genus and resolves as above (`Epiplat.fasciolatus`, `Fundulop. mamfensis`). When an exact name is not found, a single resulting species from a one-letter slip within the genus, a Latin gender ending (including a synonym under another genus whose accepted name is in the written genus), or a misspelled genus that carries the same epithet is offered for review, never silently accepted. A capitalised epithet (`Geophagus Altifrons`) is accepted only when the lower-case species exists.

Code-list rows separated by `/` or `|`, such as `BER / Aphyosemion / (Scr.) / bertholdi`, are read as one name, but only on short lines, so slashes in ordinary prose keep their usual meaning.

The historical combination Gambusia bimaculata, cited in Hubbs, *Studies of the fishes of the order Cyprinodontes*, in the synonymy under Pseudoxiphophorus bimaculatus, is a separately reviewed alternative combination (not a new CoL row). Gambusia (Pseudoxiphophorus) bimaculata and G. (Pseudoxiphophorus) bimaculata resolve to the accepted Pseudoxiphophorus bimaculatus, CoL 4PF3B. Reference: [ETYFish Project, Cyprinodontiformes part 4, Poeciliidae](https://etyfish.org/wp-content/uploads/2025/12/ETYFish_Cyprinodontiformes4.pdf), Priapichthys annectens entry. The original expression is retained in badges, review/export notes and CSV.

### Journal layout and PDF annotations

The viewer normalizes text positions using the PDF.js viewport and CropBox/rotation, detects two-column reading regions and spanning headings, and scans distinct columns without carrying genus context across the gutter. Recognized scientific names split by a discretionary or hard line-break hyphen are rejoined only if supported by the local matching index; legitimate taxonomic hyphens remain intact. Original spelling and both source fragments are retained for hover cards and linked PDF annotations. Text-layer extraction is heuristic for unusual multi-column layouts, rotated marginal notes, tables and OCR errors; no new OCR is bundled.

### Researcher and webmaster exports

Expand **Export tools** in the toolbar popup, webpage taxonomy summary or PDF matches panel. Select the source, format and name preference; choose deduplication and optional classification, environment, conservation and other reference links for species tables. **Copy export** writes the selected format to your clipboard; **Download** saves a file. Supported formats:

- Rich text (linked): paste formatted species lists or selections into a compatible document or visual editor.
- Clean HTML: semantic formatting and safe links, with extension data attributes, generated badges, scripts and page styles removed.
- Markdown: linked text and GitHub-flavored species tables; selected HTML tables become Markdown tables, with complex spans flattened.
- Plain text or CSV: portable lists and spreadsheet imports; CSV protects formula-like literal text.

On a webpage, select readable text and use the right-click **Copy linked selection** commands (rich text, clean HTML or Markdown), or **Copy species table — Markdown**. They run using local matching, preserve existing authored hyperlinks and never change the webpage itself. The popup additionally offers selected text and species in selection. CoL is the primary added taxon link; references are optional. Keep original names by default, or explicitly use accepted names in exported text. Species tables contain confirmed matches only, respect active show-only filters and the summary search where applied, and include catalogue attribution. Credit and page numbers are retained in table exports. Native Chrome PDF selections are not available to the extension; use the extension PDF matches panel.

### Webpage research PDF

In the side panel's match list, select **Export webpage…**. The export page opens with a preview of the source tab, which refreshes whenever you change **Content** (entire page, visible section or selected text), **Layout** (full-colour webpage or clean research layout), **Names**, reference providers or checkboxes. With **References on each page**, the preview is laid out as A4 pages and each page ends with one-line references for the taxa on that page. **Name badges** and **Linked names** follow your preferred reference (AKA when chosen). **Available images** is on by default. Long documents show an estimated page count. Then use **Print / Save as PDF**; turn off Chrome's headers and footers for a clean document.

### Interactive HTML

**Download interactive HTML** (beside Print / Save as PDF) saves the same capture as a single `.html` file that opens in any browser without the extension. Badges keep their colours and links; hovering or focusing a badge, or tapping it on a phone or tablet, opens a card like the live page's with the accepted name, name as written, classification, habitat, IUCN status, match notes and every selected reference link (the second tap on a badge follows its link; on touch screens the card's links open in the same tab). Once the pointer is on a card it stays open while you move or scroll; click elsewhere or press Escape to close it. The species index starts collapsed. A species index at the top jumps to each species' first mention. The file contains the sanitized capture, the reference data for its matches as embedded JSON, and one small script for the cards; nothing from the source page's scripts, forms or styles. Images that could be read are stored in the file; others are linked and need an internet connection. If a viewer does not run scripts (for example some in-app file previews), the page still works as a static document: badges are ordinary links and the index still jumps to each mention. To share with mobile users, sending the file works best on Android (open it in Chrome); on iPhone, in-app previews may not run the card script, so opening the file in Safari or posting it to a web address gives the full experience.

### Three-letter species codes (AKA reference pack)

Hobbyist literature identifies killifish by three-letter codes from Jørgen Scheel's list (`BER` = *Aphyosemion (Scr.) bertholdi*, `CHR` = *A. christyi*). A locally imported AKA pack can carry these codes on its records; each code is mapped to the current Catalogue of Life name, so an outdated listing such as `GAR` = *Aphyosemion gardneri* leads to *Fundulopanchax gardneri*.

- **Off by default.** Switch **AKA codes** on in the side panel (above the Matches / Lookup / Controls tabs), in the PDF reader toolbar, or under Settings → Optional data packs → Three-letter species codes. The switch appears when the AKA pack is enabled and says so if the installed pack has no codes. Turning it on or off re-matches open webpages and PDFs.
- **Capitals only.** `BER` is a code; `Ber` and `ber` are not, in Quick Lookup and in documents.
- **Beside a name** (`BER / Aphyosemion (Scr.) bertholdi`, `BER = …`, `Scriptaphyosemion bertholdi (BER)`), a matching code is shown in the badge: **BER · AKA ↗**. A code that belongs to a different species is flagged **RAC? · CoL ↗** with an amber outline.
- **On its own** (Scheel's letters: "CHR/PET 1958", "CHR and COG resemble each other"), a code in capitals matches its species. Codes in all-caps headings, inside a matched name, or already counted beside a name are skipped. Because some codes are also ordinary abbreviations, keep the switch off for documents that do not use them.
- **Several species:** a code that fits more than one species (for example `ELO`, *Nothobranchius elongatus* / *N. sylvaticus*) shows **ELO ?**; the hover card lists each species with its links so you can choose.
- AKA records not yet linked to the Catalogue of Life (newer genera such as *Matilebias*) confirm a code by epithet.
- Codes are local review data. They are not bundled in the extension or source archives.

### Highlight: All fish, AKA only, Off

With the AKA pack enabled, the side panel's Highlighting switch becomes a three-way control. **All fish** marks every match. **AKA only** keeps badges only on species that have an AKA record or that an AKA code confirmed; it applies on webpages, in the PDF reader and in webpage exports, and opens the match list on the AKA pill. **Off** clears the current tab until you choose All fish or AKA only (it is not offered in the PDF reader). Highlight scope and AKA codes are independent. Without the AKA pack, Highlighting is a simple on/off switch for the current tab.

### Matching options

In the popup's Matching options or the PDF Options menu:

- **Scan quoted names and text** (default on): supports straight and curly quotation marks, quoted abbreviations and bare epithets. Off skips recognized quoted text and taxon fragments. Quotation pairing is local to the scanned paragraph or PDF page; unmatched/cross-page and irregular nested quotation marks remain best-effort.
- **Match species listed after a genus** (default on): resolves bare epithets only when the text establishes a compatible genus and list/quotation context. Explicit names and abbreviations remain enabled. Recognizes comma/conjunction/colon/parenthesis lists, adjacent webpage list items, and explicit genus headings carried through PDF pages. Multi-letter abbreviations use compatible genus context or an unambiguous indexed candidate. New explicit genera replace recent context; globally unscoped bare epithets are not guessed.

The match preserves the author's original wording and the inferred historical binomial and resolves through the same CoL accepted/synonym index. Examples: `Aphyosemion australe, bivittatum and cognatum`, `"A." petersi`, `"filamentosum"` in an Aphyosemion section, and `Roloffia (=Aphyosemion) geryi`. Qualified or conflicting historical combinations and provisional records appear under Review rather than confirmed counts. Infraspecific names without a reliable species-level interpretation are reviewed; the species index does not claim an exact subspecies identification.

Hover cards, summary cards, and CSVs expose the inferred genus, matching method, quote flag and accepted taxon. Every reference pill, including iNaturalist, is rebuilt from the canonical source IDs rather than trusting a cached list of URLs. An absent iNaturalist identifier is not guessed. The ray-finned records and their source crosswalks are preserved; this release adds the other major living fish lineages using the same CoL XR release.

Badge colors distinguish accepted names (blue), alternatives (muted blue), higher ranks (purple), review (amber), and filter emphasis (gold). A **Split** badge opens a preview of possible current genera.

## Taxonomic scope and matching

This release includes the complete Actinopterygii branch in the supplied CoL Extended Release TextTree, plus the Chondrichthyes, Dipnoi, Actinistia, Myxini and Petromyzonti branches of the matching ColDP export. These cover ray-finned fishes, sharks, rays, skates, chimaeras, lungfishes, coelacanths, hagfishes and lampreys. Scope expansion follows actual parent IDs, not order-name guesses. Tetrapods and unrelated organisms are excluded; extinct stem lineages outside these selected branches are not claimed as covered. Both freshwater and marine species are indexed. The supplementary ColDP release supplies environmental flags for many species, allowing freshwater filtering without excluding other fish from the index. The environment field is a source classification, not a prediction of occurrence.

The bundled index contains 52,389 taxon records, including provisional and extinct taxa, and 67,559 unique same-rank alternative-name mappings. It retains scientific names at order, family, genus and species ranks, with links from explicit same-rank synonyms and combinations to accepted taxa. Marked provisional entries and ambiguous name mappings are displayed for review and excluded from confirmed counts. A name that is accepted today and is also listed as a synonym of another species is matched to the accepted species, with a note naming the other one. Former genus synonyms with explicitly documented species combinations spanning multiple accepted genera are treated as uncertain, with candidate genera shown in the hover card and review list. Exact species synonym mappings remain independent. For example, standalone *Roloffia* lists the candidate genera from the supplied release, while *Roloffia geryi* resolves to *Scriptaphyosemion geryi* when supported by the indexed relationship. Common geographic or ordinary-name collisions such as Mars, Morocco, and Niger require nearby scientific context for standalone matching. Extinct taxa are marked with a dagger where the export indicates extinction. Molecular and unranked entries and infraspecific names are outside the matching index.

Distinct species are counted once per scan; total mentions count each confirmed occurrence in the text. Multiple spellings or alternative combinations of the same taxon are counted together. Standalone higher-rank mentions are shown independently. Scientific names are matched with their usual capitalization. Abbreviations such as *P. reticulata* require a preceding compatible genus in the same text block or PDF page. Qualified names such as *Poecilia cf. reticulata* are flagged for review.

### Additional fish lineages (v0.6.0)

| CoL lineage | Added taxa | Added species-rank records | Added synonym mappings |
| --- | ---: | ---: | ---: |
| Chondrichthyes | 2,638 | 1,897 | 3,490 |
| Dipnoi | 39 | 11 | 22 |
| Actinistia | 110 | 30 | 29 |
| Myxini | 106 | 96 | 91 |
| Petromyzonti | 81 | 54 | 180 |
| Total | 2,974 | 2,088 | 3,812 |

Counts include provisional/extinct records where catalogued. The extension still summarizes order, family, genus and species; standalone class/gigaclass/superclass names such as Dipnoi are not indexed as higher-rank badges. All seven previously missing examples (Potamotrygon motoro, P. leopoldi, Fluvitrygon oxyrhynchus, Protopterus annectens, P. dolloi, Lepidosiren paradoxa and Neoceratodus forsteri) have direct CoL, GBIF, FishBase and iNaturalist references and match the freshwater filter. Some source classifications differ between providers, so unmatched assessment IDs are not guessed.

### Historical spelling variants

The matcher distinguishes a curated spelling correction from a CoL synonym. In an established Aphyosemion context, A. spurelli resolves through Aphyosemion spurrelli (also Aphyosemion walkeri) to accepted Fundulopanchax walkeri. A. multicolour resolves through Aphyosemion multicolor to Aphyosemion bitaeniatum. The original text remains unchanged; hover and exports show the spelling and accepted name. Lowercase single-letter genus abbreviations require compatible genus context. Other narrowly suggested double-letter or color/colour variations are review candidates only; no general fuzzy autocorrection is performed.

The summary describes mentions in the scanned source; it does not establish that the species occur at a location or whether they were actually identified in a study.

## Source links

Catalogue of Life is the primary action; GBIF, FishBase, iNaturalist and IUCN are secondary reference pills in the webpage and PDF hover cards and taxonomy summary. All links apply to the accepted canonical taxon. Explicit historical statuses are displayed where the input provides them.

| Reference | Identifier and destination |
| --- | --- |
| CoL (primary) | `col_id` → `https://www.catalogueoflife.org/data/taxon/ID` |
| GBIF | `col_id` → `https://www.gbif.org/taxon/ID`; legacy numeric backbone key → `/species/NUMBER`; if no ID, clearly labeled taxon-name search |
| FishBase | Verified FishBase accepted binomial → `https://www.fishbase.ca/summary/Genus-species.html`; verified SpecCode takes precedence when supplied |
| iNaturalist | Numeric active taxon ID → `https://www.inaturalist.org/taxa/ID` |
| IUCN | Taxon and assessment IDs → `https://www.iucnredlist.org/species/TAXON/ASSESSMENT` |

FishBase's November 2026 ChecklistBank export uses WoRMS identifiers, not FishBase SpecCodes. This release retains matched FishBase names and generates the corresponding name-based URL, as opposed to guessing a numeric ID. The Canadian mirror is used for name links. A source-confirmed name is not a guarantee that the public mirror still has the page. Unmatched FishBase taxa have no FishBase link in this build. The shared URL helper can still use verified SpecCodes when supplied by a future licensed source.

GBIF XR web pages now use /taxon/ID (e.g. FL4M for Aphyosemion australe). The old checklistKey parameter is not needed for these web links; the matching API still uses the checklist key. Unknown CoL IDs produce an explicit lookup button, not a guessed URL. Only on click, the [GBIF v2 species matching API](https://techdocs.gbif.org/en/data-processing/taxonomy-interpretation) can supply a verified current XR ID (accepted name, rank and known classification), cached locally for 30 days. All other bundled references, environment flags and IUCN categories work offline without runtime lookups. The CSV includes source IDs, links, environment, Red List category, release, and join method.

### Actual enrichment coverage

| Data | Matched records |
| --- | ---: |
| Direct CoL IDs (all ranks) | 45,929 |
| Direct CoL IDs (species) | 38,008 |
| FishBase accepted binomials (species) | 32,233 |
| iNaturalist IDs (all ranks) | 40,424 |
| iNaturalist IDs (species) | 34,583 |
| IUCN global assessment links and categories (species) | 21,430 |
| Environment classification (species) | 36,938 |
| Freshwater among known environments (species) | 18,697 |
| VU, EN or CR in matched IUCN records | 3,259 |

Of the 52,389 catalogued records, 6,096 are provisional and excluded from source name joins. 45,929 of 46,293 non-provisional taxa (99.21%) have bundled CoL IDs. This is cross-reference coverage, not an estimate of the number of species alive or assessed worldwide. Synonym joins are marked in the record; matching is conservative and can't certify identical source taxon concepts. No assessment/category is inferred from an unmatched record.

The index keeps canonical name records and a sparse array of additional reference values keyed by record index. Aliases do not duplicate identifiers or URLs. The source archives are not distributed.

## Catalogue of Life attribution

**Taxonomic data source**

Bánki, O., Roskov, Y., Döring, M., et al. (2026). *Catalogue of Life, 2026-10-16 XR (Extended Release)*, issued 16 October 2026. Catalogue of Life, ChecklistBank dataset 316691. DOI: [10.48580/dgzlf](https://doi.org/10.48580/dgzlf).

- [Source release on ChecklistBank](https://www.checklistbank.org/dataset/316691)
- [Catalogue of Life](https://www.catalogueoflife.org/)
- [Source export archive](https://download.checklistbank.org/col/monthly/2026-10-16_xr_txtree.zip)
- License: [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/).

The application adapts the release by extracting the Actinopterygii subtree and adding the selected non-ray-finned fish branches, normalizing names, indexing same-rank synonym relationships, collapsing intermediate ranks and adding verified source URLs. The bundled data are a derived subset of the Catalogue of Life release. The release creator names are bundled in `data/source-creators.txt`. Refer to the release's citation and contributor metadata for source-level datasets and full credits.

The data license applies to the derived taxonomic index and the source creator list. Catalogue of Life does not sponsor or endorse this extension. GBIF links point to GBIF's own pages. No GBIF occurrence dataset is bundled.

### PDF libraries

- PDF.js, version 6.5.438 (legacy): Apache License 2.0; see `vendor/pdfjs/LICENSE`. [Project](https://mozilla.github.io/pdf.js/)
- pdf-lib: MIT License; see `vendor/pdf-lib/LICENSE.md`. [Project](https://pdf-lib.js.org/)

## Supplemental source attribution and release provenance

- **IUCN (2026). The IUCN Red List of Threatened Species. Version 2026-1.** Published via GBIF, DOI [10.15468/0qnb58](https://doi.org/10.15468/0qnb58), dataset published 2026-07-28, licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The extension joins the checklist to the CoL index and retains taxon and assessment IDs and global categories, not assessment text, regional statuses, distributions or maps. IUCN's separate API is not used. Assessment dates may precede the snapshot date.
- **FishBase**, ChecklistBank source [1010](https://www.checklistbank.org/dataset/1010), version 2026-11-01, DOI [10.48580/d37v](https://doi.org/10.48580/d37v), CC BY 4.0 per source metadata. Only accepted name cross-references are retained; exact names are represented by a compact marker and differences by the source binomial. FishBase and WoRMS identifiers are not interchangeable.
- **iNaturalist Taxonomy Darwin Core Archive**, snapshot 2026-11-01 ([developers / data downloads](https://www.inaturalist.org/pages/developers)). Archived EML intellectual-rights statement describes taxonomic information as factual; the derived index stores only numeric taxon identifiers matched to fish names, not observations, photos, user data, descriptions or common names. Attribution is provided; no claim is made that the whole archive carries a CC BY license.

The extension is independent; external data providers do not endorse it. Source versions and matching counts are included in machine-readable fields in `data/fish.json`.

## Rebuild the taxonomic index

Source downloads (build time only; keep outside the unpacked extension folder):

| Source | URL |
| --- | --- |
| CoL TextTree | https://download.checklistbank.org/col/monthly/2026-10-16_xr_txtree.zip |
| CoL ColDP | https://download.checklistbank.org/col/monthly/2026-10-16_xr_coldp.zip |
| iNaturalist monthly taxonomy (DwCA) | https://www.inaturalist.org/taxa/inaturalist-taxonomy.dwca.zip |
| GBIF-hosted IUCN checklist (DwCA, CC BY 4.0) | https://hosted-datasets.gbif.org/datasets/iucn/iucn-latest.zip |
| FishBase accepted-name tree | https://api.checklistbank.org/dataset/1010/export?format=ColDP |
| FishBase source metadata | https://api.checklistbank.org/dataset/1010 |

The FishBase tree endpoint returns JSON, not a ColDP archive. Save the actual response as `fishbase-export.json` and its metadata as `fishbase-metadata.json`. Verify source dates and licenses when refreshing. The full CoL ColDP archive is about 1.39 GB; the Python build streams its NameUsage table and does not unpack the multi-GB release. No third-party Python packages or database server are required.

From the extension folder, run:

```sh
python3 tools/build_index.py /path/to/2026-10-16_xr_txtree.zip \
  --verified tools/verified_links.csv
python3 tools/enrich_index.py \
  --coldp /path/to/2026-10-16_xr_coldp.zip \
  --inat /path/to/inaturalist-taxonomy.dwca.zip \
  --iucn /path/to/iucn-latest.zip \
  --fishbase-tree /path/to/fishbase-export.json \
  --fishbase-metadata /path/to/fishbase-metadata.json
```

Then extend the enriched ray-finned base using the same source files:

```sh
python3 tools/extend_fish_scope.py --index data/fish.json \
  --coldp /path/to/2026-10-16_xr_coldp.zip \
  --fishbase-tree /path/to/fishbase-export.json \
  --fishbase-metadata /path/to/fishbase-metadata.json \
  --inat /path/to/inaturalist-taxonomy.dwca.zip \
  --iucn /path/to/iucn-latest.zip
```

This extends the base once, preserves existing IDs and crosswalks, and joins supplemental references for the new branches. The full source archive is not part of the extension. Rebuild from the original ray-finned TextTree before running the scope extension again.

The existing schema 2 base index and schema 3 enriched index are supported by the runtime. Rebuild the base before refreshing all sources. The release-specific base builder and CoL validation must be updated together for future releases; refresh quarterly (and on IUCN updates). Verify example species, conflicts and coverage before releasing. The enrichment script checks the same CoL release, streams namespaced ColDP fields and DWCA meta.xml mappings, prioritizes explicit source IDs, otherwise joins unique accepted names with compatible classification, then unambiguous synonyms with family and order confirmation. It excludes conflicts and provisional concepts from name joins. IUCN assessment IDs are extracted from original assessment URLs and only global categories are retained. `--fishbase` optionally accepts a licensed name, family, order, SpecCode CSV/TSV; do not treat source dataset IDs or WoRMS IDs as SpecCodes.

### Tests and reusable UI example

From the project folder that contains `fish-taxonomy-highlighter/` (development tooling lives there, outside the extension, so it is never packaged or loaded by Chrome):

```sh
npm install          # once: installs jsdom for the DOM regression tests
npm test             # JavaScript (with DOM tests) and Python suites
```

Or run the suites directly from the extension folder:

```sh
FTH_TEST_DOM_MODULE=jsdom node --test tests/*.test.mjs   # omit the variable to skip DOM tests
python3 -m unittest discover -s tests -p 'test_*.py'
# Optional real-document regression using the same PDF.js extraction pipeline:
node tools/check_pdf.mjs /path/to/Scheel16.pdf
```

```js
import { buildTaxonExternalLinks, renderTaxonExternalLinks } from "./taxon-external-links.mjs";
const links = buildTaxonExternalLinks(acceptedTaxon);
renderTaxonExternalLinks(document.querySelector("#taxon-references"), acceptedTaxon);
```

The renderer conditionally creates only available links, marks CoL as primary, and adds `target="_blank"`, `rel="noopener noreferrer"`, and a taxon-specific accessible name. The webpage and PDF previews consume those same precomputed link objects from the extension worker.

## Privacy and browser access

Document and webpage matching and summarization take place locally. The bundled index is loaded on demand. Optional Chrome site access is requested for per-site or global auto-scanning and remote PDFs. The small required API permission for api.gbif.org is used only for on-demand taxon-link resolution after a user clicks a Catalogue of Life link; it sends the accepted scientific name and its known taxonomic lineage. Page text, PDF content, and browsing history are not sent to the matching API.

The new contextMenus permission adds the selection export commands, and clipboardWrite enables user-initiated clipboard copying. Clipboard read access is not requested. Selected text remains local; no new broad host permission is required for these features, and no backend export service is used.

Webpage research PDF: images already readable in the page are copied locally. Images served from another site are referenced by their HTTPS address and loaded by the export preview page, so that image host receives a normal image request without a referrer. Untick **Available images** to make no image requests.

The webpage scanner targets readable text in the top-level page (including names split across inline elements). Some interactive content, non-visible text, editable fields, embedded frames, and browser-protected pages are excluded. PDF viewing is designed for documents with readable text layers; image-only PDFs require OCR before import. Complex reading order, unusual typography, password-protected PDFs, and remote servers requiring authentication may need a local readable copy.

## Version

0.8.1 — Fix JPEG 2000 scanned-page rendering via the MV3 local WebAssembly policy; automatic large-document rendering mode, independent render status and reload; parenthesized subgenus and verified historical Gambusia combination; complete filtered reference totals, ranges and counted continuation links in research PDF exports. No bundled dataset change.

0.8.0 — Bounded, prioritized PDF rendering; historical genus-list and repeated-epithet matching with optional OCR review; page-synchronized references, pin, document/review modes and left/right panel; optional research PDF sidebars, reference-link controls, range export, duplicate-safe annotations, document-named CSV and scoped Chrom. combination. No bundled dataset change.

0.7.1 — Web badge orientation hardening, transformed-ancestor placement with summary-only fallback, URL/breadcrumb exclusion and conservative geographical-name disambiguation. No taxonomy data changes.

0.7.0 — Optional popup Quick Lookup with lazy token-prefix indexing, normalized spellings, conservative spelling suggestions, exact higher-rank prioritization, lookup-only filters, browse/filter actions, scan-aware navigation, selection prefill, keyboard shortcut and linked-name clipboard output. No new host permissions or taxonomy data.

0.6.0 — Expanded fish-lineage scope and offline reference joins; GBIF /taxon/ deep links; curated historical spelling variants and review-only spelling suggestions; two-column PDF reading, CropBox/rotation normalization and hyphen rejoining; clean researcher exports and selection context-menu commands.

0.5.0 — Permission-aware one-click web PDF opening; optional auto-open on allowed sites; matching controls, quoted names, contextual genus lists and historical abbreviations; PDF progress, Options, Print, Copy CSV; canonical iNaturalist links in hover cards and summaries.

0.4.0 — Offline ColDP, FishBase, iNaturalist and IUCN enrichment; source-confirmed reference links, conservation categories and environment, IUCN/environment filters, compact sparse crosswalk, CSV fields and source attribution.

0.3.0 — Canonical accepted-taxon identifiers, shared direct-link helper for CoL, GBIF and FishBase, secondary reference pills, ColDP/FishBase enrichment support, and unit tests.

0.2.2 — Incremental badge reconciliation. Existing badges survive failed scans and ordinary page changes; externally removed badges are repaired. Automatic scans stop only on relevant auto-scan settings changes. The popup reports the number of attached visible badges.

0.2.1 — Linked badges and hover cards, persistent taxon filters, global auto-scan with per-site pause, blue icon, display controls, former-genus review, conservative direct-ID lookup, and redesigned PDF viewer. Badge mutation filtering and stable completed results address repeated scans and sidebar flicker.

0.1.0 — First-pass Chrome extension.
