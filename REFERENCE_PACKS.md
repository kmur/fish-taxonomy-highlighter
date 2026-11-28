# Local reference packs — schemas v1 and v2

Fish Taxonomy Highlighter v0.11.9.1 includes a generic offline reference pack
framework and optional HTTPS downloads. No live remote endpoint is configured
by default, and no public AKA data is included. See [REMOTE_PACKS.md](REMOTE_PACKS.md)
for explicit download review, update and hosting instructions. The core scientific matcher, CoL IDs, existing source
links, and original text do not change.

## Try the sample

1. Open Settings → Optional data packs, or the collapsible Reference packs
   section under Controls.
2. Select Load sample pack. Review the title, version, CoL release, reference
   origin, license, record count and attribution. Install pack (disabled).
3. Select Enable pack. In Quick Lookup, search for Aphyosemion australe or
   DEMO-001. In a scanned page or local PDF containing that species and
   Poecilia reticulata, use the All fishes / sample pack filter.
4. Disable pack to hide the references and restore the full list. Remove pack
   and confirm to delete the local data.

The built-in sample is deliberately NOT KMI data. It contains three CoL
crosswalks with invented demonstration IDs (DEMO-001, DEMO-002, DEMO-003)
and actual existing CoL URLs; no AKA endorsement, historical KMI names,
collection codes, population records or locality coordinates are supplied.

## Schema

Only these top-level fields are accepted; all required:

| Field | Meaning |
|---|---|
| schema_version | Numeric 1 |
| pack_id | Stable lowercase ASCII ID, letters/numbers/hyphens, max 64; built-in provider IDs reserved |
| title | Display label, max 72 chars |
| version | Publisher's version, max 48 ASCII letters/numbers/dot/underscore/hyphen |
| updated_at | ISO date YYYY-MM-DD |
| col_release | Exact bundled CoL release (2026-10-16 XR) |
| col_dataset | Exact bundled CoL dataset ID, string (316691) |
| attribution | Required plain-text source credit (max 900 chars) |
| license | Required plain-text license or rights statement (max 300 chars) |
| reference_origin | Exact public HTTPS origin; review before installing |
| record_count | Number of records, 1–12,000 |
| records | Array of record objects |

Each record must contain exactly:

| Field | Meaning |
|---|---|
| record_id | Stable provider ID, ASCII alphanumeric/dot/underscore/colon/hyphen; unique in pack |
| col_id | Verified CoL alphanumeric identifier |
| col_name | Exact accepted CoL scientific name for that ID |
| name | Provider's community name; display or explicit exact lookup only |
| url | Exact supplied public HTTPS profile page on reference_origin |

See the included data/reference-pack-demo.json for a valid working example.
The parser requires a confirmed species with an exact CoL ID/name in the
bundled edition. Duplicate record IDs or CoL IDs within a single pack are
rejected rather than guessed. Unknown attributes, incompatible releases,
invalid links, controls, IP/localhost hosts, user info, non-default ports,
queries and fragments are rejected. Up to 4 MiB of JSON and eight installed
packs are supported. Links are not fetched or live-verified; the user reviews
the origin and credits before approving installation. An imported URL may
redirect when clicked in the browser according to the destination server.

## Local storage and safety

Installation commits payload and metadata atomically in IndexedDB. The
installed state is disabled until explicitly enabled. Replacement requires
review and disables the new version; invalid input or a stale replacement
does not overwrite installed data. An incompatible older pack is excluded
from active lookups. A tiny local change notification refreshes open
extension views. Disabled pack payloads are not loaded for normal matching.

No data from an imported pack is injected into the host webpage, used as
executable logic, or sent to an external service. Only user-clicked outbound
reference links open external sites. Names and attribution are rendered as
plain text, never parsed as HTML. Pack authors are responsible for permission
to distribute the source records and reference URLs.

## List versus annotation scope

Quick Lookup retains its original CoL matching, ranking, and copy action;
secondary pack references appear on matching species. Exact record IDs and
community names are displayed separately. The pack filter intersects the
current page/document scope, taxon filter and search, and filters list/copy/
CSV outputs. CSV adds separate provider name, version, community name, record
ID, URL and attribution when active packs exist. Research annotation/export
destination remains CoL in this version; the pack filter does not change
full-document PDF annotation. Choose All fishes for webpage PDF capture.

Schema v2 adds separately enabled exact lookup for historical names and code
fields. It does not add passive aliases, change the CoL matcher, or
infer a species from a collection prefix. See below.

## Developer validation

Use the supplied offline validator with a reviewed JSON, never point to a
live KMI website:

    node tools/validate-reference-pack.mjs data/reference-pack-demo.json

Optional second argument writes a normalized JSON to a new output file.
It does not download data or overwrite an existing file.

## Schema v2 (introduced in v0.11.1)

Use numeric schema_version 2 with the same top-level fields as v1 and three
additional required per-record arrays:

| Field | Format |
|---|---|
| historical_names | Exact full scientific binomials or trinomials, max 200 |
| species_codes | Exact three uppercase ASCII letters, max 32 |
| collection_codes | Exact uppercase 2–8 letter prefix, space, 2- or 4-digit year, slash/hyphen and 1–4 digits, optional final uppercase letter, max 400 |

Any array may be empty. Provider-only records use JSON null for **both**
col_id and col_name and are never considered confirmed CoL matches. Unlike
v1, v2 allows several provider records sharing one valid CoL species ID;
each remains separate, and the UI labels shared mappings instead of
selecting one. Distinct record IDs are still required. A conflicting or
unknown mapped CoL ID/name pair is rejected.

All three exact lookup settings initially off; enable only the fields you
need under the installed pack. Exact historical names and codes are
explicit Quick Lookup queries. Species codes are case-sensitive uppercase;
collection codes require the entire exact code (no bare prefix or guessed
slash/hyphen changes). If more than one candidate matches, show the
candidates and count, with a More pack candidates button. Codes do not
cause automatic page scanning. Unmapped rows are clearly provider-only
with their source profile link and no CoL URL. No source name is replaced.

## Test with the synthetic code sample

Choose Load code sample pack, review, install disabled, and enable. Then
enable the three optional lookup types. Search DAX or DEMO 26-1 for two
synthetic candidates. Neither code is represented as an actual KMI code.
DRX and DEMO 26-2 are single-record examples. Existing v1 samples and
installed user packs remain compatible.

## Private local AKA review workflow

Do not publish the KMI index or host any endpoints without appropriate
rights. A private review pack may be constructed from the reviewed local
AKA fallback lexicon supplied with AKA Species Linker 1.1.0:

    node tools/build-aka-local-pack.mjs INPUT_LEXICON.json NEW_PACK.json --local-review

The tool checks the declared source, uses the exact source profile path and
snapshot record ID prefixed KMI: (not a verified permanent WordPress ID),
and matches an exact name only to a unique confirmed CoL Cyprinodontiformes
species (including independent exact CoL synonyms). Provider-only records
are kept without invented CoL IDs. Historical-name entries are independently
corroborated to the same concept in the bundled CoL index. Literal complete
standalone code-shaped location fields are retained; raw locality prose,
GPS coordinates, unverified aliases and mixed-source code tables are not.

The old fallback lexicon has no authoritative three-letter code column.
Do not copy its legacy mixed AKA/Scheel/BKA/hobbyist table. If the user
supplies an independently authorized code list, pass:

    --species-codes AUTHORIZED_CODES.json --codes-credit "Source and authorization description"

The JSON must be an array of objects with record_id (e.g. KMI:64) and
species_codes (array of exact uppercase codes), with unique record IDs. It
may not contain unknown KMI IDs. The generator validates the complete pack
and writes a new file only, never overwriting an existing file. The separate
private pack is not part of either production or source extension archive.

Snapshot coverage in the delivered local review pack: 1,345 provider records,
1,082 uniquely crosswalked records representing 1,004 distinct CoL taxa,
263 provider-only rows, 127 provider records sharing a CoL ID,
1,382 CoL-corroborated historical-name entries, 458 literal standalone
collection-code entries and zero three-letter code entries pending an
authorized source. These are input-derived counts, not live website verification.


## Preferred provider (v0.11.2.1)

After enabling a compatible pack, choose **Use as primary reference**. For the
separately supplied AKA local-review pack, the activation preference is visibly
checked by default and can be turned off. Existing enabled packs retain their
existing CoL preference until the user selects a provider. URLs are supplied by
the reviewed JSON, not independently verified against the live provider site.

An unambiguous, confirmed species-to-provider crosswalk may promote the provider
in badges, linked names, hover/summary/lookup panels, PDF URI annotations, and
selection exports. The scientific name, accepted CoL ID, CoL URL and
classification do not change. If multiple provider records share a CoL ID,
the exact as-written scientific name is preferred, then a confirmed full name
from the core matcher, a unique documented pack alias, a reader-verified
combination or a unique crosswalk. Conflicting or unresolved names retain CoL;
individual provider profiles remain visible. A grouped row with different
mention targets uses CoL, but individual mention links remain distinct. No
collection-code matching is added to passive scanning. AKA destinations use
green badges; CoL destinations retain their existing color conventions. Nonmapped taxa, higher ranks,
provisional/review matches and disabled/incompatible packs retain canonical
behavior. The user can restore CoL or select another enabled pack at any time.

PDF export supports selected-provider overrides. CSV retains separate source
identity and mapping fields. The active icon uses a gold outline (any enabled,
compatible pack); the numeric toolbar badge has been removed. Sidebar counts
still reflect the current document/scope. Right-click explicit selection to open
Quick Lookup; this is not a passive code matcher. Actual AKA data remains
separate for local review only, and redistribution rights are not asserted.
