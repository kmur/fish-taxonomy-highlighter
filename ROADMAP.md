# Fish Taxonomy Highlighter — Development Roadmap

Updated 2026-12-30. Current release candidate: v1.3.0 (dual-profile `store` / `basinmap-test` builds, BasinMap biogeography preview, structured PDF catalogue & alphabetical back-index matching, clickable index page links, Index ↔ Body OCR cross-referencing, opt-in unambiguous common-name highlighting, freshwater temperature ranges, and provisional CoL species support); Chrome Web Store `v1.1.1` published (`v1.3.0` submitted).
Status: **v0.11.0–v0.11.4.2 and v0.11.6–v0.11.7 implemented locally; 0.11.8–0.11.9.1 local release candidates prepared; first public standalone release remains the priority. Hosting and submission remain pending.** This document does not authorize public
dataset redistribution, hosting changes, store submission, or publication.

The [issue log](ISSUES.md) supplements this roadmap. It records defects, evidence, priority, release/checkpoint and verification state; the roadmap retains feature milestones.

## Direction

Maintain Fish Taxonomy Highlighter as the independent, all-fishes extension,
with optional specialist reference packs. The first proposed pack is the
American Killifish Association (AKA) Killifish Master Index (KMI).
The bundled Catalogue of Life (CoL) taxonomy remains authoritative for the
core scientific-name matcher. AKA Species Linker becomes a specialized,
opt-in experience rather than a second near-identical public Chrome listing.

## Release milestones

| Version | Planned scope |
|---|---|
| v0.11.0 | Generic optional data-pack framework, local import, strict validation, local storage, crosswalks, attribution, offline lookup and sidebar integration |
| v0.11.1 | Authorized AKA/KMI reference pack, historical names, exact three-letter codes and exact collection-code lookup |
| v0.11.2 (implemented) | User-controlled preferred reference provider, AKA badges and pills, configurable PDF and linked-text destinations, richer export provenance |
| v0.11.2.1 (implemented) | Exact as-written/provider-alias priority for shared CoL IDs; green AKA badges; consistent mention/export routing |
| v0.11.3 (implemented locally) | Optional Cloudflare R2 distribution, verified versioned downloads, periodic checks, rollback and release workflow |
| v0.11.3.1 (local QA checkpoint) | Shared species-code review; saved source/installable builds, issue log and live online-source acceptance checks |
| v0.11.4 (local UI checkpoint) | Three tabs, results-first design, compact cards, unified export drawer |
| v0.11.4.1 (live polish checkpoint) | Independent match scroller and fixed export dock; preserve reading position |
| v0.11.4.2 (subsequently regression tested) | Compact Split hover; retain and label limited Roloffia / Epiplatys record |
| v0.11.5 (deferred at user request) | Review workflow, candidate comparison, document-specific decisions |
| v0.11.6 (PDF QA checkpoint) | Independent PDF tools in native Chrome panel, page navigation, protected-export guidance and automated PDF regression; further reading modes remain optional |
| v0.11.7 (local UI checkpoint) | Compact toolbar, document metrics, reading mode, OCR return position, export presets and more accurate crowded-page detection |
| v0.11.8 (local release candidate; final gates open) | MIT license, attribution, audit helper, privacy and store drafts prepared; lightweight verification only. Dependency/rights audit, clean-profile permission review, full QA and public submission remain open. |
| v0.11.8.1 (audit checkpoint) | Official PDF.js/pdf-lib binaries and licenses verified; OpenJPEG 2.5.3 identified and extra notices retained; older-reader security, compiler/runtime and source rights still gate launch. |
| v0.11.9 (implemented locally) | PDF.js 6.5.438 legacy with bundled resource assets, updated API and refreshed license/provenance inventory; focused reader checks; no feature changes. |
| v0.11.9.1 (local release candidate) | Regular Chrome online PDF and webpage acceptance, full regression, export inspection and context-menu warning fix. Final clean-profile/minimum-Chrome/offline-native tests and rights/codec audit remain publication gates. |
| v1.0.0 (public source release) | Audited standalone MIT original code repository published; Chrome Web Store submission/approval timing separate. |
| v1.0.1 (local hotfix) | Fix persistent side-panel scan recovery and Highlighting visibility (FTH-022); focused tests passed. |
| v1.0.2 (local hotfix) | Route native PDF scans to PDF reader (FTH-023); focused tests passed. |
| v1.0.5 (local hotfix) | One-time optional website access for visible-sidebar auto-scans (FTH-026); focused tests passed, native confirmation pending. |
| v1.0.4 (local hotfix) | Persistent webpage scan recovery after navigation (FTH-025); focused tests passed, native reproduction pending. |
| v1.0.3 (local hotfix) | One-click PDF access and reuse verified Chrome grants (FTH-024); focused tests passed. |
| v1.0.1 (post-launch, when authorized) | Official optional AKA KMI download through approved static JSON hosting; not a launch blocker. |
| v1.0.x (post-launch) | Fix release feedback; webpage/PDF sidebar consistency, preferences and non-blocking accessibility polish |
| v1.1.0 (post-launch) | Improved occurrence navigation, extension-local bookmarks, optional document reading history with clear/delete controls |
| v1.2.0 (post-launch) | Deferred document-specific taxonomic review and validation workspace |

## First-public-release priority (v0.11.8 → v1.0.0)

Freeze new features at the tested v0.11.7 baseline. Do not wait for bookmarks,
reading history, richer review workflows, an official AKA/KMI pack, Cloudflare,
or Zenodo. The standalone all-fishes extension is the first public product.

### Release gates, in priority order

1. **Original code licensing and redistribution.** The v0.11.8 candidate updates LICENSE,
   CONTRIBUTING.md, CITATION.cff, NOTICE, About/localized help and third-party
   notices to MIT for original code. Before public release, confirm ownership/authorization
   for the MIT license, artwork and all contributions, while retaining the applicable
   upstream Apache-2.0, MIT, BSD and Zlib licenses and notices. Preserve prior
   checkpoints. The new data attribution entry point refers to
   DATA_SOURCES.json, source creators and THIRD_PARTY_NOTICES.md: source data
   remains under its respective terms, not MIT. Review exact source-release
   metadata, transformations, IUCN/FishBase/iNaturalist crosswalk rights and
   reproducibility. Do not include private review packs or source publications.
2. **Complete the actual public-release audit.** SOFTWARE_DEPENDENCIES.json
   still marks audit_complete false. v0.11.8.1 independently verified the official package bytes and OpenJPEG 2.5.3, plus transitive package/source-map and additional notice evidence in AUDIT_EVIDENCE.json. v0.11.9 migrated to PDF.js 6.5.438 legacy and independently verified 201 upstream files plus the pinned core-js notice. Complete current codec/toolchain/notice and advisory assessment, actual Chrome compatibility and full acceptance at 0.11.9.1. Do not mark an incomplete audit complete. Run
   tools/build_release.py --require-audit only after the evidence is retained.
3. **Permission and privacy minimization.** v0.11.7 already uses activeTab,
   scripting, sidePanel, storage, contextMenus and clipboardWrite; required
   api.gbif.org host access; optional HTTP(S) hosts and alarms for existing
   opt-in functions. Do not add tabs, history or bookmarks manifest permissions.
   The chrome.tabs API itself is still legitimate for ordinary tab actions.
   Review every current permission, including optional wildcard hosts, alarms
   and the locally bundled PDF.js Wasm capability. Test whether click-only
   clipboard writes can work without clipboardWrite; otherwise justify it.
   Consider moving explicit GBIF resolution to narrowly scoped runtime access.
   Keep only permissions needed for features actually shipped, test clean
   install prompts and deny/revoke flows. Do not promise a warning-free install.
   Hosting official packs is separate; leave it unconfigured for launch and
   omit remote update permissions if that feature is deferred from the build.
4. **Accurate disclosures and usable first install.** Default to local,
   user-initiated scanning with clear opt-ins. No analytics, document uploads
   or background collection of browser history. Keep privacy text precise
   about requested PDF/image fetches, explicit GBIF taxon queries and normal
   outbound links. Publish an accessible HTTPS privacy policy with the source
   repository (GitHub Pages or the public-repository privacy policy URL is
   sufficient if accessible); update store permission rationale, data
   disclosures, single purpose, screenshots, help and all nine localized UI
   descriptions. Avoid claiming that nothing ever leaves the browser. Resolve
   any blocking keyboard/accessibility or first-run issues without waiting
   for the full planned polish. Use public/appropriately licensed samples in
   screenshots and reviewer instructions.
5. **Final candidate and parallel publication.** Retain the verified v0.11.7
   checkpoint and produce a fresh, independently audited clean-profile release.
   Run full regressions and test the manual active-tab flow, optional permissions,
   document rendering, selected-text and CSV/PDF export, no-pack offline mode,
   and localization. Inspect actual source and Chrome ZIP contents so private
   packs, account data, test documents and credentials are excluded. Once gates
   pass, use v1.0.0 for the first public tag and Chrome listing (no extra feature
   sprint). Publish the MIT source repo, release assets and public privacy
   policy, and submit the matching extension package. Keep the public source
   release independent of Store approval. GitHub publication, license
   application and Store submission still require the associated authorized
   release actions; this roadmap is not a claim of publication.

Chrome's published review process applies to both new releases and updates;
broad host permissions, sensitive permissions or substantial changes can
lengthen review. Most reviews are expected within days but some take weeks;
approval and a fast subsequent update are not guaranteed.
Policy references: [Review process](https://developer.chrome.com/docs/webstore/review-process),
[Minimum permissions](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq),
[Permission warnings](https://developer.chrome.com/docs/extensions/reference/permissions-list),
[Limited use](https://developer.chrome.com/docs/webstore/program-policies/limited-use),
[Publishing](https://developer.chrome.com/docs/webstore/publish).

### After release

Build bookmarks and scoped reading-history features only after the first
submission. Store them locally in the extension, not Chrome browser history or
bookmark services. Keep history explicitly opt-in, clearly described in the UI
and store privacy disclosures, and provide individual/all-entry deletion.
Prefer locally generated IDs for local documents and avoid retaining sensitive
URL queries, local file paths or source text unnecessarily. Occurrence navigation
and document-specific decisions remain independent features. No new sensitive
permissions simply to future-proof the extension.

### v0.11.0 — Generic optional data packs

- Settings → Optional data packs, off by default.
- Keep all executable logic inside the installed extension. Packs contain strictly
  declarative records; no remote scripts, Wasm, executable regex or arbitrary rules.
- Validate schema, identifiers, record counts, field sizes, compatibility with
  the bundled CoL edition, licenses and approved reference origins.
- Import local JSON for offline testing. Use IndexedDB for pack data and local
  storage for settings/metadata. Lazy-load indexes only when enabled.
- Show source, version, coverage and license; separately disable or remove a pack.
- Preserve existing CoL taxon records, matching behavior and exports with no
  packs enabled. Support all nine UI/help languages.
- Design generic crosswalk and provider-selection interfaces for future packs;
  no required AKA/KMI assets in the standalone build.

### v0.11.1 — AKA/KMI integration

- Import only an authorized, rights-reviewed KMI export. Use stable KMI species
  IDs plus verified profile URLs and versioned CoL mappings, not inferred slugs.
- Preserve the original spelling, CoL accepted name/ID, KMI name/ID and mapping
  provenance separately. KMI does not overwrite the core CoL taxonomy.
- Support independently controlled historical-name matching, three-letter
  species-code recognition, full collection-code matching, AKA links and
  locality lookup.
- Require exact documented mappings or conservative contextual recognition.
  Never infer species from a bare collection prefix. Return candidates for
  ambiguous codes or mappings. KMI-only records without a confirmed CoL
  equivalent remain labeled KMI-only; never invent a CoL match.
- Include only authorized species and locality fields. Exclude personal data,
  photographs, restricted locality information and unlicensed third-party
  material (including DKG- or Killidata-derived records unless specifically cleared).
- Test locally before any public dataset release.

### v0.11.2 — Preferred reference provider (new)

Separate taxonomic authority from the destination of the user's link action.
The pack may declare its provider identity, label, verified reference records and
suggested preference, but only the user's settings decide which provider is
primary. Installing the authorized official AKA pack presents a clear opt-in
preference, selected by default on the activation screen. It remains reversible
without uninstalling the pack. Future packs use the same mechanism.

| Surface | Default (no pack) | AKA preferred, verified mapping |
|---|---|---|
| Inline webpage and PDF-reader badge | CoL ↗ | AKA ↗ |
| Hover cards and sidebar | CoL first, other references | AKA KMI first, CoL retained, other references |
| Quick Lookup result | CoL reference | AKA reference, with CoL clearly retained |
| Copy linked name / rich text / Markdown | CoL target | Preferred AKA target |
| Linked PDF URI annotation | CoL | Selected preferred provider |
| Research PDF and CSV | All available source references | All available source references, plus KMI provenance |

**Selection and fallback rules**

- Prefer verified AKA profile only for unambiguous mapped records when enabled.
  Otherwise retain the existing verified CoL reference (or the existing
  unresolved-ID behavior when CoL has no verified URL).
- Ambiguous KMI mappings remain review candidates. Do not guess profile URLs or
  promote speculative name matches. No silent redirection of authored links.
- With multiple providers, allow the user to choose their preference and have
  deterministic fallback. Disabling the preferred provider restores core links.
- Show a visible provider label, source taxonomy, as-written name, CoL accepted
  name and KMI community name where applicable. Primary means preferred link,
  not a claim that KMI replaces Catalogue of Life.
- Apply shared destination resolution consistently across webpages, PDFs,
  Quick Lookup, copy actions and exports. Preserve explicit external references.

**PDF export and CSV**

- Offer primary annotation destination: use my preferred reference;
  Catalogue of Life; AKA KMI when verified and active (otherwise CoL).
- Keep all available reference links in the research PDF sidebar. Do not
  retroactively alter previously exported documents.
- Retain stable existing CSV columns and add separate KMI name, stable species
  ID, verified AKA URL, primary provider/URL, pack ID/version and mapping
  provenance where applicable. Keep original name, CoL accepted name/ID/URL,
  source links, match method and scientific authority independently identifiable.
- Verify local offline lookup, disable/remove restoration, non-killifish
  fallback, split and ambiguous names, KMI-only references, export URI targets,
  no-pack regression and localization.

### v0.11.3 — Distribution and updates (implementation complete; deployment pending)

- Proposed public-data endpoint: data.basinmap.org with a dedicated R2 bucket
  and CDN caching, subject to domain control and approved redistribution rights.
  No per-user KMI downloads against WordPress.
- Optional host permission requested only on opt-in. Keep all normal matching
  local; download/update requests do not include browsing history or lookup text.
- Versioned static JSON and a small external manifest containing schema/pack/source
  versions, compatible CoL edition, counts, byte size, download URL and SHA-256
  of the defined payload bytes. Check integrity, size, schema and trusted origins.
- Stagger update checks about every 30 days for quarterly data releases; manual
  check available. Download only changed versions. Retain the last valid pack
  if network/validation fails. Consider publisher signatures before public rollout.
- Document publisher, rights, version history, provenance and privacy practices.
  No public release until authorization and package verification are complete.

## Store and institutional strategy

- Prefer one public Chrome Web Store listing, Fish Taxonomy Highlighter. Do not
  publish a second near-identical Chrome listing solely for AKA branding.
- Proposed AKA landing page: “AKA Species Linker — powered by Fish Taxonomy
  Highlighter,” with instructions to install the single official extension and
  opt into the authorized AKA pack. This is a future proposal, not permission to
  create or publish the page.
- Keep an independent open-science core and generic pack interface. The GBIF
  Ebbe Nielsen demonstration must run using its bundled, openly licensed data
  without requiring any AKA resources or account. Check the applicable 2027 rules
  separately.
- Ordinary users should not be directed to sideload unofficial packed Chrome
  builds as the standard installation process. Development copies and other
  browser distributions can be evaluated separately.
- Complete third-party notices/binary and codec review, verify native Chrome interaction, offline behavior, exports and all supported locales, and review current store policies before standalone publication. AKA redistribution and brand-use approval are separate gates for the optional official AKA pack and AKA-specific promotion; they must not hold up an independent, unbranded core release. No claim of guaranteed store approval.

## Future BasinMap integration ideas (post-v1.2.0)

- **Flip default target & public release:** Once `basinmap.org` v0.14.4+ staging fixes ship (including `embed=1` drawer suppression and cross-map URL handling), set `basinMapFeatureAvailable: true` and `basinMapDefaultTarget: "production"` in the Chrome Web Store profile.
- **Optional BasinMap primary link:** Promote **`BasinMap ↗`** to position #2 right next to `CoL ↗` on covered species by default, and add an opt-in **Use BasinMap as primary link when covered** setting (off by default) in **Settings → BasinMap** so covered species can use `BasinMap ↗` as their badge/primary pill while keeping **Copy citation** and exported HTML/PDF links canonical Catalogue of Life by default.
- **Opt-in non-fish BasinMap groups (`species-names.json`):** Add an off-by-default toggle in Settings/Controls to include mapped non-fish freshwater groups (amphibians and freshwater invertebrates such as poison dart frogs, crayfish, and mussels) synced via `https://data.basinmap.org/releases/species-names.json`, while keeping the bundled core Catalogue of Life fish matcher updated at extension build time.
- **GRIIS introduced & climate/habitat snippets:** Surface GRIIS introduced indicators and compact habitat/climate range snippets on hover and Side Panel cards once added to `species-maps.json`.
- **Large multi-species links (`#species=` hash):** Support `basinmap.org`'s upcoming `#species=` multi-map hash (up to ~200 species) beyond the current 40-key query cap.
- **Refresh bundled BasinMap snapshot to `v0.14.4` (63 maps):** Sync [data/basinmap-species.json](data/basinmap-species.json) from 51 to 63 maps (59 fish maps + 1 amphibian + 2 invertebrate + invasive watch list) once ready to widen bundled coverage.
- **Page-level "Compare on BasinMap ↗" (`/compare?species=...`):** Add a compact compare link beside `Map N on BasinMap ↗` when a webpage mentions 2–6 covered freshwater species.
- **GRIIS introduced counts & taxonomic split/merger notices:** Surface GRIIS introduced country counts (e.g., *"Introduced in 66 countries"*) and CoL/recent taxonomic split notices once exposed in `species-maps.json`.
- **Killifish specialist links (`/bag` and `/killi-names`):** For `Cyprinodontiformes`, link synonym/old-name hits to `/killi-names` (*Old killifish names*) and expose `/bag` (*What's behind the name on the bag?*) in Quick Actions when BasinMap is active.
- **Freshwater thermal & trait data sources for BasinMap:** Enrich species reports, thermal habitat comparisons, and freshwater sport-fish summaries on BasinMap using open-licensed fisheries compilations:
  1. **ORNL / DOE *Thermal Tolerance Metrics for Freshwater Fish, CONUS, v1*** (`DOI: 10.21951/GMLC_Thermal_Metric/1897392`, Welch & Jager, HydroSource) — 834 CONUS freshwater fish species across 13 harmonized metrics (`FTP` final temperature preferendum, `OGT` optimal growth, spawning `Tmin`/`Tmax`/`OS`, chronic `UILT`, acute `CTmax`).
  2. **USGS *FishTraits Database*** (`DOI: 10.5066/F7WD3ZH8`, `CC0-1.0` Public Domain, Frimpong & Angermeier, ScienceBase `5a7c6e8ce4b00f54eb2318c0`) — 800+ U.S. freshwater species with 30-year range-centroid air temperatures (`MINTEMP`/`MAXTEMP`), spawning months (`JAN–DEC`), reproductive guilds, and habitat/trophic traits.
  3. **ThermoFresh (2025)** (`DOI: 10.1038/s41597-025-05832-w`, `CC BY 4.0`, Zenodo `10.5281/zenodo.14056759` / `github.com/hsbayat/ThermoFresh`) & **GlobTherm** (`CC BY 4.0`, Bennett et al.) — global freshwater thermal tolerance compilations extending coverage outside North America.
  4. **Great Lakes Fishery Commission — Wismer & Christie (1987)** (*Temperature Relationships of Great Lakes Fishes*, Special Pub. 87-3) — foundational preferred, spawning, and upper lethal temperature compilation for North American sport fishes.
- **BasinMap `/river` linking (three targeted options, no inline prose highlighting):** Once `/river` supports query parameters (`?q=`, `?lat=&lon=`, `?hybas=<HYBAS_ID>`):
  1. *Right-click river/locality search:* Add a context-menu search routing highlighted river or locality text to `/river?q=<text>`.
  2. *Page-level Side Panel button:* Show an **Explore this river on BasinMap ↗** button on geo-tagged river pages (e.g., Wikipedia river articles with `<span class="geo">` coordinates) linking to `/river?lat=<lat>&lon=<lon>` or `/river?q=<title>`.
  3. *Species-anchored basin links:* Surface clickable river-basin pills on species cards linking to `/river?hybas=<HYBAS_ID>` once top basin IDs/names are published in `species-maps.json`.
  - *Explicitly out of scope:* Automatic inline DOM highlighting of river names inside webpage/PDF prose due to heavy disambiguation and false-positive noise (*Amazon*, *Congo*, *Niger*, *Colorado*, *Rio Negro*, etc.).

## Future common-name & lookup ideas (post-v1.2.0)

- **Opt-in in-page multi-word common-name highlighting *(implemented locally in v1.2.0 build, off by default)*:** Toggle under **Controls → Matching options** restricted strictly to unambiguous multi-word common names (e.g., *neon tetra*, *german blue ram*, *red-tailed shark*) so 1-word hobby names (`oscar`, `molly`, `ram`, `bass`) never create webpage false positives.
- **Multilingual vernaculars in Quick Lookup:** Index localized FishBase and Catalogue of Life common names (ES, FR, DE, PT, ZH, RU) tied to the user's selected extension UI language.
- **Next full `fish.json` authorship & taxonomic-history rebuild:** Populate `authorship` (author and year, plus parenthetical recombination indicator where applicable) from Catalogue of Life XR `Name.authorship` during the next full `fish.json` rebuild, enabling authority disambiguation in Quick Lookup, hover cards, and academic citations; audit additional dissolved Nelson (2006) / pre-Betancur-R orders and suborders alongside future COL XR pack refreshes.

## Future archival PDF & index ideas (post-v1.2.0)

- **Synonym-block cross-referencing on cited body pages:** Resolve unindexed 19th-century combinations in alphabetical indexes (e.g., `Chromis affinis, 190.`) when their epithet differs from the accepted body heading by matching against the synonym block listed right below that body heading on the cited page.
- **Card-level index-to-body jump links (`Go to p. X`):** Surface clickable target-page jump chips directly inside hover popovers and Side Panel cards for cross-referenced and index-cited entries.
- **Multi-volume citations & split-token OCR ligatures:** Support multi-volume cross-references (`Vol. I, p. 42`) and additional split/substituted uppercase ligature tokens in archival headings (such as `WAPLOCHILUS MYAPOSZE`, `LUJ AS`).

## Scope boundaries

Preserve the bundled core taxonomy and previously supported behavior.
No change to the installed browser, source logic, release archives, AKA
websites, DNS, Cloudflare, GitHub, Zenodo or Chrome Web Store is part of this
roadmap update.
