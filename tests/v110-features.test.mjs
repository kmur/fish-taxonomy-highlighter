import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createLookupIndex} from "../quick-lookup.mjs";
import {
  BOOKMARKS_KEY,
  bookmarkKeyFor,
  loadBookmarks,
  toggleBookmark,
  updateBookmarkNote,
  removeBookmark,
  clearBookmarks,
  exportBookmarksCsv,
} from "../bookmarks.mjs";

function storageApi(initial = {}) {
  const store = {...initial};
  return {
    store,
    api: {
      storage: {
        local: {
          get: async key => ({[key]: store[key]}),
          set: async values => Object.assign(store, values),
        },
      },
    },
  };
}

test("data/vernacular.json integrates with createLookupIndex for common-name search", () => {
  const fish = JSON.parse(readFileSync(new URL("../data/fish.json", import.meta.url), "utf8"));
  const vernacular = JSON.parse(readFileSync(new URL("../data/vernacular.json", import.meta.url), "utf8"));
  assert.ok(vernacular.names.length > 5000);
  const index = createLookupIndex(fish, vernacular);

  const guppy = index.search("guppy");
  assert.ok(guppy.rows.some(r => r.record.name === "Poecilia reticulata" && r.kind === "vernacular"));

  const eagle = index.search("spotted eagle ray");
  assert.ok(eagle.rows.some(r => r.kind === "vernacular" && /eagle ray/i.test(r.matchedName)));
});

test("bookmarks persist, support notes, CSV export with formula neutralization, and enforce cap", async () => {
  const {api, store} = storageApi();
  const sample = {
    name: "Aphyosemion australe",
    rank: "species",
    col_id: "FL4M",
    iucn_category: "LC",
    environment_text: "Freshwater",
    lineage: [{rank: "family", name: "Nothobranchiidae"}],
  };
  assert.equal(bookmarkKeyFor(sample), "col:FL4M");

  const added = await toggleBookmark(api, sample);
  assert.equal(added.saved, true);
  assert.equal(Object.keys(await loadBookmarks(api)).length, 1);

  await updateBookmarkNote(api, "col:FL4M", "=CMD('test') killifish");
  const csv = exportBookmarksCsv(await loadBookmarks(api));
  assert.match(csv, /Aphyosemion australe/);
  assert.match(csv, /"'=CMD\('test'\) killifish"/);

  await removeBookmark(api, "col:FL4M");
  assert.equal(Object.keys(await loadBookmarks(api)).length, 0);

  await toggleBookmark(api, sample);
  await clearBookmarks(api);
  assert.equal(Object.keys(await loadBookmarks(api)).length, 0);

  for (let i = 0; i < 510; i++) {
    await toggleBookmark(api, {name: `Taxon sp${i}`, rank: "species", col_id: `C${i}`});
  }
  assert.ok(Object.keys(store[BOOKMARKS_KEY]).length <= 500);
});

test("reference-links.js supports optional fthExternalProviders hook without affecting default links", () => {
  const src = readFileSync(new URL("../reference-links.js", import.meta.url), "utf8");
  assert.match(src, /fthExternalProviders/);
  const fn = new Function("globalThis", src + "; return globalThis.fthBuildTaxonExternalLinks;");
  const gt = {};
  const build = fn(gt);

  const base = build({accepted_name: "Aphyosemion australe", rank: "species", col_id: "FL4M", is_fish: true});
  assert.ok(base.some(l => l.sourceKey === "col"));
  assert.ok(!base.some(l => l.sourceKey === "basinmap"));

  gt.fthExternalProviders = [
    {buildLink: (_tax, colId) => colId ? {label: "BasinMap", url: `https://basinmap.org/?taxon=${colId}`, sourceKey: "basinmap"} : null},
  ];
  const extended = build({accepted_name: "Aphyosemion australe", rank: "species", col_id: "FL4M", is_fish: true});
  assert.ok(extended.some(l => l.sourceKey === "basinmap" && l.url === "https://basinmap.org/?taxon=FL4M"));
});
