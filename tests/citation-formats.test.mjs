import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import "../reference-links.js";
import { createLookupIndex } from "../quick-lookup.mjs";
import {
  formatBibtexCitation,
  formatRisCitation,
  formatDocumentSummaryParagraph,
  formatDarwinCoreCsv,
} from "../citation-formats.mjs";

function loadFishJson() {
  return JSON.parse(readFileSync(new URL("../data/fish.json", import.meta.url), "utf8"));
}

test("formatBibtexCitation and formatRisCitation generate valid citations with authorship fallback", () => {
  const rec = {
    id: 1,
    rank: "species",
    name: "Aphyosemion australe",
    accepted_name: "Aphyosemion australe",
    authorship: "(Rachow, 1921)",
    col_id: "FL4M",
    col: "https://www.catalogueoflife.org/data/taxon/FL4M",
  };
  const bib = formatBibtexCitation(rec);
  assert.match(bib, /^@misc\{col_FL4M,/);
  assert.match(bib, /title = \{Aphyosemion australe \(Rachow, 1921\)\}/);
  assert.match(bib, /doi = \{10\.48580\/dgzlf\}/);
  assert.match(bib, /url = \{https:\/\/www\.catalogueoflife\.org\/data\/taxon\/FL4M\}/);

  const ris = formatRisCitation(rec);
  assert.match(ris, /^TY  - DATA\n/);
  assert.match(ris, /\nTI  - Aphyosemion australe \(Rachow, 1921\)\n/);
  assert.match(ris, /\nDO  - 10\.48580\/dgzlf\n/);
  assert.match(ris, /\nER  - $/);

  assert.equal(formatBibtexCitation({}), "");
  assert.equal(formatRisCitation({}), "");
});

test("formatDocumentSummaryParagraph summarizes taxa counts and truncates cleanly past 25 species", () => {
  const entries = [];
  for (let i = 1; i <= 27; i++) {
    entries.push({
      record: {
        id: i,
        name: `Genus sp${String(i).padStart(2, "0")}`,
        lineage: [
          { rank: "order", name: i % 2 === 0 ? "Cyprinodontiformes" : "Characiformes" },
          { rank: "family", name: i % 2 === 0 ? "Nothobranchiidae" : "Characidae" },
        ],
      },
      hits: [{ key: `h${i}` }],
    });
  }
  const text = formatDocumentSummaryParagraph(entries, { title: "Survey Paper", totalMentions: 42 });
  assert.match(text, /Taxonomy scan of "Survey Paper" identified 27 fish species across 2 families and 2 orders \(42 total mentions;/);
  assert.match(text, /Catalogue of Life 2026-10-16 XR/);
  assert.match(text, /, and 2 more\.$/);
  assert.equal(formatDocumentSummaryParagraph([]), "");
});

test("formatDarwinCoreCsv outputs Darwin Core columns and formula-safe cells", () => {
  const records = {
    1: {
      id: 1,
      rank: "species",
      name: "Aphyosemion australe",
      accepted_name: "Aphyosemion australe",
      col_id: "FL4M",
      lineage: [
        { rank: "order", name: "Cyprinodontiformes" },
        { rank: "family", name: "Nothobranchiidae" },
        { rank: "genus", name: "Aphyosemion" },
      ],
    },
  };
  const hits = [
    { ids: [1], written: "=HYPERLINK(bad)", page: 2, uncertain: false },
    { ids: [1], written: "Panchax polychromus", page: 5, uncertain: false },
    { ids: [1], written: "Uncertain sp.", page: 7, uncertain: true },
  ];
  const csv = formatDarwinCoreCsv(hits, records, { title: "Paper.pdf" });
  const lines = csv.trim().split("\r\n");
  assert.equal(lines.length, 2);
  assert.equal(
    lines[0],
    '"taxonID","scientificName","taxonRank","order","family","genus","verbatimIdentification","occurrenceRemarks","bibliographicCitation"'
  );
  assert.match(lines[1], /^"col:FL4M","Aphyosemion australe","species","Cyprinodontiformes","Nothobranchiidae","Aphyosemion","'=HYPERLINK\(bad\) \| Panchax polychromus","Paper\.pdf; 2 mentions; p\. 2, 5"/);
});

test("buildLiteratureLinks emits BHL, Wikipedia, and synonym-to-BHL links separately from buildTaxonExternalLinks", () => {
  const taxon = {
    id: 1,
    rank: "species",
    accepted_name: "Aphyosemion australe",
    col_id: "FL4M",
    is_fish: true,
  };
  const base = globalThis.fthBuildTaxonExternalLinks(taxon);
  assert.equal(base.some((l) => l.sourceKey === "bhl" || l.sourceKey === "wikipedia"), false);

  const lit = globalThis.fthBuildLiteratureLinks(taxon, [
    { written: "Panchax polychromus", uncertain: false },
    { written: "Aphyosemion australe", uncertain: false },
    { written: "Fundulus gardneri", uncertain: true },
    { written: "Largemouth bass", form: "common-name", uncertain: false },
  ]);
  assert.equal(lit.length, 3);
  assert.deepEqual(lit.map((l) => l.sourceKey), ["bhl", "wikipedia", "bhl-synonym"]);
  assert.equal(lit[0].url, "https://www.biodiversitylibrary.org/name/Aphyosemion_australe");
  assert.equal(lit[1].url, "https://en.wikipedia.org/w/index.php?search=Aphyosemion%20australe");
  assert.equal(lit[2].url, "https://www.biodiversitylibrary.org/name/Panchax_polychromus");

  const prevI18n = globalThis.fthI18n;
  try {
    for (const [locale, host] of [
      ["fr", "fr.wikipedia.org"],
      ["de", "de.wikipedia.org"],
      ["es", "es.wikipedia.org"],
      ["pt_BR", "pt.wikipedia.org"],
      ["pt_PT", "pt.wikipedia.org"],
    ]) {
      globalThis.fthI18n = { locale };
      const wiki = globalThis.fthBuildLiteratureLinks(taxon).find((l) => l.sourceKey === "wikipedia");
      assert.equal(wiki.url, `https://${host}/w/index.php?search=Aphyosemion%20australe`);
    }
  } finally {
    globalThis.fthI18n = prevI18n;
  }
});

test("createLookupIndex.formerlyPlacedInGenus lists historical species reassignments cleanly", () => {
  const index = createLookupIndex(loadFishJson());
  for (const genus of ["Aphyosemion", "Fundulus", "Rivulus"]) {
    const former = index.formerlyPlacedInGenus(genus);
    assert.ok(former.total > 5, `Expected >5 species formerly placed in ${genus}, got ${former.total}`);
    assert.ok(
      former.items.every(
        (item) =>
          item.historicalName.startsWith(genus + " ") &&
          !item.acceptedName.startsWith(genus + " ")
      )
    );
  }
  assert.equal(index.formerlyPlacedInGenus("Nonexistentgenus").total, 0);
});
