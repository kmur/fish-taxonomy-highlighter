import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import vm from "node:vm";

import "../reference-links.js";
import { documentCsv, basinMapLocalitiesCsv } from "../document-export.mjs";
import {
  BASINMAP_ENABLED_KEY,
  BASINMAP_SYNC_KEY,
  BASINMAP_TARGET_KEY,
  BASINMAP_CACHE_KEY,
  BASINMAP_ORIGIN,
  DEFAULT_PAUSED_ORIGINS,
  DEFAULT_PAUSED_APPLIED_KEY,
  isBasinMapFeatureAvailable,
  isBasinMapDefaultPrimary,
  isFreshwaterFishRecord,
  normalizeBasinMapTarget,
  getBasinMapSiteOrigin,
  setActiveBasinMapTarget,
  isBasinMapSiteUrl,
  applyDefaultPausedSites,
  lookupBasinMapSpecies,
  lookupBasinMapTaxon,
  matchesBasinMapFilter,
  buildGenusPageUrl,
  buildHabitatPageUrl,
  buildComparePageUrl,
  buildMultiSpeciesMapUrl,
  buildBasinMapSearchUrl,
  buildBasinMapEmbedUrl,
  formatBasinMapEmbedHtml,
  formatBasinMapSummary,
  formatBasinMapTaxonSummary,
  formatTaxonCitation,
  loadBasinMapState,
  syncBasinMapSnapshot,
  installBasinMapExternalProvider,
} from "../basinmap-bridge.mjs";

function loadJson(rel) {
  return JSON.parse(readFileSync(new URL("../" + rel, import.meta.url), "utf8"));
}

test("bundled BasinMap snapshot matches DATA_SOURCES.json and expected species schema", () => {
  const sources = loadJson("DATA_SOURCES.json");
  const bytes = readFileSync(new URL("../" + sources.basinmap.path, import.meta.url));
  const sha = createHash("sha256").update(bytes).digest("hex");
  assert.equal(sha, sources.basinmap.sha256);
  assert.equal(bytes.length, sources.basinmap.byte_count);

  const doc = JSON.parse(bytes.toString("utf8"));
  assert.equal(doc.schema, "basinmap-species-maps/1");
  assert.ok(doc.maps.length >= 5);

  const fl4m = lookupBasinMapSpecies(doc, "FL4M");
  assert.ok(fl4m);
  assert.equal(fl4m.name, "Aphyosemion australe");
  assert.ok(fl4m.records > 0 && fl4m.basins > 1);
  assert.equal(fl4m.singleBasin, false);
  assert.equal(fl4m.primaryUrl, "https://staging.basinmap.org/?species=FL4M");
  assert.equal(fl4m.habitatUrl, "https://staging.basinmap.org/habitat?species=FL4M");

  const carp = lookupBasinMapSpecies(doc, "33HRJ");
  assert.ok(carp);
  assert.equal(carp.invasiveWatch, true);
  assert.equal(carp.invasiveUrl, "https://staging.basinmap.org/?dataset=invasive-watch&report=species&species=33HRJ");
});

test("lookupBasinMapSpecies handles single-basin, sensitive flags, and non-default maps", () => {
  const doc = {
    schema: "basinmap-species-maps/1",
    generated_at: "2026-12-13T00:00:00Z",
    maps: [
      { id: "cichlidae", title: "Cichlids" },
      { id: "default", title: "Killifish" },
      { id: "invasive-watch", title: "Invasive watch" },
    ],
    species: {
      RARE1: ["Rare cichlid", [[0, 12, 1]], { sensitive: 1, iucn: "CR" }],
      INV2: ["Nile tilapia", [[0, 5000, 120], [2, 5000, 120]]],
    },
  };

  const rare = lookupBasinMapSpecies(doc, "RARE1");
  assert.equal(rare.singleBasin, true);
  assert.equal(rare.sensitive, true);
  assert.equal(rare.iucn, "CR");
  assert.equal(rare.invasiveWatch, false);
  assert.equal(rare.primaryUrl, "https://staging.basinmap.org/?dataset=cichlidae&report=species&species=RARE1");

  const inv = lookupBasinMapSpecies(doc, "INV2");
  assert.equal(inv.invasiveWatch, true);
  assert.equal(inv.invasiveUrl, "https://staging.basinmap.org/?dataset=invasive-watch&report=species&species=INV2");
  assert.equal(lookupBasinMapSpecies(doc, "MISSING"), null);
});

test("formatBasinMapSummary handles singular, plural, zero records, and i18n translation", () => {
  assert.equal(formatBasinMapSummary({ records: 0, basins: 0 }), "BasinMap checklist · 0 GBIF records");
  assert.equal(formatBasinMapSummary({ records: 1, basins: 1 }), "1 GBIF record · 1 basin");
  assert.equal(formatBasinMapSummary({ records: 1, basins: 4 }), "1 GBIF record · 4 basins");
  assert.equal(formatBasinMapSummary({ records: 19, basins: 1 }), "19 GBIF records · 1 basin");
  assert.equal(formatBasinMapSummary({ records: 38, basins: 10 }), "38 GBIF records · 10 basins");
  assert.equal(
    formatBasinMapSummary({ records: 5, basins: 1 }, (k) => k.replace("GBIF records", "REG").replace("basin", "BAS")),
    "5 REG · 1 BAS"
  );
});

test("formatTaxonCitation builds CoL XR citation with clean fallback when authorship is absent", () => {
  assert.equal(
    formatTaxonCitation({ name: "Aphyosemion australe", col_id: "FL4M", col: "https://www.catalogueoflife.org/data/taxon/FL4M" }),
    "Aphyosemion australe — Catalogue of Life 2026-10-16 XR (https://doi.org/10.48580/dgzlf) (https://www.catalogueoflife.org/data/taxon/FL4M)"
  );
  assert.equal(
    formatTaxonCitation({ accepted_name: "Aphyosemion australe", authorship: "(Rachow, 1921)", col_id: "FL4M" }),
    "Aphyosemion australe (Rachow, 1921) — Catalogue of Life 2026-10-16 XR (https://doi.org/10.48580/dgzlf) (https://www.catalogueoflife.org/data/taxon/FL4M)"
  );
  assert.equal(formatTaxonCitation({}), "");
});

test("BasinMap external provider is opt-in and only attaches when enabled", async () => {
  const prevProviders = globalThis.fthExternalProviders;
  try {
    let state = { enabled: false, doc: loadJson("data/basinmap-species.json") };
    installBasinMapExternalProvider(() => state);

    const record = {
      id: 1,
      rank: "species",
      name: "Aphyosemion australe",
      col_id: "FL4M",
      col: "https://www.catalogueoflife.org/data/taxon/FL4M",
    };

    const offLinks = globalThis.fthBuildTaxonExternalLinks(record);
    assert.equal(offLinks.some((l) => l.sourceKey === "basinmap"), false);

    state = { enabled: true, doc: state.doc };
    const onLinks = globalThis.fthBuildTaxonExternalLinks(record);
    const bmLink = onLinks.find((l) => l.sourceKey === "basinmap");
    assert.deepEqual(bmLink, {
      label: "BasinMap",
      url: "https://staging.basinmap.org/?species=FL4M",
      sourceKey: "basinmap",
    });

    const marineLinks = globalThis.fthBuildTaxonExternalLinks({ ...record, col_id: "UNKNOWN" });
    assert.equal(marineLinks.some((l) => l.sourceKey === "basinmap"), false);
  } finally {
    globalThis.fthExternalProviders = prevProviders;
  }
});

test("loadBasinMapState defaults to enabled with bundled snapshot, respects false toggle, and requires optional permission to sync", async () => {
  const store = {};
  const bundledDoc = loadJson("data/basinmap-species.json");
  const prevFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url).endsWith("data/basinmap-species.json")) {
      return { ok: true, json: async () => bundledDoc };
    }
    throw new Error("Unexpected network fetch: " + url);
  };
  try {
    const fakeChrome = {
      runtime: { getURL: (p) => "chrome-extension://test/" + p },
      permissions: { contains: async ({ origins }) => origins[0] === BASINMAP_ORIGIN && allowPerm },
      storage: {
        local: {
          get: async (keys) => Object.fromEntries((Array.isArray(keys) ? keys : [keys]).map((k) => [k, store[k]])),
          set: async (vals) => Object.assign(store, vals),
        },
      },
    };

    let allowPerm = false;
    const initState = await loadBasinMapState(fakeChrome);
    assert.equal(initState.enabled, true);
    assert.equal(initState.source, "bundled");
    assert.equal(lookupBasinMapSpecies(initState.doc, "FL4M").records, 38);

    store[BASINMAP_ENABLED_KEY] = false;
    const disabledState = await loadBasinMapState(fakeChrome);
    assert.equal(disabledState.enabled, false);
    assert.equal(disabledState.doc, null);

    let fetchCalls = 0;
    const denied = await syncBasinMapSnapshot(fakeChrome, {
      fetchFn: async () => {
        fetchCalls += 1;
        throw new Error("Should not fetch without permission");
      },
    });
    assert.deepEqual(denied, { ok: false, error: "permission-denied" });
    assert.equal(fetchCalls, 0);

    allowPerm = true;
    const syncedDoc = {
      schema: "basinmap-species-maps/1",
      generated_at: "2026-12-13T12:00:00Z",
      maps: [{ id: "default", title: "Killifish" }],
      species: { FL4M: ["Aphyosemion australe", [[0, 42, 11]]] },
    };
    const synced = await syncBasinMapSnapshot(fakeChrome, {
      fetchFn: async () => ({ ok: true, status: 200, json: async () => syncedDoc }),
    });
    assert.equal(synced.ok, true);
    assert.ok(store[BASINMAP_CACHE_KEY]);

    store[BASINMAP_ENABLED_KEY] = true;
    store[BASINMAP_SYNC_KEY] = true;
    const activeState = await loadBasinMapState(fakeChrome);
    assert.equal(activeState.enabled, true);
    assert.equal(activeState.source, "synced");
    assert.equal(lookupBasinMapSpecies(activeState.doc, "FL4M").records, 42);
  } finally {
    globalThis.fetch = prevFetch;
  }
});

test("buildMultiSpeciesMapUrl groups cross-map species cleanly without overlay flooding and deduplicates keys", () => {
  const doc = loadJson("data/basinmap-species.json");
  assert.equal(buildMultiSpeciesMapUrl(doc, ["UNKNOWN"]), null);

  const one = buildMultiSpeciesMapUrl(doc, ["FL4M", "UNKNOWN", "FL4M"]);
  assert.equal(one.count, 1);
  assert.equal(one.groups.length, 1);
  assert.equal(one.url, "https://staging.basinmap.org/?species=FL4M");

  const multi = buildMultiSpeciesMapUrl(doc, ["FL4M", "D559C", "33HRJ", "FL4M"]);
  assert.equal(multi.totalCovered, 3);
  assert.equal(multi.count, 2);
  assert.equal(multi.datasetId, "default");
  assert.deepEqual(multi.overlays, []);
  assert.equal(multi.multiMap, true);
  assert.equal(multi.url, "https://staging.basinmap.org/?species=FL4M,D559C");
  assert.equal(multi.groups.length, 2);
  assert.equal(multi.groups[0].datasetId, "default");
  assert.equal(multi.groups[1].datasetId, "cyprinidae");
  assert.equal(multi.groups[1].url, "https://staging.basinmap.org/?dataset=cyprinidae&report=species&species=33HRJ");

  const crossWithAllFishes = {
    schema: "basinmap-species-maps/1",
    maps: [
      { id: "default", title: "Killifish" },
      { id: "cyprinidae", title: "Cyprinids" },
      { id: "all_fishes", title: "All fishes together" },
    ],
    species: {
      FL4M: ["Aphyosemion australe", [[0, 38, 10]]],
      "33HRJ": ["Cyprinus carpio", [[1, 321826, 2262]]],
    },
  };
  const cross = buildMultiSpeciesMapUrl(crossWithAllFishes, ["FL4M", "33HRJ"]);
  assert.equal(cross.datasetId, "all_fishes");
  assert.equal(cross.url, "https://staging.basinmap.org/?dataset=all_fishes&species=FL4M,33HRJ");
});

test("lookupBasinMapTaxon covers genera/families including killifish & NA native families and builds embed HTML cleanly", () => {
  const doc = loadJson("data/basinmap-species.json");
  const genus = lookupBasinMapTaxon(doc, { rank: "genus", name: "Aphyosemion" });
  assert.ok(genus && genus.speciesCount > 5 && genus.records > 100);
  assert.equal(genus.primaryMapId, "default");
  assert.equal(genus.primaryUrl, "https://staging.basinmap.org/genus?name=Aphyosemion");

  const family = lookupBasinMapTaxon(doc, { rank: "family", name: "Cichlidae" });
  assert.ok(family && family.speciesCount > 500);
  assert.equal(family.primaryMapId, "cichlidae");
  assert.equal(family.primaryUrl, "https://staging.basinmap.org/?dataset=cichlidae&taxon=family%3ACichlidae");

  for (const [famName, expectedDs] of [
    ["Nothobranchiidae", "default"],
    ["Rivulidae", "default"],
    ["Fundulidae", "default"],
    ["Cyprinodontidae", "default"],
    ["Goodeidae", "default"],
    ["Poeciliidae", "default"],
    ["Ictaluridae", "siluriformes"],
    ["Cottidae", "sculpins"],
    ["Esocidae", "esociformes"],
  ]) {
    const fHit = lookupBasinMapTaxon(doc, { rank: "family", name: famName });
    assert.ok(fHit && fHit.primaryMapId === expectedDs, `Expected ${famName} -> ${expectedDs}, got ${JSON.stringify(fHit)}`);
    assert.match(fHit.primaryUrl, new RegExp(`taxon=family%3A${famName}`));
  }

  const sp = lookupBasinMapSpecies(doc, "FL4M");
  assert.equal(buildBasinMapEmbedUrl(sp), "https://staging.basinmap.org/?embed=1&taxon=species%3AAphyosemion%20australe");
  const html = formatBasinMapEmbedHtml(genus);
  assert.match(html, /^<iframe src="https:\/\/staging\.basinmap\.org\/\?embed=1&amp;taxon=genus%3AAphyosemion"/);
  assert.match(html, /referrerpolicy="no-referrer"/);
});

test("documentCsv appends BasinMap columns when basinMapDoc is supplied", () => {
  const doc = loadJson("data/basinmap-species.json");
  const records = {
    1: {
      id: 1,
      rank: "species",
      name: "Aphyosemion australe",
      accepted_name: "Aphyosemion australe",
      col_id: "FL4M",
      col: "https://www.catalogueoflife.org/data/taxon/FL4M",
      lineage: [],
      external_links: [],
    },
  };
  const hits = [{ ids: [1], written: "Aphyosemion australe", form: "accepted", uncertain: false, key: "h1" }];

  const withoutBm = documentCsv(hits, records, { title: "Test" });
  assert.equal(withoutBm.includes("BasinMap URL"), false);

  const withBm = documentCsv(hits, records, { title: "Test", basinMapDoc: doc });
  const lines = withBm.trim().split("\r\n");
  assert.equal(lines.length, 2);
  assert.match(lines[0], /,"BasinMap URL","BasinMap GBIF records","BasinMap basins \(L6\)","BasinMap flags"$/);
  assert.match(lines[1], /,"https:\/\/staging\.basinmap\.org\/\?species=FL4M","38","10",""/);
});

test("matchesBasinMapFilter and basinMapLocalitiesCsv support filter modes and locality uploads", () => {
  const doc = loadJson("data/basinmap-species.json");
  const killi = { id: 1, rank: "species", name: "Aphyosemion australe", accepted_name: "Aphyosemion australe", col_id: "FL4M" };
  const carp = { id: 2, rank: "species", name: "Cyprinus carpio", accepted_name: "Cyprinus carpio", col_id: "33HRJ" };
  const marine = { id: 3, rank: "species", name: "Gadus morhua", accepted_name: "Gadus morhua", col_id: "MARINE" };

  assert.equal(matchesBasinMapFilter(doc, killi, "mapped"), true);
  assert.equal(matchesBasinMapFilter(doc, killi, "invasive"), false);
  assert.equal(matchesBasinMapFilter(doc, carp, "invasive"), true);
  assert.equal(matchesBasinMapFilter(doc, marine, "mapped"), false);

  const csv = basinMapLocalitiesCsv(
    [
      { ids: [1], written: "Fundulopanchax gardneri", source_written: "Aphyosemion calliurum", page: 4, uncertain: false },
      { ids: [2], written: "Cyprinus carpio", uncertain: false },
    ],
    { 1: killi, 2: carp },
    { title: "Study.pdf" }
  );
  const rows = csv.trim().split("\r\n");
  assert.equal(rows[0], '"species","locality","lat","lon","date","id","reference","notes"');
  assert.equal(rows[1], '"Aphyosemion australe","","","","","col:FL4M","Study.pdf (p. 4)","Aphyosemion calliurum"');
  assert.equal(rows[2], '"Cyprinus carpio","","","","","col:33HRJ","Study.pdf",""');
});

test("applyDefaultPausedSites seeds BasinMap origins once without overriding user unpauses or autoSites", () => {
  const fresh = applyDefaultPausedSites({});
  assert.equal(fresh.seeded, true);
  assert.deepEqual(fresh.pausedSites, [...DEFAULT_PAUSED_ORIGINS]);
  assert.deepEqual(fresh.applied, [...DEFAULT_PAUSED_ORIGINS]);

  // User later unpauses basinmap.org -> should not re-seed because applied tracks it
  const unpaused = applyDefaultPausedSites({
    pausedSites: ["https://staging.basinmap.org/*"],
    [DEFAULT_PAUSED_APPLIED_KEY]: [...DEFAULT_PAUSED_ORIGINS],
  });
  assert.equal(unpaused.seeded, false);
  assert.deepEqual(unpaused.pausedSites, ["https://staging.basinmap.org/*"]);

  // User already had production basinmap.org in autoSites -> do not force-pause it
  const existingAuto = applyDefaultPausedSites({
    autoSites: ["https://basinmap.org/*"],
    pausedSites: [],
  });
  assert.equal(existingAuto.seeded, true);
  assert.deepEqual(existingAuto.pausedSites, ["https://staging.basinmap.org/*"]);
});

test("isBasinMapSiteUrl identifies BasinMap web app origins accurately", () => {
  assert.equal(isBasinMapSiteUrl("https://basinmap.org/?species=6FV24"), true);
  assert.equal(isBasinMapSiteUrl("https://www.basinmap.org/"), true);
  assert.equal(isBasinMapSiteUrl("https://staging.basinmap.org/?dataset=default"), true);
  assert.equal(isBasinMapSiteUrl("https://data.basinmap.org/releases/species-maps.json"), false);
  assert.equal(isBasinMapSiteUrl("https://notbasinmap.org/"), false);
  assert.equal(isBasinMapSiteUrl("not-a-url"), false);
});

test("buildBasinMapSearchUrl resolves covered taxa and falls back cleanly by taxon rank/common name", () => {
  const doc = loadJson("data/basinmap-species.json");
  assert.equal(
    buildBasinMapSearchUrl(doc, "Aphyosemion australe", { col_id: "FL4M", rank: "species", name: "Aphyosemion australe" }),
    "https://staging.basinmap.org/?species=FL4M"
  );
  assert.equal(
    buildBasinMapSearchUrl(doc, "Gadus morhua", { col_id: "GADV", rank: "species", name: "Gadus morhua" }),
    "https://staging.basinmap.org/?species=GADV"
  );
  assert.equal(
    buildBasinMapSearchUrl(doc, "Gadus", { rank: "genus", name: "Gadus" }),
    "https://staging.basinmap.org/genus?name=Gadus"
  );
  assert.equal(
    buildBasinMapSearchUrl(doc, "Cyprinidae"),
    "https://staging.basinmap.org/?taxon=family%3ACyprinidae"
  );
  assert.equal(
    buildBasinMapSearchUrl(doc, "Nothobranchius"),
    "https://staging.basinmap.org/genus?name=Nothobranchius"
  );
  assert.equal(
    buildBasinMapSearchUrl(doc, "Nothobranchius (Aphyobranchius) janitor"),
    "https://staging.basinmap.org/genus?name=Nothobranchius"
  );
  assert.equal(
    buildBasinMapSearchUrl(doc, "bluefin killifish"),
    "https://staging.basinmap.org/?taxon=common%3Abluefin%20killifish"
  );
});

test("target switching (staging vs production), new deep-link builders, and store build gating work cleanly", async () => {
  assert.equal(isBasinMapFeatureAvailable(), true);
  assert.equal(normalizeBasinMapTarget(undefined), "staging");
  assert.equal(getBasinMapSiteOrigin("production"), "https://basinmap.org");
  assert.equal(buildGenusPageUrl("Aphyosemion", "production"), "https://basinmap.org/genus?name=Aphyosemion");
  const doc = loadJson("data/basinmap-species.json");
  assert.equal(buildHabitatPageUrl("FL4M", "staging"), "https://staging.basinmap.org/habitat?species=FL4M");
  assert.equal(buildHabitatPageUrl("LH94", "cichlidae", "staging"), "https://staging.basinmap.org/habitat?dataset=cichlidae&species=LH94");
  assert.equal(lookupBasinMapSpecies(doc, "LH94").habitatUrl, "https://staging.basinmap.org/habitat?dataset=cichlidae&species=LH94");
  assert.equal(buildComparePageUrl(["FL4M"], doc, "staging"), "");
  assert.equal(
    buildComparePageUrl(["FL4M", "LH94", "3BL2Q"], doc, "staging"),
    "https://staging.basinmap.org/compare?species=default:FL4M,cichlidae:LH94,percidae:3BL2Q"
  );
  assert.equal(buildComparePageUrl(["FL4M", "33HRJ", "FL4M", "D559C"], "production"), "https://basinmap.org/compare?species=FL4M,33HRJ,D559C");

  setActiveBasinMapTarget("production");
  try {
    assert.equal(lookupBasinMapSpecies(doc, "FL4M").primaryUrl, "https://basinmap.org/?species=FL4M");
  } finally {
    setActiveBasinMapTarget("staging");
  }

  const prevConfig = globalThis.fthBuildConfig;
  globalThis.fthBuildConfig = Object.freeze({
    profile: "store",
    basinMapFeatureAvailable: false,
    basinMapDefaultEnabled: false,
    basinMapDefaultTarget: "production",
  });
  try {
    assert.equal(isBasinMapFeatureAvailable(), false);
    const storeState = await loadBasinMapState({});
    assert.equal(storeState.available, false);
    assert.equal(storeState.enabled, false);
    assert.equal(storeState.doc, null);
  } finally {
    globalThis.fthBuildConfig = prevConfig;
    setActiveBasinMapTarget("staging");
  }
});

test("freshwater covered fish promote BasinMap to primary link in basinmap-test profile only", () => {
  const prevProviders = globalThis.fthExternalProviders;
  const prevConfig = globalThis.fthBuildConfig;
  try {
    const doc = loadJson("data/basinmap-species.json");
    let state = { enabled: true, doc };
    installBasinMapExternalProvider(() => state);

    const killiFresh = {
      id: 1,
      rank: "species",
      name: "Aphyosemion australe",
      accepted_name: "Aphyosemion australe",
      col_id: "FL4M",
      col: "https://www.catalogueoflife.org/data/taxon/FL4M",
      environment: 1,
      environment_text: "Freshwater",
    };
    const marineCoveredId = {
      id: 2,
      rank: "species",
      name: "Atherinopsis californiensis",
      accepted_name: "Atherinopsis californiensis",
      col_id: "FL4M",
      col: "https://www.catalogueoflife.org/data/taxon/FL4M",
      environment: 4,
      environment_text: "Marine",
    };
    const unmappedFresh = {
      id: 3,
      rank: "species",
      name: "Unmapped freshwater fish",
      accepted_name: "Unmapped freshwater fish",
      col_id: "UNKNOWN",
      col: "https://www.catalogueoflife.org/data/taxon/UNKNOWN",
      environment: 1,
      environment_text: "Freshwater",
    };

    assert.equal(isBasinMapDefaultPrimary(), true);
    assert.equal(isFreshwaterFishRecord(killiFresh), true);
    assert.equal(isFreshwaterFishRecord({ ...killiFresh, environment: 3, environment_text: "Freshwater / Brackish" }), true);
    assert.equal(isFreshwaterFishRecord(marineCoveredId), false);
    assert.equal(isFreshwaterFishRecord({ rank: "genus", name: "Aphyosemion", environment: 1 }), false);

    // 1. Freshwater covered species promotes BasinMap over CoL in basinmap-test
    const pres = globalThis.fthReferencePresentation(killiFresh, "preferred");
    assert.equal(pres.primary.sourceKey, "basinmap");
    assert.equal(pres.primary.shortLabel, "BasinMap");
    assert.equal(pres.primary.url, "https://staging.basinmap.org/?species=FL4M");
    assert.equal(pres.links[0].sourceKey, "basinmap");
    assert.equal(pres.links[0].primary, true);
    assert.equal(pres.links.find((l) => l.sourceKey === "col").primary, false);

    // 2. Explicit mode="col" keeps CoL primary
    const colPres = globalThis.fthReferencePresentation(killiFresh, "col");
    assert.equal(colPres.primary.sourceKey, "col");
    assert.equal(colPres.primary.shortLabel, "CoL");

    // 3. Marine fish and unmapped freshwater fish keep CoL primary
    assert.equal(globalThis.fthReferencePresentation(marineCoveredId, "preferred").primary.sourceKey, "col");
    assert.equal(globalThis.fthReferencePresentation(unmappedFresh, "preferred").primary.sourceKey, "col");

    // 4. Explicit preferred reference pack (e.g. AKA KMI) still overrides BasinMap
    const withPack = {
      ...killiFresh,
      preferred_provider: "aka-kmi-local-review",
      pack_references: [
        {
          pack_id: "aka-kmi-local-review",
          record_id: "AKA-1",
          title: "AKA KMI",
          name: "Aphyosemion australe",
          col_id: "FL4M",
          col_name: "Aphyosemion australe",
          url: "https://aka.org/fish/AKA-1",
          reference_origin: "https://aka.org",
        },
      ],
    };
    const packPres = globalThis.fthReferencePresentation(withPack, "preferred", [{ written: "Aphyosemion australe" }]);
    assert.equal(packPres.primary.isPack, true);
    assert.equal(packPres.primary.shortLabel, "AKA");

    // 5. Covered genus promotes BasinMap; unmapped/marine genus stays CoL
    const aphyoGenus = {
      id: 4,
      rank: "genus",
      name: "Aphyosemion",
      accepted_name: "Aphyosemion",
      col_id: "Y5Q",
      col: "https://www.catalogueoflife.org/data/taxon/Y5Q",
      is_fish: true,
    };
    const gadusGenus = {
      id: 5,
      rank: "genus",
      name: "Gadus",
      accepted_name: "Gadus",
      col_id: "4LNF",
      col: "https://www.catalogueoflife.org/data/taxon/4LNF",
      is_fish: true,
      lineage: [{ rank: "family", name: "Gadidae" }, { rank: "genus", name: "Gadus" }],
    };
    const chromGenus = {
      id: 6,
      rank: "genus",
      name: "Chromaphyosemion",
      accepted_name: "Chromaphyosemion",
      col_id: "D55HR",
      col: "https://www.catalogueoflife.org/data/taxon/D55HR",
      is_fish: true,
      lineage: [{ rank: "family", name: "Nothobranchiidae" }, { rank: "genus", name: "Chromaphyosemion" }],
    };
    const genusPres = globalThis.fthReferencePresentation(aphyoGenus, "preferred");
    assert.equal(genusPres.primary.sourceKey, "basinmap");
    assert.equal(genusPres.primary.shortLabel, "BasinMap");
    assert.equal(genusPres.primary.url, "https://staging.basinmap.org/genus?name=Aphyosemion");
    assert.equal(globalThis.fthReferencePresentation(aphyoGenus, "col").primary.sourceKey, "col");
    assert.equal(globalThis.fthReferencePresentation(gadusGenus, "preferred").primary.sourceKey, "col");

    // Synonym/subgenus genus in a covered freshwater family also links to BasinMap /genus?name=
    const chromPres = globalThis.fthReferencePresentation(chromGenus, "preferred");
    assert.equal(chromPres.primary.sourceKey, "basinmap");
    assert.equal(chromPres.primary.url, "https://staging.basinmap.org/genus?name=Chromaphyosemion");
    const chromInfo = lookupBasinMapTaxon(doc, chromGenus);
    assert.equal(chromInfo.viaFamily, true);
    assert.equal(formatBasinMapTaxonSummary(chromInfo), "BasinMap genus page");

    // Single-basin filter helper check
    assert.equal(matchesBasinMapFilter(doc, { rank: "species", col_id: "339PS" }, "single-basin"), true);
    assert.equal(matchesBasinMapFilter(doc, { rank: "species", col_id: "FL4M" }, "single-basin"), false);

    // 6. Disabled runtime state reverts to CoL primary
    state = { enabled: false, doc };
    assert.equal(globalThis.fthReferencePresentation(killiFresh, "preferred").primary.sourceKey, "col");
    assert.equal(globalThis.fthReferencePresentation(aphyoGenus, "preferred").primary.sourceKey, "col");

    // 7. Store build flag (basinMapDefaultPrimary: false) keeps CoL primary
    state = { enabled: true, doc };
    globalThis.fthBuildConfig = Object.freeze({
      profile: "store",
      basinMapFeatureAvailable: false,
      basinMapDefaultEnabled: false,
      basinMapDefaultTarget: "production",
      basinMapDefaultPrimary: false,
    });
    assert.equal(isBasinMapDefaultPrimary(), false);
    assert.equal(globalThis.fthReferencePresentation(killiFresh, "preferred").primary.sourceKey, "col");
    assert.equal(globalThis.fthReferencePresentation(aphyoGenus, "preferred").primary.sourceKey, "col");
  } finally {
    globalThis.fthBuildConfig = prevConfig;
    globalThis.fthExternalProviders = prevProviders;
  }
});

test("lookupBasinMapSpecies falls back by accepted binomial when col_id is null, and documentCsv inherits BasinMap IUCN fallback", () => {
  const doc = loadJson("data/basinmap-species.json");

  const tor = lookupBasinMapSpecies(doc, { col_id: null, accepted_name: "Tor tambroides", rank: "species" });
  assert.ok(tor);
  assert.equal(tor.key, "57FBV");
  assert.equal(tor.records, 145);
  assert.equal(tor.basins, 46);

  const neo = lookupBasinMapSpecies(doc, "Neolissochilus stracheyi");
  assert.ok(neo);
  assert.equal(neo.key, "46L44");
  assert.equal(neo.records, 225);
  assert.equal(neo.basins, 28);

  const multi = buildMultiSpeciesMapUrl(doc, ["Tor tambroides", "Neolissochilus stracheyi"]);
  assert.ok(multi);
  assert.equal(multi.datasetId, "cyprinidae");
  assert.match(multi.url, /species=57FBV,46L44/);

  // documentCsv inherits IUCN category from BasinMap when record.iucn_category is absent
  const hits = [{ ids: [1], written: "Tenualosa thibaudeaui", uncertain: false, form: "accepted" }];
  const records = {
    1: {
      id: 1,
      rank: "species",
      accepted_name: "Tenualosa thibaudeaui",
      name: "Tenualosa thibaudeaui",
      col_id: "55B8C",
      environment_text: "Freshwater",
      lineage: [
        { rank: "order", name: "Clupeiformes" },
        { rank: "family", name: "Dorosomatidae" },
        { rank: "genus", name: "Tenualosa" },
      ],
    },
  };
  const csvWithBm = documentCsv(hits, records, { title: "Mekong EIA", basinMapDoc: doc });
  const csvWithoutBm = documentCsv(hits, records, { title: "Mekong EIA" });
  assert.match(csvWithBm, /,"Freshwater","VU",/);
  assert.match(csvWithoutBm, /,"Freshwater","",/);
});

test("provisionally accepted and missing-environment covered taxa promote BasinMap in basinmap-test profile only", () => {
  const prevProviders = globalThis.fthExternalProviders;
  const prevConfig = globalThis.fthBuildConfig;
  try {
    const doc = loadJson("data/basinmap-species.json");
    const state = { enabled: true, doc };
    globalThis.fthBuildConfig = Object.freeze({
      profile: "basinmap-test",
      basinMapFeatureAvailable: true,
      basinMapDefaultEnabled: true,
      basinMapDefaultTarget: "staging",
      basinMapDefaultPrimary: true,
    });
    setActiveBasinMapTarget("staging");
    installBasinMapExternalProvider(() => state);

    const provSpecies = {
      id: 101,
      rank: "species",
      name: "Tellia apoda",
      accepted_name: "Tellia apoda",
      col_id: null,
      col: "",
      provisional: true,
      is_fish: true,
    };
    const provSpeciesPres = globalThis.fthReferencePresentation(provSpecies, "preferred");
    assert.equal(provSpeciesPres.primary.sourceKey, "basinmap");
    assert.equal(provSpeciesPres.primary.shortLabel, "BasinMap");
    assert.equal(provSpeciesPres.primary.url, "https://staging.basinmap.org/?species=556ZN");

    const envZeroSpecies = {
      id: 102,
      rank: "species",
      name: "Nothobranchius balamaensis",
      accepted_name: "Nothobranchius balamaensis",
      col_id: "R85QJ",
      col: "https://www.catalogueoflife.org/data/taxon/R85QJ",
      environment: 0,
      environment_text: "",
      is_fish: true,
    };
    const envZeroPres = globalThis.fthReferencePresentation(envZeroSpecies, "preferred");
    assert.equal(envZeroPres.primary.sourceKey, "basinmap");
    assert.equal(envZeroPres.primary.shortLabel, "BasinMap");

    const provGenus = {
      id: 103,
      rank: "genus",
      name: "Aphaniops",
      accepted_name: "Aphaniops",
      col_id: null,
      col: "",
      provisional: true,
      is_fish: true,
      lineage: [{ rank: "family", name: "Cyprinodontidae" }, { rank: "genus", name: "Aphaniops" }],
    };
    const provGenusPres = globalThis.fthReferencePresentation(provGenus, "preferred");
    assert.equal(provGenusPres.primary.sourceKey, "basinmap");
    assert.equal(provGenusPres.primary.url, "https://staging.basinmap.org/genus?name=Aphaniops");

    const marineBrackish = {
      id: 104,
      rank: "species",
      name: "Atherinops affinis",
      accepted_name: "Atherinops affinis",
      col_id: "6899P",
      col: "https://www.catalogueoflife.org/data/taxon/6899P",
      environment: 6,
      environment_text: "Brackish, Marine",
      is_fish: true,
    };
    assert.equal(globalThis.fthReferencePresentation(marineBrackish, "preferred").primary.sourceKey, "col");

    // Coastal and missing-environment Fundulus species are categorized as freshwater
    for (const fundulus of [
      { id: 20901, name: "Fundulus jenkinsi", col_id: "6JRGG", environment: 7, environment_text: "Freshwater / Brackish / Marine" },
      { id: 20906, name: "Fundulus luciae", col_id: "6JRFR", environment: 7, environment_text: "Freshwater / Brackish / Marine" },
      { id: 20907, name: "Fundulus majalis", col_id: "6JRFQ", environment: 7, environment_text: "Freshwater / Brackish / Marine" },
      { id: 20922, name: "Fundulus similis", col_id: "6K3GS", environment: 5, environment_text: "Freshwater / Marine" },
    ]) {
      const rec = {
        id: fundulus.id,
        rank: "species",
        name: fundulus.name,
        accepted_name: fundulus.name,
        col_id: fundulus.col_id,
        col: `https://www.catalogueoflife.org/data/taxon/${fundulus.col_id}`,
        environment: fundulus.environment,
        environment_text: fundulus.environment_text,
        is_fish: true,
      };
      assert.equal(isFreshwaterFishRecord(rec), true, `Expected ${fundulus.name} to be freshwater`);
      assert.equal(
        globalThis.fthReferencePresentation(rec, "preferred").primary.sourceKey,
        "basinmap",
        `Expected ${fundulus.name} to promote BasinMap`
      );
      // Even a standalone Fundulus record with raw non-freshwater environment is treated as freshwater
      assert.equal(
        isFreshwaterFishRecord({ ...rec, environment: 6, environment_text: "Brackish / Marine" }),
        true
      );
    }

    const unmappedProv = {
      id: 105,
      rank: "species",
      name: "Argolebias adrianae",
      accepted_name: "Argolebias adrianae",
      col_id: null,
      col: "",
      provisional: true,
      is_fish: true,
    };
    assert.equal(globalThis.fthReferencePresentation(unmappedProv, "preferred").primary, null);

    // Store profile keeps provisional and missing-col records unpromoted
    globalThis.fthBuildConfig = Object.freeze({
      profile: "store",
      basinMapFeatureAvailable: false,
      basinMapDefaultEnabled: false,
      basinMapDefaultTarget: "production",
      basinMapDefaultPrimary: false,
    });
    assert.equal(globalThis.fthReferencePresentation(provSpecies, "preferred").primary, null);
    assert.equal(globalThis.fthReferencePresentation(envZeroSpecies, "preferred").primary.sourceKey, "col");
    assert.equal(globalThis.fthReferencePresentation(provGenus, "preferred").primary, null);
  } finally {
    globalThis.fthBuildConfig = prevConfig;
    globalThis.fthExternalProviders = prevProviders;
    setActiveBasinMapTarget("staging");
  }
});
