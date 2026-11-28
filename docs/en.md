# Offline user guide

## Getting started

Install the unpacked extension, pin its icon, and click it to open the side panel. Use Matches to read results, Lookup to search scientific names, and Controls for highlighting and reference packs. The default language is English; choose another language from the selector. Settings persist locally.

## Scanning webpages

Use Scan this page to identify fish names. Enable automatic scanning for a site or all websites only if you want it. Pause on a site or clear badges at any time. Existing page links remain intact.

Hover over a badge or focus it with the keyboard for accepted names, synonyms, classification and available references. Blue marks accepted species; alternative and higher-rank badges have distinct colors. Review candidates are not confirmed.

## Scientific name matches

Historical combinations and indexed synonyms resolve to accepted taxa. Genus abbreviations and species lists use local context; ambiguous or provisional names stay in Review. Spelling suggestions in Quick Lookup are not automatic page corrections. Do not treat a genus split as a single accepted species.

## Quick lookup and filters

Type at least three letters in Quick Lookup; select a result to copy its accepted name or linked name. Filter by habitat, conservation status or taxonomic rank. Document filters affect displayed matches, while lookup filters only affect lookup results.

Open the taxonomy summary to view species and higher-rank matches, follow the visible section, pin a section, or review the taxonomy tree. Show jumps to a mention. Use the filter to show only a group or emphasize it without hiding other badges.

Open Details on a match card for classification and matching explanations. Export… at the bottom of Matches brings document capture and list exports together.

## PDF and OCR

Open a readable local PDF or a permitted web PDF. The viewer scans its existing text layer and renders nearby pages. Use Current page, Entire document or Review in the sidebar. For large PDFs use automatic large-document mode and retry an affected page if necessary.

Choose OCR overlay or text only to select embedded OCR text, search the document, copy a passage or highlight it for the session. OCR-assisted review suggests uncertain names. Select a name and confirm an exact indexed taxon to correct one occurrence; the original PDF and global taxonomy remain unchanged. Image-only PDFs need external OCR first.

When the Chrome side panel is open on a PDF, PDF tools shows the current page and shortcuts to matching pages, review pages, text search and PDF export. The reader's own sidebar remains the document match list; Lookup and Controls still work.

## Export and sharing

Download a linked PDF or include the reference sidebar and continuation pages. Choose page ranges, sources and review candidates. A webpage capture preserves available colors, images and layout; preview before printing or saving as PDF. Source text is never translated.

Use Export tools for rich text, clean HTML, Markdown, plain text or CSV. References target accepted taxa. Review exports before sharing; a local capture does not grant redistribution rights. Images that cannot be read locally may be omitted.

Native PDF reference panels in Chinese and Russian use rendered Unicode text images to preserve glyphs. Reference links remain clickable; use CSV for selectable reference text. Webpage PDF printing supports the selected language.

## Data sources and privacy

Matching and language dictionaries work locally. Only explicit missing-ID resolution queries GBIF, and opening an external source or web PDF contacts its server. For licenses, release versions, citations and privacy details, see About / Data & Licenses.

## Optional data packs

Optional reference packs are installed from local JSON after review and remain disabled until enabled. They add secondary references and a match-list filter without changing the core taxonomy. The sample pack uses synthetic identifiers, not AKA data.

Schema v2 packs support separately enabled historical names, three-letter species codes and complete collection codes in Quick Lookup. Shared codes show candidate records rather than guessing a species. When an uppercase three-letter species code matches several enabled pack records, an orange **Needs review** badge lists all candidates and their profile links, even if their CoL IDs are identical. These entries do not count as confirmed species; full binomials can still be identified independently. Provider-only records are visibly separate from confirmed CoL taxa.

With AKA preferred, green badges open an exact AKA name or a uniquely documented alias. CoL remains the taxonomic authority. Unresolved shared mappings and other fish retain CoL links. The gold icon ring indicates an active local pack.

Right-click selected text to open Quick Lookup. Copy a publication list with italic scientific names or an auction list with unambiguous preferred community names. PDF export can use the preferred provider or CoL; CSV retains the original taxonomic identity and separate reference provenance.

To download an approved remote pack, enter its HTTPS manifest URL and review the publisher and data. Automatic checks are optional and occur about every 30 days for enabled packs. Unchanged releases do not download again; failed checks keep your local pack. You can pause, disconnect or restore the previous version.

## Offline operation

Scientific name matching, local PDF reading, exports, help and language selection work offline. Remote reference pages, web PDF downloads and unresolved identifiers need a connection.

## Troubleshooting

If badges are missing, check the site permission, active filter and readable text. A native Chrome PDF must be opened in this viewer. If a link is unavailable, do not guess an identifier. Report reproducible matching errors with the source spelling and a public citation.

Use File to open or print a PDF, View for display and matching settings, and Find text for embedded OCR. Reading mode temporarily hides the reader sidebar and text tools. Return to reading position restores your page after a text search. Export defaults to the current page; choose Linked copy, Research copy or Data only (CSV).
