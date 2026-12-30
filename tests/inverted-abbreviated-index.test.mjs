import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createMatcher } from "../taxonomy.mjs";

const matcher = createMatcher(JSON.parse(readFileSync(new URL("../data/fish.json", import.meta.url))));

test("inverted abbreviated-genus index: prefix abbreviations with optional tags and page numbers", () => {
  const lines = [
    "abbreviatus Proc.",
    "plumosis Proc.",
    "accorsii Austrol. (O)",
    "acuticaudatus Ep.",
    "alvarezi Cyp. (O)",
    "bertholdi Scr. (O)",
    "iberus Apr. (O)",
    "reticulata Po. (V)",
    "elegans Riv., 42."
  ];
  const r = matcher.scanBlocks(lines, { context: true });
  const got = r.results.map(hits => {
    const sp = hits.filter(h => !h.uncertain && r.records[h.ids[0]]?.rank === "species");
    return sp.length ? r.records[sp[0].ids[0]].name : null;
  });
  assert.deepEqual(got, [
    "Procatopus similis",
    "Procatopus aberrans",
    "Austrolebias accorsii",
    "Epiplatys spilargyreius",
    "Cyprinodon alvarezi",
    "Scriptaphyosemion bertholdi",
    "Apricaphanius iberus",
    "Poecilia reticulata",
    "Cynodonichthys elegans"
  ]);
  assert.equal(lines[2].slice(r.results[2][0].start, r.results[2][0].end), "accorsii Austrol.");
  assert.equal(lines[8].slice(r.results[8][0].start, r.results[8][0].end), "elegans Riv.");
});

test("single-letter initials use whole-page genus context even when full genera appear later", () => {
  const blocks = [
    "abacinum A. (O)",
    "albertinensis N. (O)",
    "australe A. (O)",
    "furzeri N. (O)",
    "Aphyosemion",
    "Nothobranchius"
  ];
  const r = matcher.scanBlocks(blocks, { context: true });
  const got = blocks.slice(0, 4).map((_, i) => {
    const sp = r.results[i].filter(h => !h.uncertain && r.records[h.ids[0]]?.rank === "species");
    return sp.length ? r.records[sp[0].ids[0]].name : null;
  });
  assert.deepEqual(got, [
    "Aphyosemion abacinum",
    "Nothobranchius albertinensis",
    "Aphyosemion australe",
    "Nothobranchius furzeri"
  ]);
});

test("suppresses false standalone genus matches on abbreviated tokens like Argo.", () => {
  const blocks = [
    "adrianae Argo. (O)",
    "guarani Argo. (O)",
    "Argolebias"
  ];
  const r = matcher.scanBlocks(blocks, { context: true });
  for (const idx of [0, 1]) {
    const hits = r.results[idx];
    assert.equal(hits.length, 1);
    assert.equal(hits[0].uncertain, false);
    assert.equal(hits[0].match_method, "inverted-abbreviation");
    assert.equal(r.records[hits[0].ids[0]].rank, "species");
  }
  assert.equal(r.records[r.results[0][0].ids[0]].name, "Argolebias adrianae");
  assert.equal(r.records[r.results[1][0].ids[0]].name, "Argolebias guarani");
});

test("contracted abbreviations resolve cleanly without false subsequence hits on valid prefixes", () => {
  const blocks = [
    "amieti Fp. (O)",
    "dispar Aphops. (O)",
    "bensonii Aply.",
    "airebejensis Aphops.",
    "ferruginea Xota.",
    "affinis Matil. (O)",
    "affinis Ores. (O)",
    "Aphaniops",
    "Aplocheilichthys",
    "Fundulopanchax",
    "Matilebias",
    "Orestias",
    "Xenotaenia"
  ];
  const r = matcher.scanBlocks(blocks, { context: true });
  assert.equal(r.records[r.results[0][0].ids[0]].name, "Fundulopanchax amieti");
  assert.equal(r.results[0][0].uncertain, false);
  assert.equal(r.records[r.results[1][0].ids[0]].name, "Aphaniops dispar");
  assert.equal(r.results[1][0].uncertain, false);
  assert.equal(r.records[r.results[2][0].ids[0]].name, "Aplocheilichthys spilauchen");
  assert.equal(r.results[2][0].uncertain, false);
  assert.equal(r.records[r.results[3][0].ids[0]].name, "Aphaniops dispar");
  assert.equal(r.results[3][0].uncertain, false);
  // ferruginea Xota. uses Latin ending variation + contracted accepted genus -> Review
  assert.equal(r.records[r.results[4][0].ids[0]].name, "Xenotoca variata");
  assert.equal(r.results[4][0].uncertain, true);
  // Matil. and Ores. are valid prefixes of real genera (Matilebias, Orestias),
  // so they must NEVER falsely subsequence-match unrelated genera for affinis.
  assert.equal(r.results[5].length, 0);
  assert.equal(r.results[6].length, 0);
});

test("accepted-genus fallback resolves synonyms listed under newer genus abbreviations", () => {
  const blocks = [
    "aksaranus Anat.",
    "altissima Po. (V)",
    "bonairensis K.",
    "analis Platy.",
    "Anatolichthys",
    "Kryptolebias",
    "Platypanchax",
    "Poecilia"
  ];
  const r = matcher.scanBlocks(blocks, { context: true });
  assert.deepEqual(
    [0, 1, 2, 3].map(i => r.records[r.results[i][0].ids[0]].name),
    [
      "Anatolichthys anatoliae",
      "Poecilia sphenops",
      "Kryptolebias marmoratus",
      "Platypanchax modestus"
    ]
  );
  for (const i of [0, 1, 2, 3]) assert.equal(r.results[i][0].uncertain, false);
});

test("author-disambiguated inverted entries handle author tokens between epithet and abbreviation", () => {
  const blocks = [
    "caeruleum Meinken A.",
    "caeruleus Boulenger Fp.",
    "dominicensis Evermann & Clark Po.",
    "dominicensis Valenciennes Po. (V)",
    "modesta Ahl Gamb.",
    "petenensis GüntherP Po. (V)",
    "Aphyosemion",
    "Fundulopanchax",
    "Gambusia",
    "Poecilia"
  ];
  const r = matcher.scanBlocks(blocks, { context: true });
  assert.equal(r.records[r.results[0][0].ids[0]].name, "Fundulopanchax sjostedti");
  assert.equal(r.records[r.results[1][0].ids[0]].name, "Fundulopanchax sjostedti");
  assert.equal(r.records[r.results[2][0].ids[0]].name, "Limia dominicensis");
  assert.equal(r.records[r.results[3][0].ids[0]].name, "Limia dominicensis");
  // Gambusia modesta is a homonym shared by 2 accepted species -> Review
  assert.equal(r.results[4][0].uncertain, true);
  assert.ok(r.results[4][0].ids.length >= 2);
  assert.equal(r.records[r.results[5][0].ids[0]].name, "Poecilia petenensis");
  assert.equal(blocks[0].slice(r.results[0][0].start, r.results[0][0].end), "caeruleum Meinken A.");
  assert.equal(blocks[2].slice(r.results[2][0].start, r.results[2][0].end), "dominicensis Evermann & Clark Po.");
});

test("paginated alphabetical index disambiguates non-local abbreviations via dominant order", () => {
  // Only A-genera appear on page A (5+ Cyprinodontiformes genera), yet Po. entries resolve via dominant order.
  const blocks = [
    "Adinia",
    "Alfaro",
    "Allodontichthys",
    "Anableps",
    "Aphyosemion",
    "Aplocheilus",
    "reticulata Po. (V)",
    "elegans Po. (V)"
  ];
  const r = matcher.scanBlocks(blocks, { context: true });
  assert.equal(r.records[r.results[6][0].ids[0]].name, "Poecilia reticulata");
  assert.equal(r.results[6][0].uncertain, false);
  assert.equal(r.records[r.results[7][0].ids[0]].name, "Poecilia elegans");
  assert.equal(r.results[7][0].uncertain, false);
});

test("ambiguous inverted entries are routed to review rather than guessing", () => {
  const blocks = [
    "zebra F.",
    "elegans Cyn.",
    "Fundulus",
    "Nothobranchius",
    "Cynolebias",
    "Cynodonichthys"
  ];
  const r = matcher.scanBlocks(blocks, { context: true });

test("an inverted entry for an accepted name is matched, with a note of the species it is also a synonym of", () => {
  const r = matcher.scanBlocks(["eggersi N. (O)", "elegans Cyn.", "Nothobranchius", "Cynolebias", "Cynodonichthys"], { context: true });
  const hit = r.results[0][0];
  assert.equal(hit.uncertain, false);
  assert.equal(r.records[hit.ids[0]].name, "Nothobranchius eggersi");
  assert.deepEqual(hit.also_synonym_of, ["Nothobranchius nikiforovi"]);
});
  assert.equal(r.results[0][0].uncertain, true);
  assert.ok(r.results[0][0].ids.length >= 2);
  assert.equal(r.results[1][0].uncertain, true);
  assert.ok(r.results[1][0].ids.length >= 2);
});

test("ordinary prose and non-taxonomic abbreviations never trigger false positives", () => {
  const prose = [
    "minor St.",
    "major Dr.",
    "silver Feb.",
    "black Inc.",
    "long Fig.",
    "minor A.",
    "alpha B.",
    "collected by Smith, J.",
    "This is a fish in U.S.",
    "species nov.",
    "et al.",
    "in a.m.",
    "elegans is found in Africa."
  ];
  for (const line of prose) {
    const r = matcher.scanBlocks([line], { context: true });
    assert.equal(r.results[0].length, 0, `Expected 0 hits for prose line: ${line}`);
  }
});

test("inverted abbreviated index does not trigger when context matching is disabled", () => {
  const r = matcher.scanBlocks(["accorsii Austrol. (O)", "abacinum A. (O)", "Aphyosemion"], { context: false });
  assert.equal(r.results[0].length, 0);
  assert.equal(r.results[1].length, 0);
});

test("collectGenera helper filters candidate words to valid non-geographic genera", () => {
  const found = matcher.collectGenera(["Aphyosemion", "Angola", "Argentina", "Bogusgenus", "Nothobranchius", "Fundulopanchax"]);
  assert.ok(found.includes("Aphyosemion"));
  assert.ok(found.includes("Nothobranchius"));
  assert.ok(found.includes("Fundulopanchax"));
  assert.ok(!found.includes("Angola"));
  assert.ok(!found.includes("Argentina"));
  assert.ok(!found.includes("Bogusgenus"));
});
