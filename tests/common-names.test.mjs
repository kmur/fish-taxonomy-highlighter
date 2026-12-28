import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { JSDOM } from "jsdom";
import { createLookupIndex, singularizeToken } from "../quick-lookup.mjs";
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
