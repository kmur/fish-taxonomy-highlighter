import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {
  REVIEW_DECISIONS_KEY,
  normalizeDocumentKey,
  reviewItemKey,
  formatSpeciesChecklist,
  loadDocumentDecisions,
  saveDocumentDecision,
  clearDocumentDecisions,
} from "../review-decisions.mjs";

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

test("normalizeDocumentKey and reviewItemKey normalize transient source suffixes", () => {
  assert.equal(normalizeDocumentKey("https://en.wikipedia.org/wiki/Stingray|Stingray"), "https://en.wikipedia.org/wiki/Stingray");
  assert.equal(normalizeDocumentKey("https://en.wikipedia.org/wiki/Stingray|loading|3"), "https://en.wikipedia.org/wiki/Stingray");
  assert.equal(normalizeDocumentKey(""), "");
  assert.equal(reviewItemKey({written: "Fundulus   batesir", ids: [10, 20]}), "Fundulus batesir|10,20");
});

test("saveDocumentDecision, loadDocumentDecisions and clearDocumentDecisions persist per document and cap stored docs", async () => {
  const {api, store} = storageApi();
  const doc = "https://example.org/paper.pdf|Paper";
  await saveDocumentDecision(api, doc, "Fundulus batesir|10", {status: "confirmed", recordId: 10});
  await saveDocumentDecision(api, doc, "BAD CODE|1,2", {status: "dismissed"});
  const loaded = await loadDocumentDecisions(api, "https://example.org/paper.pdf|Other");
  assert.deepEqual(loaded, {
    "Fundulus batesir|10": {status: "confirmed", recordId: 10},
    "BAD CODE|1,2": {status: "dismissed"},
  });

  const afterClearDismissed = await clearDocumentDecisions(api, doc, "dismissed");
  assert.deepEqual(afterClearDismissed, {"Fundulus batesir|10": {status: "confirmed", recordId: 10}});

  for (let i = 0; i < 60; i++) {
    await saveDocumentDecision(api, `https://example.org/doc-${i}.html`, "X|1", {status: "dismissed"});
  }
  assert.ok(Object.keys(store[REVIEW_DECISIONS_KEY]).length <= 50);
});

test("formatSpeciesChecklist deduplicates, includes synonyms and verified CoL URLs, and includes confirmed reviews", () => {
  const text = formatSpeciesChecklist(
    [
      {
        record: {id: 1, name: "Aphyosemion batesii", rank: "species", col: "https://www.catalogueoflife.org/data/taxon/F8Q"},
        written: new Set(["Fundulus batesii", "Aphyosemion batesii"]),
      },
      {
        record: {id: 2, name: "Aetomylaeus milvus", rank: "species", col: "https://www.catalogueoflife.org/data/taxon/65DPG"},
        written: new Set(["Aetomylaeus milvus"]),
      },
      {
        record: {id: 3, name: "Aphyosemion", rank: "genus", col: "https://www.catalogueoflife.org/data/taxon/X"},
        written: new Set(["Aphyosemion"]),
      },
    ],
    [
      {
        record: {id: 4, name: "Fundulopanchax gularis", rank: "species", col: "https://www.catalogueoflife.org/data/taxon/GUL"},
        written: "FUNDULUS GULARIS",
      },
    ]
  );
  assert.deepEqual(text.split("\n"), [
    "Aetomylaeus milvus — https://www.catalogueoflife.org/data/taxon/65DPG",
    "Aphyosemion batesii (as written: Fundulus batesii) — https://www.catalogueoflife.org/data/taxon/F8Q",
    "Fundulopanchax gularis (as written: FUNDULUS GULARIS) — https://www.catalogueoflife.org/data/taxon/GUL",
  ]);
});

test("page.css, page.js and summary.mjs wire highlight pulse, Copy checklist and review actions", () => {
  const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
  const pageCss = read("page.css");
  const pageJs = read("page.js");
  const summaryJs = read("summary.mjs");
  assert.match(pageCss, /fth-badge-pulse/);
  assert.match(pageCss, /::highlight\(fth-jump\)/);
  assert.match(pageJs, /pulseOccurrence\(/);
  assert.match(summaryJs, /metrics-copy/);
  assert.match(summaryJs, /Confirmed in this document/);
  assert.match(summaryJs, /Restore dismissed/);
});
