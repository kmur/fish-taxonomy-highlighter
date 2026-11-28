# Contributing

Report reproducible issues with the extension version, browser version, expected accepted name, source spelling and relevant public source citation. Do not submit private PDFs, account information, protected publications or occurrence locations unnecessarily.

Taxonomy corrections should cite the exact CoL record and an authoritative source. Do not introduce silent fuzzy matching or import non-licensed checklists. Keep the standalone edition independent of AKA/KMI and other club-specific data. For a source refresh, follow README.md, retain the release metadata and applicable notices, and regenerate DATA_SOURCES.json with tools/generate_provenance.py.

For translation changes, update the canonical locale and matching keys in all nine locale files. Preserve placeholders, scientific names, authorities, provider names, and IUCN codes. Validate locale parity and UI state preservation. Run the JS and Python test suites documented in README.md before releasing.

Original contributions are intended for distribution under MIT; third-party content retains its own applicable terms. Include provenance and license information for any imported material.
