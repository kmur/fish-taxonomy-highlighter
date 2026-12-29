import { CITATION } from "./taxonomy.mjs";

function colUrlFor(record) {
  if (!record || typeof record !== "object") return "";
  if (typeof record.col === "string" && record.col.trim()) return record.col.trim();
  if (typeof record.col_id === "string" && record.col_id.trim()) {
    return "https://www.catalogueoflife.org/data/taxon/" + encodeURIComponent(record.col_id.trim());
  }
  return "";
}

function titleTextFor(record) {
  const name = String(record?.accepted_name || record?.name || "").trim();
  if (!name) return "";
  const auth = String(record?.authorship || "").trim();
  return auth ? `${name} ${auth}` : name;
}

export function formatBibtexCitation(record) {
  const title = titleTextFor(record);
  if (!title) return "";
  const rawId = String(record?.col_id || record?.id || "taxon").trim();
  const safeId = rawId.replace(/[^A-Za-z0-9_-]+/g, "_") || "taxon";
  const url = colUrlFor(record) || "https://doi.org/10.48580/dgzlf";
  const safeTitle = title.replace(/[{}]/g, "");
  return [
    `@misc{col_${safeId},`,
    `  title = {${safeTitle}},`,
    `  author = {{Catalogue of Life}},`,
    `  year = {2026},`,
    `  note = {Catalogue of Life 2026-10-16 XR},`,
    `  doi = {10.48580/dgzlf},`,
    `  url = {${url}}`,
    `}`,
  ].join("\n");
}

export function formatHtmlName(record) {
  const name = String(record?.accepted_name || record?.name || "").trim();
  if (!name) return "";
  const esc = (s) => String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
  const italic = ["species", "genus"].includes(String(record?.rank || "").toLowerCase());
  const main = italic ? `<i>${esc(name)}</i>` : esc(name);
  const auth = String(record?.authorship || "").trim();
  return auth ? `${main} ${esc(auth)}` : main;
}

export function formatBbcodeLink(record, urlOverride = "") {
  const name = String(record?.accepted_name || record?.name || "").trim();
  if (!name) return "";
  const italic = ["species", "genus"].includes(String(record?.rank || "").toLowerCase());
  const label = italic ? `[i]${name}[/i]` : name;
  const url = String(urlOverride || colUrlFor(record) || "").trim();
  return url ? `[url=${url}]${label}[/url]` : label;
}

export function formatRisCitation(record) {
  const title = titleTextFor(record);
  if (!title) return "";
  const url = colUrlFor(record);
  const lines = [
    "TY  - DATA",
    `TI  - ${title}`,
    "AU  - Catalogue of Life",
    "PY  - 2026",
    "PB  - Catalogue of Life 2026-10-16 XR",
    "DO  - 10.48580/dgzlf",
  ];
  if (url) lines.push(`UR  - ${url}`);
  lines.push("ER  - ");
  return lines.join("\n");
}

export function formatApaCitation(record) {
  const title = titleTextFor(record);
  if (!title) return "";
  const url = colUrlFor(record) || "https://doi.org/10.48580/dgzlf";
  return `Catalogue of Life. (2026). ${title}. In Catalogue of Life (2026-10-16 XR). ${url}`;
}

export function formatMlaCitation(record) {
  const title = titleTextFor(record);
  if (!title) return "";
  const url = colUrlFor(record) || "https://doi.org/10.48580/dgzlf";
  return `"${title}." Catalogue of Life, 2026-10-16 XR, ${url}.`;
}

export function formatDocumentSummaryParagraph(speciesEntries, { title = "", totalMentions } = {}) {
  const list = Array.isArray(speciesEntries) ? speciesEntries.filter((e) => e?.record) : [];
  if (!list.length) return "";
  const families = new Set();
  const orders = new Set();
  const names = [];
  let mentions = 0;
  for (const entry of list) {
    const rec = entry.record;
    const nm = String(rec.accepted_name || rec.name || "").trim();
    if (nm) names.push(nm);
    mentions += Array.isArray(entry.hits) ? entry.hits.length : 1;
    for (const node of rec.lineage || []) {
      if (node.rank === "family" && node.name) families.add(node.name);
      if (node.rank === "order" && node.name) orders.add(node.name);
    }
  }
  const uniqueNames = [...new Set(names)].sort((a, b) => a.localeCompare(b));
  const mentionCount = Number.isFinite(Number(totalMentions)) && Number(totalMentions) > 0
    ? Number(totalMentions)
    : mentions;
  const maxShown = 25;
  const shown = uniqueNames.slice(0, maxShown).join(", ");
  const overflow = uniqueNames.length > maxShown ? `, and ${uniqueNames.length - maxShown} more` : "";
  const cleanTitle = String(title || "").trim().replace(/\s+/g, " ");
  const subject = cleanTitle ? `Taxonomy scan of "${cleanTitle}"` : "Taxonomy scan";
  return (
    `${subject} identified ${uniqueNames.length} fish ${uniqueNames.length === 1 ? "species" : "species"} ` +
    `across ${families.size} ${families.size === 1 ? "family" : "families"} and ${orders.size} ${orders.size === 1 ? "order" : "orders"} ` +
    `(${mentionCount} total ${mentionCount === 1 ? "mention" : "mentions"}; Catalogue of Life 2026-10-16 XR, https://doi.org/10.48580/dgzlf): ` +
    `${shown}${overflow}.`
  );
}

const safeCsv = (value) => {
  let s = String(value ?? "");
  if (/^\s*[=+\-@\t\r]/.test(s)) s = "'" + s;
  return '"' + s.replaceAll('"', '""') + '"';
};

export function formatDarwinCoreCsv(hits, records, { title = "", includeReview = false } = {}) {
  const groups = new Map();
  for (const hit of hits || []) {
    if (hit.uncertain && !includeReview) continue;
    if (!hit.ids?.length) continue;
    const key = hit.uncertain ? "review:" + hit.written + "|" + hit.ids.join(",") : "taxon:" + hit.ids[0];
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(hit);
  }
  const headers = [
    "taxonID",
    "scientificName",
    "taxonRank",
    "order",
    "family",
    "genus",
    "verbatimIdentification",
    "occurrenceRemarks",
    "bibliographicCitation",
  ];
  const rows = [headers];
  const cleanTitle = String(title || "").trim();
  for (const group of groups.values()) {
    const first = group[0];
    const review = Boolean(first.uncertain);
    const r = review ? null : records?.[first.ids[0]];
    if (!review && !r) continue;
    const rank = (k) => r?.lineage?.find((n) => n.rank === k)?.name || "";
    const verbatim = [...new Set(group.map((h) => String(h.source_written || h.written || "").trim()).filter(Boolean))].join(" | ");
    const pages = [...new Set(group.map((h) => h.page).filter(Boolean))].sort((a, b) => a - b);
    const remarksParts = [];
    if (cleanTitle) remarksParts.push(cleanTitle);
    remarksParts.push(`${group.length} ${group.length === 1 ? "mention" : "mentions"}`);
    if (pages.length) remarksParts.push(`p. ${pages.join(", ")}`);
    const firstSnippet = group.map((h) => h.context_snippet).find(Boolean);
    if (firstSnippet) remarksParts.push(`Context: ${firstSnippet}`);
    if (review) remarksParts.push("Needs review");
    rows.push([
      r?.col_id ? `col:${r.col_id}` : "",
      r?.accepted_name || r?.name || "",
      r?.rank || "",
      rank("order"),
      rank("family"),
      rank("genus"),
      verbatim,
      remarksParts.join("; "),
      CITATION,
    ]);
  }
  return rows.map((row) => row.map(safeCsv).join(",")).join("\r\n") + "\r\n";
}
