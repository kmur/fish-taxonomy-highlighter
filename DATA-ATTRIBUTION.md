# Data attribution and license boundaries

Fish Taxonomy Highlighter's original extension source is licensed under MIT
([LICENSE](LICENSE)). That license does not replace the terms of third-party
software, third-party datasets, optional reference packs, or user-supplied
webpages and documents.

| Source | Release and citation | Bundled use and terms |
|---|---|---|
| Catalogue of Life | 2026-10-16 XR, ChecklistBank 316691; https://doi.org/10.48580/dgzlf | CC BY 4.0; fish names, synonyms, classification, identifiers and environment flags projected into a client-side index. Full source creators: [data/source-creators.txt](data/source-creators.txt). |
| FishBase | ChecklistBank 1010, 2026-11-01; https://doi.org/10.48580/d37v | CC BY 4.0 per retained source metadata; accepted-name cross-references. No species profiles or photographs. |
| Wikipedia contributors | List of freshwater & marine aquarium fish species; https://en.wikipedia.org/wiki/List_of_freshwater_aquarium_fish_species ; https://en.wikipedia.org/wiki/List_of_marine_aquarium_fish_species | CC BY-SA 4.0; freshwater and marine aquarium common names ([data/aquarium-aliases.json](data/aquarium-aliases.json)) and reported temperature/pH ranges ([data/water-ranges.json](data/water-ranges.json)) paired with local Catalogue of Life taxa. |
| ORNL / DOE HydroSource | Thermal Tolerance Metrics for Freshwater Fish, CONUS, Version 1 (Welch & Jager); https://doi.org/10.21951/GMLC_Thermal_Metric/1897392 | U.S. DOE/ORNL open scientific data; harmonized preferred/optimal, spawning, and upper thermal tolerance metrics ([data/water-ranges.json](data/water-ranges.json)) paired with local Catalogue of Life freshwater fish taxa. |
| IUCN | The IUCN Red List of Threatened Species, 2026-1; https://doi.org/10.15468/0qnb58 | CC BY 4.0 per retained GBIF-hosted checklist; assessment/taxon identifiers and global categories. No full assessments or distribution maps. |
| iNaturalist | Taxonomy Darwin Core Archive, snapshot 2026-11-01; https://www.inaturalist.org/pages/developers | Retained EML describes factual taxonomy; matched taxon identifiers only. No blanket CC license asserted for the entire archive. |
| GBIF | https://www.gbif.org/ | Reference links and user-requested strict name/lineage identifier lookup; no occurrence dataset redistributed. |

[Creative Commons Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/)
applies where specified above. Data has been transformed, normalized,
filtered and joined; neither the index nor matching results are official
provider products. Exact source citations, fields, counts and SHA-256 are in
[DATA_SOURCES.json](DATA_SOURCES.json). Full original upstream software and data
notices are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Cite the original
sources in downstream use and retain their license notices.

Optional reference packs have separate source metadata and redistribution
terms. The standalone candidate includes only synthetic demonstration packs,
not the private AKA/KMI review dataset. No provider or society endorsement is
implied. A locally generated linked document or capture does not grant rights
to reproduce or distribute the original publication.

The 2026-11-28 independent metadata check confirmed the pinned Catalogue of Life and FishBase dataset versions, DOIs and CC BY labels in ChecklistBank, and the IUCN checklist DOI and CC BY 4.0 licence in GBIF/DataCite. See [AUDIT_EVIDENCE.json](AUDIT_EVIDENCE.json). The IUCN registry does not establish the exact assessment snapshot version on its own. The iNaturalist archive was confirmed to be the November 1, 2026 snapshot; its eml.xml intellectualRights statement was independently retrieved from the same archive without downloading the contents. The statement describes the factual nature of taxonomy and is not a blanket license. Only numeric taxonomy identifiers and match provenance are retained. Final original-code/artwork/derived-index redistribution rights remain to be confirmed. The bundled index is unchanged. No blanket licence is claimed for iNaturalist or optional packs.
