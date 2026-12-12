// Extension-local species bookmarks and optional short notes (max 500 entries).
// Stored only in chrome.storage.local; never alters Chrome browser bookmarks.
export const BOOKMARKS_KEY = "fthBookmarks";
const MAX_BOOKMARKS = 500;

export function bookmarkKeyFor(record) {
  if (!record) return "";
  const col = typeof record.col_id === "string" ? record.col_id.trim() : "";
  if (col) return "col:" + col;
  const name = String(record.accepted_name || record.name || "").trim();
  return name ? "name:" + name.toLowerCase() : "";
}

function normalizeMap(raw) {
  return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
}

export async function loadBookmarks(api) {
  if (!api?.storage?.local) return {};
  try {
    const stored = await api.storage.local.get(BOOKMARKS_KEY);
    return {...normalizeMap(stored?.[BOOKMARKS_KEY])};
  } catch {
    return {};
  }
}

function trimCap(map) {
  const keys = Object.keys(map);
  if (keys.length <= MAX_BOOKMARKS) return map;
  keys.sort((a, b) => (map[b]?.savedAt || 0) - (map[a]?.savedAt || 0));
  for (const stale of keys.slice(MAX_BOOKMARKS)) delete map[stale];
  return map;
}

export async function toggleBookmark(api, entry) {
  const key = bookmarkKeyFor(entry);
  if (!key || !api?.storage?.local) return {saved: false, bookmarks: {}};
  const all = await loadBookmarks(api);
  let saved = false;
  if (all[key]) {
    delete all[key];
  } else {
    const family = Array.isArray(entry.lineage)
      ? entry.lineage.find(n => n.rank === "family")?.name || ""
      : entry.family || "";
    const colUrl =
      entry.col ||
      (entry.col_id
        ? "https://www.catalogueoflife.org/data/taxon/" + encodeURIComponent(entry.col_id)
        : "");
    all[key] = {
      key,
      name: String(entry.accepted_name || entry.name || "").trim(),
      rank: entry.rank || "species",
      col_id: entry.col_id || "",
      col: colUrl,
      family,
      iucn: entry.iucn_category || "",
      environment: entry.environment_text || "",
      note: String(entry.note || "").slice(0, 300),
      savedAt: Date.now(),
    };
    trimCap(all);
    saved = true;
  }
  await api.storage.local.set({[BOOKMARKS_KEY]: all});
  return {saved, bookmarks: all};
}

export async function updateBookmarkNote(api, key, note) {
  if (!key || !api?.storage?.local) return {};
  const all = await loadBookmarks(api);
  if (!all[key]) return all;
  all[key] = {...all[key], note: String(note || "").slice(0, 300)};
  await api.storage.local.set({[BOOKMARKS_KEY]: all});
  return all;
}

export async function removeBookmark(api, key) {
  if (!key || !api?.storage?.local) return {};
  const all = await loadBookmarks(api);
  delete all[key];
  await api.storage.local.set({[BOOKMARKS_KEY]: all});
  return all;
}

export async function clearBookmarks(api) {
  if (!api?.storage?.local) return {};
  await api.storage.local.set({[BOOKMARKS_KEY]: {}});
  return {};
}

function csvCell(value) {
  const text = String(value ?? "");
  const safe = /^[=+\-@\t\r]/.test(text) ? "'" + text : text;
  return '"' + safe.replace(/"/g, '""') + '"';
}

export function exportBookmarksCsv(bookmarks) {
  const rows = Object.values(normalizeMap(bookmarks)).sort((a, b) =>
    String(a.name || "").localeCompare(String(b.name || ""))
  );
  const lines = [["name", "rank", "family", "iucn", "environment", "col_url", "note"].map(csvCell).join(",")];
  for (const r of rows) {
    lines.push([r.name, r.rank, r.family, r.iucn, r.environment, r.col, r.note].map(csvCell).join(","));
  }
  return lines.join("\n");
}
