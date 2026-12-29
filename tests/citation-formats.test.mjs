import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import "../reference-links.js";
import { createLookupIndex } from "../quick-lookup.mjs";
import { createMatcher } from "../taxonomy.mjs";
import { documentCsv } from "../document-export.mjs";
import {
  formatWaterRange,
  formatWaterRangeTitle,
  describeTaxonGroup,
} from "../reference-filters.mjs";
import {
  formatBbcodeLink,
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

test("formatBbcodeLink, context snippets in CSV/Darwin Core, synonymsFor, speciesCountFor, and water-ranges.json", () => {
  const fish = loadFishJson();
  const waterRanges = JSON.parse(readFileSync(new URL("../data/water-ranges.json", import.meta.url), "utf8"));
  assert.equal(waterRanges.schema, 2);
  assert.ok(waterRanges.species_count >= 300);
  assert.ok(waterRanges.ornl_species_count >= 250);
  assert.ok(Object.keys(waterRanges.ranges).length >= 300);
  assert.equal(formatWaterRange([21, 24, 6, 7]), "21–24 °C (70–75 °F) · pH 6.0–7.0");
  assert.equal(formatWaterRange({ ct: 33.5, s: "o" }), "");
  assert.equal(formatWaterRange({ u: 38, s: "o" }), "Upper limit 38 °C (100 °F)");

  // formatBbcodeLink
  const spRec = { rank: "species", accepted_name: "Aphyosemion australe", col_id: "FL4M" };
  assert.equal(formatBbcodeLink(spRec), "[url=https://www.catalogueoflife.org/data/taxon/FL4M][i]Aphyosemion australe[/i][/url]");
  assert.equal(formatBbcodeLink(spRec, "https://basinmap.org/?species=FL4M"), "[url=https://basinmap.org/?species=FL4M][i]Aphyosemion australe[/i][/url]");
  assert.equal(formatBbcodeLink({ rank: "family", accepted_name: "Nothobranchiidae", col_id: "KVQHY" }), "[url=https://www.catalogueoflife.org/data/taxon/KVQHY]Nothobranchiidae[/url]");

  // synonymsFor, speciesCountFor, and water_range in Quick Lookup
  const index = createLookupIndex(fish, null, null, waterRanges);
  const res = index.search("Aphyosemion australe").rows[0].record;
  assert.ok(res.water_range && typeof res.water_range === "object");
  assert.match(formatWaterRange(res.water_range), /21–24 °C \(70–75 °F\) · pH 6\.0–7\.0/);
  assert.match(formatWaterRangeTitle(res.water_range), /Wikipedia, CC BY-SA 4\.0/);
  assert.ok(index.synonymsFor(res.id).includes("Panchax polychromus"));
  const genusNode = res.lineage.find((n) => n.rank === "genus");
  assert.ok(index.speciesCountFor(genusNode.id) > 80);

  // Freshwater sport fish thermal metrics (ORNL CONUS v1)
  for (const sportName of ["Sander vitreus", "Salvelinus fontinalis", "Oncorhynchus mykiss", "Micropterus salmoides", "Esox lucius"]) {
    const sp = index.search(sportName).rows[0].record;
    assert.ok(sp.water_range, `Missing water_range for ${sportName}`);
    const formatted = formatWaterRange(sp.water_range);
    assert.match(formatted, /Pref .* · Spawn .* · Limit /, `Expected Pref/Spawn/Limit for ${sportName}: ${formatted}`);
    assert.match(formatWaterRangeTitle(sp.water_range), /ORNL CONUS v1.*10\.21951\/GMLC_Thermal_Metric\/1897392/);
  }

  // context_snippet emitted by scanBlocks and included in documentCsv & formatDarwinCoreCsv
  const matcher = createMatcher(fish, { waterRanges });
  const scan = matcher.scanBlocks(["Collected specimens of Aphyosemion australe from coastal Gabon streams."]);
  const hit = scan.results[0][0];
  assert.match(hit.context_snippet, /Collected specimens of Aphyosemion australe/);
  assert.ok(scan.records[hit.ids[0]].water_range && typeof scan.records[hit.ids[0]].water_range === "object");

  const docCsv = documentCsv(scan.results[0], scan.records, { title: "Survey" });
  assert.match(docCsv, /"Taxonomy source","Context snippet"/);
  assert.match(docCsv, /Collected specimens of Aphyosemion australe/);

  const dwcCsv = formatDarwinCoreCsv(scan.results[0], scan.records, { title: "Survey" });
  assert.match(dwcCsv, /Survey; 1 mention; Context: Collected specimens of Aphyosemion australe/);
});

test("describeTaxonGroup covers all active orders, validates keys against fish.json, and renders beginner-friendly labels", () => {
  const fish = loadFishJson();
  const activeOrders = new Set(fish.taxa.filter((t) => t.rank === "order" && !(t.flags & 1)).map((t) => t.accepted_name));
  const activeFamilies = new Set(fish.taxa.filter((t) => t.rank === "family" && !(t.flags & 1)).map((t) => t.accepted_name));
  const { orders, families } = globalThis.fthGroupLabels;

  for (const ord of activeOrders) {
    assert.ok(Array.isArray(orders[ord]) && orders[ord].length === 2 && orders[ord][0] && orders[ord][1], `Missing order group label for ${ord}`);
  }
  for (const ord of Object.keys(orders)) {
    assert.ok(activeOrders.has(ord), `Unknown order key in ORDER_GROUP_LABELS: ${ord}`);
  }
  for (const fam of Object.keys(families)) {
    assert.ok(activeFamilies.has(fam), `Unknown family key in FAMILY_GROUP_LABELS: ${fam}`);
    assert.ok(Array.isArray(families[fam]) && families[fam].length === 2 && families[fam][0] && families[fam][1], `Invalid family pair for ${fam}`);
  }

  const index = createLookupIndex(fish);
  const rec = (q) => index.search(q).rows[0].record;
  assert.equal(describeTaxonGroup(rec("Callichthys"), { style: "sentence" }), "Type of armored catfish");
  assert.equal(describeTaxonGroup(rec("Benitochromis"), { style: "sentence" }), "Type of cichlid");
  assert.equal(describeTaxonGroup(rec("Benitochromis batesii"), { style: "sentence" }), "Type of cichlid");
  assert.equal(describeTaxonGroup(rec("Callichthyidae")), "Armored catfishes");
  assert.equal(describeTaxonGroup(rec("Aphyosemion australe"), { style: "short" }), "African killifish");
  assert.equal(describeTaxonGroup(rec("Micropterus salmoides"), { style: "sentence" }), "Type of sunfish or black bass");
  assert.equal(describeTaxonGroup(rec("Sander vitreus"), { style: "sentence" }), "Type of perch, walleye, or darter");
  assert.equal(describeTaxonGroup(rec("Salvelinus fontinalis"), { style: "sentence" }), "Type of trout, salmon, char, or whitefish");
  assert.equal(describeTaxonGroup(rec("Esox lucius"), { style: "sentence" }), "Type of pike or pickerel");
  assert.equal(describeTaxonGroup(rec("Elassoma evergladei"), { style: "sentence" }), "Type of pygmy sunfish");
  assert.equal(describeTaxonGroup(rec("Noturus"), { style: "sentence" }), "Type of North American catfish (channel, bullhead, or madtom)");
});
