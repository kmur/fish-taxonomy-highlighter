# Draft Chrome Web Store submission materials (not yet submitted)

The v0.11.9.1 localized drafts and manifest metadata are ready for editorial review. This is a local candidate, not an approved listing. See [TEST_INSTRUCTIONS.md](TEST_INSTRUCTIONS.md). Screenshots should depict the actual public release in a clean browser profile and use public or original material with appropriate rights.

## Single purpose

Identify scientific fish names in webpages and readable PDFs, classify the matches, and provide local research reference links and user-initiated exports. Settings and language controls support that purpose.

## Permission rationale

| Permission | Reason |
|---|---|
| activeTab, scripting | Scan an active webpage or read a user-selected passage; insert local badges and match controls. |
| sidePanel | Default toolbar action opens the native taxonomy panel; follows the active tab. |
| storage | Local settings, language and filter preferences, verified identifier cache. |
| contextMenus | Explicit selection lookup and export of a selected passage/species table. |
| clipboardWrite | User-initiated copying of scientific names, links and rich research exports. Chrome may display a clipboard-modification warning; test removing the permission before first public release, retaining it only if necessary. |
| optional HTTP(S) host access | Requested only with user permission for explicitly enabled scanning, web PDF, capture or optional HTTPS pack retrieval. Wildcard declaration supports user-selected sites; justify or narrow in the final candidate. |
| optional alarms | Explicitly enabled reference-pack update checks; no schedule by default. Remove if remote updates are excluded from the public build. |
| api.gbif.org host | Explicit missing-identifier verification; name, rank and lineage only. Investigate per-action optional host access; existing required permission retained until targeted clean-profile tests. |
| wasm-unsafe-eval | Locally bundled PDF.js decoder for JPEG 2000 PDFs; no remote executable code. |

## Before publication

- Review THIRD_PARTY_NOTICES.md and SOFTWARE_DEPENDENCIES.json. The 0.11.9 official package comparison verified 201 PDF.js 6.5.438 legacy files, all local assets and unchanged pdf-lib binary/license; AUDIT_EVIDENCE.json records the decoder and core-js provenance. Resolve current compiler/runtime, remaining notice coverage and decoder-advisory review before submitting; complete clean-profile and minimum Chrome 125 acceptance (regular Chrome online acceptance passed).
- Confirm authorization for the MIT license of original code and contributions, artwork and exact source release/derived data redistribution. See DATA-ATTRIBUTION.md. Retain upstream licenses. No private AKA pack in either archive.
- Host the privacy policy at a public HTTPS URL; supply that URL through the developer dashboard.
- Publish a separate source repository with MIT LICENSE, CITATION.cff, DATA-ATTRIBUTION.md, DATA_SOURCES.json, THIRD_PARTY_NOTICES.md, PRIVACY.md and build scripts. Original code only is MIT; data and vendors retain their licenses. Configure Zenodo separately if desired; no DOI has been minted.
- Obtain editorial review of translations (especially pt_PT and zh_TW), store copy and screenshots. Verify actual Chrome store listing locale fields.
- Test each permission flow, Chrome extension install/update, local PDF and web permissions, large documents, data exports and language switching. Test a clean profile with no reference pack. Do not claim absolute IP protection, zero warnings or approval.
- Actual first-release screenshots and final privacy/dashboard declarations, rights confirmation, package/codec audit and full acceptance remain pending. Do not submit 0.11.9.1 as cleared. No need to wait for new features, official AKA pack, Cloudflare or Zenodo.

### Reproducible binary comparison

Obtain version metadata JSON from https://registry.npmjs.org/pdf-lib/1.17.1 and https://registry.npmjs.org/pdfjs-dist/6.5.438 and their official dist.tarball files. From source root: `python3 tools/compare_upstream_packages.py --pdf-lib pdf-lib-metadata.json pdf-lib-1.17.1.tgz --pdfjs-dist pdfjs-dist-metadata.json pdfjs-dist-6.5.438.tgz`. Retain the result and independently review OpenJPEG, other embedded notices, dependency advisories and source rights. Only after all audit gates are independently verified should audit_complete be changed; verify using `python3 tools/build_release.py --require-audit`. The helper never changes that flag.
