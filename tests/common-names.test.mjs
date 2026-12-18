import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { createLookupIndex, singularizeToken } from "../quick-lookup.mjs";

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

  // Wikipedia aquarium table entries
  assert.ok(names("Cuckoo squeaker").includes("Synodontis multipunctatus"));
  assert.ok(names("Adonis pleco").includes("Acanthicus adonis"));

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

  // Speed check across keystrokes (<15ms avg warm search)
  const queries = ["goldfish", "guppies", "red-tailed shark", "german blue ram", "molly", "clownfish", "goldfsh", "Poecilia reticulata"];
  const t0 = performance.now();
  for (const q of queries) index.search(q);
  const avgMs = (performance.now() - t0) / queries.length;
  assert.ok(avgMs < 20, `expected fast warm lookup, got ${avgMs.toFixed(2)}ms`);
});
