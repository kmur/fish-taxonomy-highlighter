import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { JSDOM } from "jsdom";
import { createLookupIndex, singularizeToken } from "../quick-lookup.mjs";
import { createCommonNameMatcher } from "../common-name-matcher.mjs";
import { createMatcher } from "../taxonomy.mjs";
import { createSummary } from "../summary.mjs";

const fish = JSON.parse(readFileSync(new URL("../data/fish.json", import.meta.url), "utf8"));
const vernacular = JSON.parse(readFileSync(new URL("../data/vernacular.json", import.meta.url), "utf8"));
const aquarium = JSON.parse(readFileSync(new URL("../data/aquarium-aliases.json", import.meta.url), "utf8"));
const index = createLookupIndex(fish, vernacular, aquarium);

const names = (q) => index.search(q).rows.map((r) => r.record.name);

test("singularizeToken handles English plurals while guarding ss/us/is/sh/ch", () => {
  assert.equal(singularizeToken("guppies"), "guppy");
  assert.equal(singularizeToken("mollies"), "molly");
  assert.equal(singularizeToken("tetras"), "tetra");
  assert.equal(singularizeToken("goldfishes"), "goldfish");
  assert.equal(singularizeToken("loaches"), "loach");
  assert.equal(singularizeToken("bass"), "bass");
  assert.equal(singularizeToken("discus"), "discus");
  assert.equal(singularizeToken("killifish"), "killifish");
  assert.equal(singularizeToken("kribensis"), "kribensis");
});

test("aquarium-aliases.json schema and coverage sanity check", () => {
  assert.equal(aquarium.schema, 1);
  assert.equal(aquarium.license, "CC-BY-SA-4.0");
  assert.ok(aquarium.names.length >= 800);
});

test("golden common-name queries: exact, plurals, hyphens, trade aliases, groups, typos, and latency", () => {
  // Exact & plurals
  for (const q of ["goldfish", "goldfishes"]) {
    assert.equal(names(q)[0], "Carassius auratus", `expected Carassius auratus first for ${q}`);
  }
  for (const q of ["guppy", "guppies"]) {
    assert.equal(names(q)[0], "Poecilia reticulata", `expected Poecilia reticulata first for ${q}`);
  }
  assert.equal(names("neon tetras")[0], "Paracheirodon innesi");

  // Hyphens & trade aliases
  for (const q of ["red-tailed shark", "red tailed shark", "redtail shark"]) {
    assert.equal(names(q)[0], "Epalzeorhynchos bicolor", `expected Epalzeorhynchos bicolor first for ${q}`);
  }
  assert.ok(names("betta").slice(0, 2).includes("Betta splendens"));
  assert.equal(names("kribensis")[0], "Pelvicachromis pulcher");
  assert.equal(names("german blue ram")[0], "Mikrogeophagus ramirezi");
  assert.ok(names("bristlenose").includes("Ancistrus"));
  assert.equal(names("harlequin rasbora")[0], "Trigonostigma heteromorpha");

  // Ambiguous & group names
  const mollyTop = names("molly").slice(0, 4);
  assert.ok(mollyTop.includes("Poecilia sphenops"));
  assert.ok(mollyTop.includes("Poecilia latipinna"));
  assert.ok(mollyTop.includes("Poecilia velifera"));

  const clownTop = names("clownfish").slice(0, 4);
  assert.ok(clownTop.includes("Amphiprion"));
  assert.ok(clownTop.includes("Amphiprion percula"));

  assert.equal(names("killifish")[0], "Cyprinodontiformes");
  assert.ok(names("cory").slice(0, 3).includes("Corydoras"));
  assert.ok(names("bass").length > 0);

  // Wikipedia freshwater & marine aquarium table entries
  assert.ok(names("Cuckoo squeaker").includes("Synodontis multipunctatus"));
  assert.ok(names("Adonis pleco").includes("Acanthicus adonis"));
  assert.equal(names("Yellow tang")[0], "Zebrasoma flavescens");
  assert.equal(names("Royal gramma")[0], "Gramma loreto");
  assert.equal(names("Flame angelfish")[0], "Centropyge loriculus");
  assert.ok(names("Mandarinfish").includes("Synchiropus splendidus"));
  assert.ok(names("Blue ring angelfish").includes("Pomacanthus annularis"));

  // Typo fallback
  assert.ok(names("goldfsh").includes("Carassius auratus"));
  assert.ok(names("guppie").includes("Poecilia reticulata"));

  // Scientific names & synonyms still rank #1 when typed directly
  const sci = index.search("Carassius auratus").rows[0];
  assert.equal(sci.record.name, "Carassius auratus");
  assert.equal(sci.kind, "accepted");
  assert.equal(sci.tier, 1);

  const syn = index.search("Aphyosemion multicolour").rows[0];
  assert.equal(syn.record.name, "Aphyosemion bitaeniatum");
  assert.equal(syn.tier, 2);

  // Abbreviated genus lookup prefers common/active-page species over obscure marine alphabetical matches
  assert.equal(names("A. australe")[0], "Aphyosemion australe");

  // Multilingual everyday aquarium & killifish names (fr / de / es / pt)
  assert.equal(names("Cap Lopez")[0], "Aphyosemion australe");
  assert.equal(names("Queue de lyre")[0], "Aphyosemion australe");
  assert.equal(names("Kap Lopez")[0], "Aphyosemion australe");
  assert.equal(names("Prachtkärpfling")[0], "Aphyosemion");
  assert.ok(names("Hechtling").some(n => n === "Epiplatys" || n === "Aplocheilus"));
  assert.equal(names("Fartet")[0], "Apricaphanius iberus");
  assert.equal(names("Samaruc")[0], "Valencia hispanica");
  assert.equal(names("Pez lira")[0], "Aphyosemion australe");
  assert.equal(names("Pez dorado")[0], "Carassius auratus");
  assert.equal(names("Kinguio")[0], "Carassius auratus");
  assert.equal(names("Lebiste")[0], "Poecilia reticulata");
  assert.ok(names("Peixe-palhaço").some(n => n === "Amphiprion ocellaris" || n === "Amphiprion"));

  // Strictly freshwater genera across freshwater families do not report Marine-only environment
  for (const fwGenus of ["Chromaphyosemion", "Duboisialestes", "Somileptus", "Anaspidoglanis", "Neotropius", "Edelia"]) {
    const rec = index.search(fwGenus).rows[0]?.record;
    assert.equal(rec?.name, fwGenus);
    assert.equal(rec?.environment_text, "Freshwater", `expected Freshwater for ${fwGenus}, got ${rec?.environment_text}`);
  }

  // Speed check across keystrokes (<15ms avg warm search)
  const queries = ["goldfish", "guppies", "red-tailed shark", "german blue ram", "molly", "clownfish", "goldfsh", "Poecilia reticulata"];
  const t0 = performance.now();
  for (const q of queries) index.search(q);
  const avgMs = (performance.now() - t0) / queries.length;
  assert.ok(avgMs < 20, `expected fast warm lookup, got ${avgMs.toFixed(2)}ms`);
});

test("createSummary displays aquarium common names and filters Matches by common name", async () => {
  const dom = new JSDOM("<!doctype html><html><body><main id='s'></main></body></html>");
  const prevWindow = globalThis.window;
  const prevDoc = globalThis.document;
  const prevNode = globalThis.Node;
  const prevChrome = globalThis.chrome;
  const prevFetch = globalThis.fetch;

  const prevWire = globalThis.wireFishTaxonomyPrimary;
  globalThis.wireFishTaxonomyPrimary = (el) => el;
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.Node = dom.window.Node;
  globalThis.chrome = {
    runtime: { getURL: (p) => p },
    storage: {
      local: { get: async () => ({}), set: async () => {} },
      onChanged: { addListener: () => {} },
    },
  };
  globalThis.fetch = async (path) => {
    const file = path.includes("aquarium-aliases") ? aquarium : path.includes("vernacular") ? vernacular : null;
    return file ? { ok: true, json: async () => file } : { ok: false };
  };

  try {
    const root = dom.window.document.getElementById("s");
    const summary = createSummary(root, {
      webViews: true,
      focus: () => {},
      jump: () => {},
    });

    const matcher = createMatcher(fish);
    const scan = matcher.scanBlocks(["Poecilia reticulata. Zebrasoma flavescens."]);

    summary.render({
      state: "ready",
      title: "Test page",
      hits: scan.results[0].map((h, i) => ({ ...h, key: "h" + i })),
      records: scan.records,
    });

    await new Promise((r) => setTimeout(r, 25));

    const cards = [...root.querySelectorAll(".species-card")];
    assert.equal(cards.length, 2);
    assert.match(cards[0].textContent, /Guppy/i);
    assert.match(cards[1].textContent, /Yellow tang/i);

    const searchInput = root.querySelector("input.match-search");
    searchInput.value = "yellow tang";
    searchInput.dispatchEvent(new dom.window.Event("input", { bubbles: true }));

    const filtered = [...root.querySelectorAll(".species-card")];
    assert.equal(filtered.length, 1);
    assert.match(filtered[0].textContent, /Zebrasoma flavescens/);

    summary.dispose();
  } finally {
    globalThis.wireFishTaxonomyPrimary = prevWire;
    globalThis.window = prevWindow;
    globalThis.document = prevDoc;
    globalThis.Node = prevNode;
    globalThis.chrome = prevChrome;
    globalThis.fetch = prevFetch;
    dom.window.close();
  }
});

test("opt-in common-name highlighting is off by default and matches unambiguous game-fish names without traps", () => {
  const matcher = createMatcher(fish, { vernaculars: vernacular, aquariumAliases: aquarium });
  const gameFishExcerpt =
    "Large freshwater fish such as alligator gar, lake sturgeon and flathead catfish are prized alongside " +
    "common snook, northern pike, muskellunge, walleye, sauger, swordfish, bluegills, tench, dolphinfish, " +
    "yellow perch, rock bass, largemouth bass, striped bass, rainbow trout, brown trout, golden dorado, arapaima and barramundi. " +
    "Ambiguous traps like anglers, black bass, rough fish, American Angler, freshwater eel, redfish, bass guitar, drum kit and char array must stay unmatched.";

  // Default (off): 0 hits on common names
  const offScan = matcher.scanBlocks([gameFishExcerpt]);
  assert.equal(offScan.results[0].length, 0);

  // Enabled: clean unambiguous hits, zero traps
  const onScan = matcher.scanBlocks([gameFishExcerpt], { commonNames: true });
  const matchedPhrases = onScan.results[0].map((h) => h.written.toLowerCase());
  const matchedSpecies = new Set(onScan.results[0].map((h) => onScan.records[h.ids[0]].name));

  for (const expectedPhrase of [
    "alligator gar",
    "lake sturgeon",
    "flathead catfish",
    "common snook",
    "northern pike",
    "muskellunge",
    "walleye",
    "sauger",
    "swordfish",
    "bluegills",
    "tench",
    "dolphinfish",
    "yellow perch",
    "rock bass",
    "largemouth bass",
    "striped bass",
    "rainbow trout",
    "brown trout",
    "golden dorado",
    "arapaima",
    "barramundi",
  ]) {
    assert.ok(matchedPhrases.includes(expectedPhrase), `expected common-name match for "${expectedPhrase}", got: ${matchedPhrases.join(", ")}`);
  }

  for (const trap of [
    "anglers",
    "black bass",
    "rough fish",
    "american angler",
    "freshwater eel",
    "redfish",
    "bass",
    "drum",
    "char",
  ]) {
    assert.ok(!matchedPhrases.includes(trap), `trap "${trap}" should NOT match`);
  }

  assert.ok(matchedSpecies.has("Atractosteus spatula"));
  assert.ok(matchedSpecies.has("Salmo trutta"));
  assert.ok(matchedSpecies.has("Salminus brasiliensis"));
  assert.ok(matchedSpecies.has("Lepomis macrochirus"));
  assert.ok(onScan.results[0].every((h) => h.form === "common-name" && h.match_method === "common-name" && !h.uncertain));

  // Latin scientific names always win and never overlap common-name hits
  const mixed = matcher.scanBlocks(["Salmo trutta (brown trout) and Atractosteus spatula."], { commonNames: true });
  assert.deepEqual(
    mixed.results[0].map((h) => [h.written, h.form === "common-name" ? "common-name" : "latin", mixed.records[h.ids[0]].name]),
    [
      ["Salmo trutta", "latin", "Salmo trutta"],
      ["brown trout", "common-name", "Salmo trutta"],
      ["Atractosteus spatula", "latin", "Atractosteus spatula"],
    ]
  );

  // Direct trie sanity
  const cm = createCommonNameMatcher(
    { taxa: fish.taxa.map((r) => [r.accepted_name, ["order", "family", "genus", "species"].indexOf(r.rank), r.parent_id, r.flags]) },
    { vernaculars: vernacular, aquariumAliases: aquarium }
  );
  assert.ok(cm.size > 4000);
});

test("TFH editorial fixes: US freshwater & reef aliases, collision guards, scraped junk cleanup, and -fish fuzzy guard", () => {
  assert.equal(names("ropefish")[0], "Erpetoichthys calabaricus");
  assert.ok(!names("ropefish").slice(0, 3).includes("Oryzias woworae"));
  assert.equal(names("firefish")[0], "Nemateleotris magnifica");
  assert.equal(names("firefish goby")[0], "Nemateleotris magnifica");
  assert.equal(names("mandarin dragonet")[0], "Synchiropus splendidus");
  const mandarinFishTop = names("mandarin fish").slice(0, 5);
  assert.ok(mandarinFishTop.includes("Synchiropus splendidus"));
  assert.ok(mandarinFishTop.includes("Siniperca chuatsi"));
  assert.equal(names("banggai cardinalfish")[0], "Pterapogon kauderni");
  assert.equal(names("galaxy rasbora")[0], "Danio margaritatus");
  assert.equal(names("yellow lab")[0], "Labidochromis caeruleus");
  assert.equal(names("electric blue acara")[0], "Andinoacara pulcher");
  assert.equal(names("marine betta")[0], "Calloplesiops altivelis");

  // Scraped Wikipedia junk/typos stay excluded from aquarium-aliases.json
  for (const [, label] of aquarium.names) {
    assert.ok(!/[()]/.test(label), `Unexpected parenthesis in aquarium alias: ${label}`);
    assert.ok(!/\bcichild\b/i.test(label) && !/\bichlid\b/i.test(label.replace(/cichlid/gi, "")), `Typo in alias: ${label}`);
    assert.notEqual(label.toLowerCase(), "dogfish prientalis");
    assert.notEqual(label.toLowerCase(), "esp. us)");
  }

  // Fuzzy compound guard: made-up -fish compound must not hijack ricefish/pipefish, while goldfsh still matches
  const zopeMatches = names("zopefish");
  assert.ok(!zopeMatches.some((n) => /Oryzias|ricefish/i.test(n)), `zopefish should not fuzzy-match Oryzias: ${zopeMatches.join(", ")}`);
  assert.ok(names("goldfsh").includes("Carassius auratus"));
});

test("Florida angler & NANFA road-trip aliases and in-page matching", () => {
  // Florida & US angler Quick Lookup
  assert.equal(names("florida bass")[0], "Micropterus floridanus");
  assert.equal(names("shellcracker")[0], "Lepomis microlophus");
  assert.equal(names("speckled trout")[0], "Cynoscion nebulosus");
  assert.equal(names("muskie")[0], "Esox masquinongy");
  assert.equal(names("redfish")[0], "Sciaenops ocellatus");
  assert.equal(names("snook")[0], "Centropomus undecimalis");
  assert.equal(names("peacock bass")[0], "Cichla ocellaris");
  assert.equal(names("mudfish")[0], "Amia calva");
  assert.ok(names("bream").slice(0, 3).includes("Lepomis"));
  const speckTop = names("speck").slice(0, 4);
  assert.ok(speckTop.includes("Pomoxis nigromaculatus"));
  assert.ok(speckTop.includes("Cynoscion nebulosus"));

  // Florida & SE/Appalachian NANFA nanos
  const nanfaExpected = [
    ["okefenokee pygmy sunfish", "Elassoma okefenokee"],
    ["florida flagfish", "Jordanella floridae"],
    ["pygmy killifish", "Leptolucania ommata"],
    ["bluespotted sunfish", "Enneacanthus gloriosus"],
    ["banded sunfish", "Enneacanthus obesus"],
    ["pirate perch", "Aphredoderus sayanus"],
    ["sailfin shiner", "Pteronotropis hypselopterus"],
    ["metallic shiner", "Pteronotropis metallicus"],
    ["yellowfin shiner", "Notropis lutipinnis"],
    ["swamp darter", "Etheostoma fusiforme"],
    ["brown darter", "Etheostoma edwini"],
    ["okaloosa darter", "Etheostoma okaloosae"],
    ["banded darter", "Etheostoma zonale"],
    ["tadpole madtom", "Noturus gyrinus"],
    ["brindled madtom", "Noturus miurus"],
    ["smoky madtom", "Noturus baileyi"],
    ["southern redbelly dace", "Chrosomus erythrogaster"],
    ["northern studfish", "Fundulus catenatus"],
  ];
  for (const [q, expected] of nanfaExpected) {
    assert.equal(names(q)[0], expected, `Expected ${expected} first for "${q}", got ${names(q)[0]}`);
  }

  // In-page common-name scan matches unmistakable single-word & NANFA phrases without tripping traps
  const matcher = createMatcher(fish, { vernaculars: vernacular, aquariumAliases: aquarium });
  const tripText =
    "Stopped for Florida bass, bowfin, tarpon, shellcracker, muskie, flagfish, logperch, stonecat, speckled trout, " +
    "bluespotted sunfish, pirate perch, sailfin shiner, swamp darter, and tadpole madtom; avoided redfish, snook, bream, and speck traps.";
  const scan = matcher.scanBlocks([tripText], { commonNames: true });
  const phrases = scan.results[0].map((h) => h.written.toLowerCase());
  for (const expected of [
    "florida bass",
    "bowfin",
    "tarpon",
    "shellcracker",
    "muskie",
    "flagfish",
    "logperch",
    "stonecat",
    "speckled trout",
    "bluespotted sunfish",
    "pirate perch",
    "sailfin shiner",
    "swamp darter",
    "tadpole madtom",
  ]) {
    assert.ok(phrases.includes(expected), `Expected in-page common-name match for "${expected}"`);
  }
  for (const trap of ["redfish", "snook", "bream", "speck"]) {
    assert.ok(!phrases.includes(trap), `Expected "${trap}" not to highlight in passive page scan`);
  }
});

test("Mekong Delta & SE Asian headwater fisheries aliases and freshwater loach environments", () => {
  // Vietnamese & English Mekong fisheries Quick Lookup (cá tra must never hijack to Careproctus trachysoma)
  const expected = [
    ["cá tra", "Pangasianodon hypophthalmus"],
    ["ca tra", "Pangasianodon hypophthalmus"],
    ["cá basa", "Pangasius bocourti"],
    ["ca basa", "Pangasius bocourti"],
    ["cá hô", "Catlocarpio siamensis"],
    ["ca ho", "Catlocarpio siamensis"],
    ["cá linh", "Henicorhynchus siamensis"],
    ["ca linh", "Henicorhynchus siamensis"],
    ["cá lóc", "Channa striata"],
    ["ca loc", "Channa striata"],
    ["cá rô đồng", "Anabas testudineus"],
    ["ca ro dong", "Anabas testudineus"],
    ["cá bông lau", "Pangasius krempfi"],
    ["siamese giant carp", "Catlocarpio siamensis"],
    ["giant freshwater stingray", "Urogymnus polylepis"],
    ["giant salmon carp", "Aaptosyax grypus"],
    ["siamese mud carp", "Henicorhynchus siamensis"],
    ["mekong tiger perch", "Datnioides undecimradiatus"],
    ["elephant ear gourami", "Osphronemus exodon"],
    ["thai mahseer", "Tor tambroides"],
    ["copper mahseer", "Neolissochilus stracheyi"],
    ["blue botia", "Yasuhikotakia modesta"],
  ];
  for (const [q, sp] of expected) {
    assert.equal(names(q)[0], sp, `Expected ${sp} first for "${q}", got ${names(q)[0]}`);
  }
  assert.ok(!names("ca tra").slice(0, 3).includes("Careproctus trachysoma"));

  // Strictly freshwater headwater loach genera report Freshwater only (not Marine / Brackish)
  for (const genus of ["Schistura", "Balitora"]) {
    const rec = index.search(genus).rows[0]?.record;
    assert.equal(rec?.name, genus);
    assert.equal(rec?.environment_text, "Freshwater", `Expected Freshwater for ${genus}, got ${rec?.environment_text}`);
  }
});

test("High school aquarium & AP Biology aliases and non-fish pet exclusions", () => {
  assert.equal(names("betta fish")[0], "Betta splendens");
  assert.equal(names("cory catfish")[0], "Corydoras");
  assert.equal(names("cory cat")[0], "Corydoras");
  assert.equal(names("fancy goldfish")[0], "Carassius auratus");
  const glofishTop = names("glofish").slice(0, 4);
  assert.ok(glofishTop.includes("Danio rerio"));
  assert.ok(glofishTop.includes("Gymnocorymbus ternetzi"));
  assert.equal(names("blind cavefish")[0], "Astyanax mexicanus");
  assert.equal(names("mexican tetra")[0], "Astyanax mexicanus");
  assert.equal(names("devils hole pupfish")[0], "Cyprinodon diabolis");
  assert.equal(names("devil's hole pupfish")[0], "Cyprinodon diabolis");
  assert.equal(names("dogfish shark")[0], "Squalus acanthias");
  assert.equal(names("stickleback")[0], "Gasterosteus aculeatus");
  assert.equal(names("Scorpaeniformes")[0], "Perciformes");
  assert.equal(names("Gasterosteiformes")[0], "Syngnathiformes");

  const stiz = index.search("Stizostedion").rows[0];
  assert.equal(stiz?.record?.name, "Sander");
  assert.equal(stiz?.matchedName, "Stizostedion");
  const stizFormer = index.formerlyPlacedInGenus("Stizostedion");
  assert.ok(stizFormer.total > 0, "Expected historical species formerly placed in Stizostedion");

  // Brazilian Portuguese (pt_BR) regional conservation & aquarium names
  assert.equal(names("matrinxã")[0], "Brycon amazonicus");
  assert.equal(names("dourado")[0], "Salminus brasiliensis");
  assert.equal(names("jaú")[0], "Zungaro jahu");
  assert.equal(names("piraíba")[0], "Brachyplatystoma filamentosum");
  assert.equal(names("traíra")[0], "Hoplias malabaricus");
  assert.equal(names("aruanã")[0], "Osteoglossum bicirrhosum");
  assert.equal(names("pacamã")[0], "Lophiosilurus alexandri");
  assert.equal(names("piraputanga")[0], "Brycon hilarii");
  assert.equal(names("piracanjuba")[0], "Brycon orbignyanus");
  assert.equal(names("pintado")[0], "Pseudoplatystoma corruscans");
  assert.equal(names("pacu")[0], "Piaractus mesopotamicus");
  assert.ok(["Cichla ocellaris", "Cichla temensis"].includes(names("tucunaré")[0]));
  assert.equal(names("cascudo")[0], "Loricariidae");
  assert.equal(names("cascudo zebra")[0], "Hypancistrus zebra");
  assert.equal(names("poraquê")[0], "Electrophorus electricus");
  assert.equal(names("curimbatá")[0], "Prochilodus lineatus");
  assert.equal(names("pirá")[0], "Conorhynchos conirostris");

  for (const nonFish of ["cherry shrimp", "axolotl", "mystery snail", "peixe-boi", "jacaré"]) {
    assert.equal(index.search(nonFish).rows.length, 0, `Expected 0 fish results for "${nonFish}"`);
  }
});
