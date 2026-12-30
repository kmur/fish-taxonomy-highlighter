import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createMatcher } from "../taxonomy.mjs";
import {
  buildPageNumberMap,
  extractIndexCandidates,
  resolveIndexLinks,
  extractBodyHeadings,
  crossReferenceIndexAndBody,
} from "../pdf-index-links.mjs";
import { buildResearchPdf } from "../pdf-research-export.mjs";

const P = createRequire(import.meta.url)("../vendor/pdf-lib/pdf-lib.min.js");
const data = JSON.parse(readFileSync(new URL("../data/fish.json", import.meta.url)));
const matcher = createMatcher(data);

test("context-matcher handles Paratilapia 1+. reset bug and Bayonia multi-punctuation heading", () => {
  const sample = [
    "11, ParatilapiasBuery 4:08 Soe 308",
    "1. polleni, Blgr. ... 315",
    "2. cerasogaster, Blgr. ... 316",
    "3. macrocephala, Blgr. ... 317",
    "4. PeStrl, BGT. cMowtssenya 318",
    "13. thumbergii, Casteln. ... 328",
    "1+. vittata, Blgr.. .. 330",
    "15. compressiceps, Blgr. ... 331",
    "7+, prognatha, Pellegr. ... 333",
    "21.-chilotes; Blgr. ... 338",
    "26. ‘cinerea, Blgr. ... 344",
    "32. luebberti, Hilg. ... 350",
  ].join("\n");
  const res = matcher.scanBlocks(
    [sample],
    { includeHistorical: true, includeReview: true, pdfMode: "historical", catalogueSequence: true },
    {},
    [[]]
  );
  const matched = res.results[0].map(h => h.inferred_name);
  assert.ok(matched.includes("Paratilapia polleni"));
  assert.ok(matched.includes("Paratilapia vittata"), "1+. must not reset genus to empty");
  assert.ok(matched.includes("Paratilapia compressiceps"));
  assert.ok(matched.includes("Paratilapia prognatha"));
  assert.ok(matched.includes("Paratilapia chilotes"));
  assert.ok(matched.includes("Paratilapia dorsalis") === false);
  assert.ok(matched.includes("Paratilapia luebberti"));

  const bayonia = [
    "30).; Bayonia, Blgr. ... 488",
    "1. xenodonta, Blgr. ... 488",
  ].join("\n");
  const bRes = matcher.scanBlocks(
    [bayonia],
    { includeHistorical: true, includeReview: true, pdfMode: "historical" },
    {},
    [[]]
  );
  assert.ok(bRes.results[0].some(h => h.inferred_name === "Bayonia"));
  assert.ok(bRes.results[0].some(h => h.inferred_name === "Bayonia xenodonta"));
});

test("buildPageNumberMap handles /PageLabels with unlabelled book p. 1 and header fallback", () => {
  const labels = Array(17).fill("").concat(["2", "3", "4", "5", "6"]);
  const labelMap = buildPageNumberMap(labels, [], 30);
  assert.equal(labelMap.confident, true);
  assert.equal(labelMap.source, "labels");
  assert.equal(labelMap.offset, 16);
  assert.equal(labelMap.resolve(1), 17, "fills unlabelled book page 1 before '2'");
  assert.equal(labelMap.resolve(3), 19);
  assert.equal(labelMap.resolve(5), 21);

  // Tier 2 fallback from running headers
  const margins = [
    { page: 10, topLines: ["SYSTEMATIC INDEX", "x"], bottomLines: [] },
    { page: 19, topLines: ["ANGUILLA. 3"], bottomLines: [] },
    { page: 20, topLines: ["4 ANGUILLIDAE."], bottomLines: [] },
    { page: 21, topLines: ["5"], bottomLines: [] },
    { page: 22, topLines: ["6 ANGUILLIDAE."], bottomLines: [] },
    { page: 23, topLines: ["SYNGNATHIDAE. 7"], bottomLines: [] },
  ];
  const hdrMap = buildPageNumberMap(null, margins, 50);
  assert.equal(hdrMap.confident, true);
  assert.equal(hdrMap.source, "headers");
  assert.equal(hdrMap.offset, 16);
  assert.equal(hdrMap.resolve(1), 17);
  assert.equal(hdrMap.resolve(3), 19);

  // Inconsistent numbers do not produce a confident map
  const noisy = [
    { page: 1, topLines: ["1915"], bottomLines: [] },
    { page: 2, topLines: ["99"], bottomLines: [] },
    { page: 3, topLines: ["4"], bottomLines: [] },
  ];
  const badMap = buildPageNumberMap(null, noisy, 10);
  assert.equal(badMap.confident, false);
});

test("extractIndexCandidates and resolveIndexLinks detect catalogue lines and ignore body prose/tables", () => {
  const indexText = [
    "SYSTEMATIC INDEX.",
    "4. Haplochilus (con.). Page",
    "11. playfairii, Gthr. ......... 51",
    "13. ansorgii, Blgr. ......... 53",
    "16. decorsii, Pellegr. ...... 57",
    "17. exiguus, Blgr. .......... 57",
    "19. petersii, Sauv. ......... 59",
  ].join("\n");
  const idx = extractIndexCandidates({ text: indexText, blocks: [{ text: indexText, offset: 0, kind: "left" }] }, 12);
  assert.equal(idx.isIndexPage, true);
  assert.equal(idx.candidates.length, 5);
  assert.equal(indexText.slice(idx.candidates[0].numStart, idx.candidates[0].numEnd), "51");
  assert.equal(indexText.slice(idx.candidates[0].epStart, idx.candidates[0].epEnd), "playfairii");

  const map = buildPageNumberMap(Array(17).fill("").concat(["2", "3", "4", "5", "6"]), [], 120);
  const links = resolveIndexLinks(idx.candidates, map, 12, 120);
  assert.equal(links.length, 5);
  assert.deepEqual(
    links.map(l => [l.printedPage, l.targetPage]),
    [[51, 67], [53, 69], [57, 73], [57, 73], [59, 75]]
  );

  // Negative check: prose, years, lengths, figure lines on a body page
  const bodyText = [
    "11. HAPLOCHILUS PLAYFAIRII.",
    "Published in London, 1915",
    "1. Type, male. Gold Coast. 54 mm.",
    "2. Hgr. Niger River. 48 mm.",
    "Fig. 12.",
    "Total length 65 mm.",
  ].join("\n");
  const nonIdx = extractIndexCandidates({ text: bodyText, blocks: [{ text: bodyText, offset: 0, kind: "single" }] }, 67);
  assert.equal(nonIdx.isIndexPage, false);
  assert.equal(nonIdx.candidates.length, 0);
});

test("crossReferenceIndexAndBody rescues garbled index lines (single, sibling-disambiguated, OCR heading) and body headings", async () => {
  const indexText = [
    "SYSTEMATIC INDEX.",
    "4. Haplochilus (con.). Page",
    "11. homalonotus, A. Dum. ..... 50",
    "Tt; play tari, Gai: 6s neswae 51",
    "IS. sansorpn, Blgr. ... 53",
    "16. decorsii, Pellegr. ...... 57",
    "175 CXIQUOS, BGR iw vais ssa 57",
    "19. pebersit, SAIS” wxa.eswsae 59",
    "25. kiugii, Blgr. ............ 64",
  ].join("\n");

  const idxScan = matcher.scanBlocks([indexText], { includeHistorical: true, includeReview: true, pdfMode: "historical" }, {});
  const idxInfo = extractIndexCandidates({ text: indexText, blocks: [{ text: indexText, offset: 0, kind: "left" }] }, 12);
  const idxCands = idxInfo.candidates.map(c => ({ ...c, epRects: [{ x: 10, y: 10, width: 40, height: 10 }] }));

  // Target pages at offset +16
  const p67Text = "11. HAPLOCHILUS PLAYFAIRII.\nType from Seychelles.";
  const p69Text = "13. HAPLOCHILUS ANSORGII.\nNiger Delta.";
  const p73Text = "16. HAPLOCHILUS DECORSII.\n17. HAPLOCHILUS EXIGUUS.";
  const p75Text = "19. HAPLOCHILUS PETERSITI.\nWest Africa.";
  const p80Text = "25. HAPLOCHILUS BINGU,\nWhite Nile.";

  const makeBodyEntry = (pageNo, text, scanOverride = null) => {
    const scan = scanOverride || matcher.scanBlocks([text], { includeHistorical: true, includeReview: true, pdfMode: "historical" }, {});
    const matches = scan.results[0].map(h => ({ hit: h, rects: [] }));
    const headings = extractBodyHeadings({ text }, pageNo, matches, scan.records).map(h => ({
      ...h,
      rects: [{ x: 20, y: 20, width: 90, height: 12 }],
    }));
    const speciesHits = matches
      .filter(m => m.hit.ids.some(id => scan.records[id]?.rank === "species"))
      .map(m => {
        const parts = String(m.hit.inferred_name || m.hit.written || "").trim().split(/\s+/);
        return { ids: m.hit.ids, writtenGenus: parts[0] || "", writtenEpithet: parts[1] || "" };
      });
    return { page: pageNo, headings, speciesHits, records: scan.records };
  };

  // Match index line 25 cleanly so Direction B (Body -> Index) has a matched source for p. 80
  const idxText2 = "25. kingii, Blgr. ............ 64";
  const kingiiScan = matcher.scanBlocks(["4. Haplochilus.\n" + idxText2], { includeHistorical: true, includeReview: true }, {});

  const b67 = makeBodyEntry(67, p67Text);
  const b69 = makeBodyEntry(69, p69Text);
  const b73 = makeBodyEntry(73, p73Text);
  const b75 = makeBodyEntry(75, p75Text);
  const b80 = makeBodyEntry(80, p80Text);

  const records = {
    ...idxScan.records,
    ...b67.records,
    ...b69.records,
    ...b73.records,
    ...b75.records,
    ...b80.records,
  };
  // Adjust indexText line 25 to clean "kingii" for testing Direction B, and keep 11/13/17/19 garbled
  const cleanKingiiIdx = indexText.replace("25. kiugii", "25. kingii");
  const idxScan2 = matcher.scanBlocks([cleanKingiiIdx], { includeHistorical: true, includeReview: true, pdfMode: "historical" }, {});
  const idxInfo2 = extractIndexCandidates({ text: cleanKingiiIdx, blocks: [{ text: cleanKingiiIdx, offset: 0, kind: "left" }] }, 12);
  Object.assign(records, idxScan2.records, kingiiScan.records);

  const map = buildPageNumberMap(Array(17).fill("").concat(["2", "3", "4", "5", "6"]), [], 120);
  const xref = await crossReferenceIndexAndBody({
    indexPages: [{
      page: 12,
      blocks: [{ text: cleanKingiiIdx, offset: 0, kind: "left" }],
      candidates: idxInfo2.candidates.map(c => ({ ...c, epRects: [{ x: 10, y: 10, width: 40, height: 10 }] })),
      matches: idxScan2.results[0].map(h => ({ hit: h, rects: [] })),
    }],
    bodyPages: [b67, b69, b73, b75, b80],
    pageMap: map,
    records,
    resolveOcrHeadings: async queries => matcher.scanBlocks(queries, { pdfMode: "ocr", context: true, includeHistorical: true, includeReview: true }, {}),
  });

  const rescuedIdx = xref.indexHitsByPage.get(12) || [];
  const rescuedNames = rescuedIdx.map(h => ({
    written: h.written,
    target: h.crossref_page,
    name: ({ ...records, ...xref.extraRecords })[h.ids[0]]?.name,
    reason: h.review_reason,
    uncertain: h.uncertain,
  }));

  assert.ok(rescuedNames.some(r => r.name === "Pachypanchax playfairii" && r.target === 67 && r.uncertain && /p\. 51 \(PDF p\. 67\)/.test(r.reason)), "rescues playfairii");
  assert.ok(rescuedNames.some(r => r.name === "Epiplatys ansorgii" && r.target === 69), "rescues ansorgii");
  assert.ok(rescuedNames.some(r => r.name === "Aphyosemion exiguum" && r.target === 73), "disambiguates p. 57 via matched decorsii");
  assert.ok(rescuedNames.some(r => r.name === "Nimbapanchax petersi" && r.target === 75), "rescues petersii via OCR heading callback");

  const rescuedBody80 = xref.bodyHitsByPage.get(80) || [];
  assert.equal(rescuedBody80.length, 1, "Direction B rescues garbled body heading HAPLOCHILUS BINGU from index");
  assert.equal(({ ...records, ...xref.extraRecords })[rescuedBody80[0].ids[0]]?.name, "Micropanchax kingii");
  assert.match(rescuedBody80[0].review_reason, /Cross-referenced from index \(PDF p\. 12\)/);

  // Negative check: garbled genus headings ("toto. Stappersia") are skipped in Step B,
  // and disjoint species numbers (8. HAPLOCHROMIS ROBERTI vs 9. stanleyi) never cross-match.
  const negIdxText = [
    "SYSTEMATIC INDEX.",
    "10. Haplochromis, Pfeff. ... 284",
    "9. stanleyi, Blgr. ... 295",
    "toto. Stappersia, Blgr. 450",
    "1. singularis, Blgr. ... 450",
  ].join("\n");
  const negIdxScan = matcher.scanBlocks([negIdxText], { includeHistorical: true, includeReview: true }, {});
  const negIdxInfo = extractIndexCandidates({ text: negIdxText, blocks: [{ text: negIdxText, offset: 0 }] }, 14);
  assert.equal(negIdxInfo.candidates.find(c => c.epText === "Stappersia")?.isGenusHeading, true);
  const b311 = makeBodyEntry(311, "8. HAPLOCHROMIS ROBERTI.");
  const b466 = makeBodyEntry(466, "1. STAPPERSIA SINGULARIS.\nXenotilapia ochrogenys.");
  const negXref = await crossReferenceIndexAndBody({
    indexPages: [{
      page: 14,
      blocks: [{ text: negIdxText, offset: 0 }],
      candidates: negIdxInfo.candidates.map(c => ({ ...c, epRects: [{ x: 10, y: 10, width: 40, height: 10 }] })),
      matches: negIdxScan.results[0].map(h => ({ hit: h, rects: [] })),
    }],
    bodyPages: [b311, b466],
    pageMap: buildPageNumberMap(Array(17).fill("").concat(["2", "3", "4", "5", "6"]), [], 548),
    records: { ...records, ...negIdxScan.records, ...b311.records, ...b466.records },
  });
  assert.equal((negXref.indexHitsByPage.get(14) || []).some(h => h.written === "Stappersia"), false);
  assert.equal((negXref.bodyHitsByPage.get(311) || []).length, 0);
});

test("p. 11 OCR edge cases: 3. iberus (oF 1DOruss ... 21), 29—, clean melanospilus span, and leading-dot body heading", async () => {
  const idxText = [
    "SYSTEMATIC INDEX.",
    "1. Cyprinodon (con.), Page",
    "2, dispar, Kipp. ve... ssh so 20",
    "oF 1DOruss Or GV forte ane 21",
    "3. Fundulus, Lacep. ........ 23",
    ". gularis, Blgr............. 29—",
    "TeWOWDKFFowoeomomonrnaoaanr. melanospilus, Pfeff. ee ee oe 34",
  ].join("\n");
  const idxInfo = extractIndexCandidates({ text: idxText, blocks: [{ text: idxText, offset: 0 }] }, 11);
  assert.equal(idxInfo.isIndexPage, true);
  assert.ok(idxInfo.candidates.some(c => c.printedPage === 21), "extracts 21 from oF 1DOruss ... 21");
  assert.ok(idxInfo.candidates.some(c => c.printedPage === 29), "extracts 29 from trailing em-dash 29—");
  const mel = idxInfo.candidates.find(c => c.printedPage === 34);
  assert.equal(mel?.epText, "melanospilus", "trims garbled OCR prefix before melanospilus");

  const dotHeading = extractBodyHeadings({ text: ". FUNDULUS BATESIL.\nCameroon." }, 44, [], {});
  assert.equal(dotHeading.length, 1);
  assert.equal(dotHeading[0].epithetText, "BATESIL");

  const p37Text = "3. CYPRINODON IBERUS.\nCyprinodon iberus, Cuv. & Val.";
  const idxScan = matcher.scanBlocks([idxText], { includeHistorical: true, includeReview: true, pdfMode: "historical" }, {});
  const s37 = matcher.scanBlocks([p37Text], { includeHistorical: true, includeReview: true, pdfMode: "historical" }, {});
  const map = buildPageNumberMap(Array(17).fill("").concat(["2", "3", "4", "5", "6"]), [], 100);
  const xref = await crossReferenceIndexAndBody({
    indexPages: [{
      page: 11,
      blocks: [{ text: idxText, offset: 0 }],
      candidates: idxInfo.candidates.map(c => ({ ...c, epRects: [{ x: 10, y: 10, width: 40, height: 10 }] })),
      matches: idxScan.results[0].map(h => ({ hit: h, rects: [] })),
    }],
    bodyPages: [{
      page: 37,
      headings: extractBodyHeadings({ text: p37Text }, 37, s37.results[0], s37.records).map(h => ({ ...h, rects: [{ x: 10, y: 10, width: 50, height: 10 }] })),
      speciesHits: [],
    }],
    pageMap: map,
    records: { ...idxScan.records, ...s37.records },
  });
  const rescued = xref.indexHitsByPage.get(11) || [];
  const iberus = rescued.find(h => h.crossref_page === 37);
  assert.ok(iberus, "rescues oF 1DOruss ... 21 via p. 37 heading");
  assert.equal(({ ...idxScan.records, ...s37.records, ...xref.extraRecords })[iberus.ids[0]]?.name, "Apricaphanius iberus");
  assert.match(iberus.review_reason, /Cross-referenced from p\. 21 \(PDF p\. 37\)/);
});

test("alphabetical back index: inverted epithet (Genus), ditto lines, binomial starters, ligature OCR, multi-page & wrapped links", async () => {
  const backText = [
    "abbreviata (Polycentropsis), 100.",
    "Anguilla bengalensis, 7.",
    "„ bicolor, 9.",
    "ansorgii (Haplochilus), 53.",
    "„ (Pelmatochromis), 406.",
    "„ (Syngnathus), 87.",
    "elegans (Haplochilus), 58, 59.",
    "Chromis niloticus, 154, 157, 162, 167,",
    "169, 173, 190, 197, 206.",
    "carlotte (Paratilapia), 353.",
    "Cichlide, 138.",
    "Cyprinodontidee, 17.",
    "Astatotilapia, 284.",
    "te desfontainesi, 303.",
    "livingstonii, 286.",
    "Ectodus, 446, 447.",
    "descampsii, 446.9",
  ].join("\n");

  const scan = matcher.scanBlocks([backText], { includeHistorical: true, includeReview: true, pdfMode: "historical" }, {});
  const names = scan.results[0].map(h => scan.records[h.ids[0]]?.name);
  assert.ok(names.includes("Polycentropsis abbreviata"), "inverted abbreviata (Polycentropsis)");
  assert.ok(names.includes("Anguilla bengalensis"), "binomial starter");
  assert.ok(names.includes("Anguilla bicolor"), "ditto genus line under binomial");
  assert.ok(names.includes("Epiplatys ansorgii"), "inverted ansorgii (Haplochilus)");
  assert.ok(names.includes("Thysochromis ansorgii"), "ditto epithet (Pelmatochromis)");
  assert.ok(names.includes("Enneacampus ansorgii"), "ditto epithet (Syngnathus)");
  assert.ok(names.includes("Aphyosemion elegans"), "inverted multi-page line");
  assert.ok(names.includes("Sargochromis carlottae"), "ligature OCR carlotte");
  assert.ok(names.includes("Cichlidae"), "family -ide OCR ligature");
  assert.ok(names.includes("Cyprinodontidae"), "family -idee OCR ligature");
  assert.ok(names.includes("Astatotilapia desfontainii"), "OCR ditto prefix 'te '");
  assert.ok(names.includes("Maylandia livingstonii") || scan.results[0].some(h => /livingstonii/.test(h.inferred_name || "")), "bare ditto line under Astatotilapia");

  // Unheaded page detection + multi-page + wrapped line + .9 suppression
  const idx = extractIndexCandidates({ text: backText, blocks: [{ text: backText, offset: 0 }] }, 525);
  assert.equal(idx.isIndexPage, true, "detects unheaded alphabetical back index");
  const map = buildPageNumberMap(Array(17).fill("").concat(Array.from({ length: 500 }, (_, i) => String(i + 2))), [], 548);
  const links = resolveIndexLinks(idx.candidates, map, 525, 548);
  const linkedPages = links.map(l => l.printedPage);
  assert.ok(linkedPages.includes(58) && linkedPages.includes(59), "links both 58 and 59");
  assert.ok(linkedPages.includes(169) && linkedPages.includes(206), "links wrapped continuation 169..206");
  const descLinks = links.filter(l => /descampsii/.test(backText.slice(l.lineStart, l.lineEnd)));
  assert.deepEqual(descLinks.map(l => l.printedPage), [446], "ignores .9 ditto garbage after 446.");

  // Cross-genus back-index cross-reference ("Chromis andersonii, 171." -> p. 171 Tilapia andersonii)
  const body187 = "14. TILAPIA ANDERSONII.\nOreochromis andersonii.";
  const s187 = matcher.scanBlocks([body187], { includeHistorical: true, includeReview: true }, {});
  const ciText = "INDEX.\nabbreviata (Polycentropsis), 100.\nacuticeps (Tilapia), 218.\nandersonii (Chromis), 171.\n";
  const ciIdx = extractIndexCandidates({ text: ciText, blocks: [{ text: ciText, offset: 0 }] }, 525);
  const ciScan = matcher.scanBlocks([ciText], { includeHistorical: true, includeReview: true }, {});
  const xref = await crossReferenceIndexAndBody({
    indexPages: [{
      page: 525,
      blocks: [{ text: ciText, offset: 0 }],
      candidates: ciIdx.candidates.map(c => ({ ...c, epRects: [{ x: 10, y: 10, width: 40, height: 10 }] })),
      matches: ciScan.results[0].map(h => ({ hit: h, rects: [] })),
    }],
    bodyPages: [{
      page: 187,
      headings: extractBodyHeadings({ text: body187 }, 187, s187.results[0], s187.records).map(h => ({ ...h, rects: [{ x: 10, y: 10, width: 50, height: 10 }] })),
      speciesHits: [],
    }],
    pageMap: map,
    records: { ...ciScan.records, ...s187.records },
  });
  const anderson = (xref.indexHitsByPage.get(525) || []).find(h => h.crossref_page === 187);
  assert.ok(anderson, "rescues cross-genus Chromis andersonii from p. 171");
  assert.equal(({ ...ciScan.records, ...s187.records, ...xref.extraRecords })[anderson.ids[0]]?.name, "Oreochromis andersonii");
});

test("buildResearchPdf emits internal GoTo annotations for indexLinks within export range and skips out-of-range targets", async () => {
  const doc = await P.PDFDocument.create();
  doc.addPage([400, 600]);
  doc.addPage([400, 600]);
  const bytes = await doc.save();
  const viewport = {
    width: 400,
    height: 600,
    viewBox: [0, 0, 400, 600],
    convertToPdfPoint: (x, y) => [x, 600 - y],
  };
  const entries = [
    {
      number: 1,
      viewport,
      matches: [],
      indexLinks: [{ printedPage: 1, targetPage: 2, rects: [{ x: 300, y: 100, width: 20, height: 12 }] }],
    },
    { number: 2, viewport, matches: [], indexLinks: [] },
  ];

  // Full export -> should emit GoTo link on page 1
  const full = await buildResearchPdf(P, bytes, entries, {}, { start: 1, end: 2, highlights: true });
  assert.equal(full.added, 1);
  const outFull = await P.PDFDocument.load(full.bytes);
  const p1Annots = outFull.getPages()[0].node.Annots();
  assert.equal(p1Annots.size(), 1);
  const annotDict = p1Annots.lookup(0, P.PDFDict);
  assert.equal(annotDict.lookup(P.PDFName.of("Subtype")).toString(), "/Link");
  assert.ok(annotDict.lookup(P.PDFName.of("Dest")), "GoTo Dest annotation should be present");

  // Partial export (page 1 only) -> target page 2 is outside range, so omit safely
  const partial = await buildResearchPdf(P, bytes, entries, {}, { start: 1, end: 1, highlights: true });
  assert.equal(partial.added, 0);
});
