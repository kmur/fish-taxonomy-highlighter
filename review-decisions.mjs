// Pure helpers for per-document Needs review decisions and 1-click checklist export.
export const REVIEW_DECISIONS_KEY = "fthReviewDecisions";
const MAX_STORED_DOCS = 50;

export function normalizeDocumentKey(sourceKey) {
  const raw = String(sourceKey || "").trim();
  if (!raw) return "";
  const idx = raw.indexOf("|");
  return (idx >= 0 ? raw.slice(0, idx) : raw).trim();
}

export function reviewItemKey(hit) {
  const written = String(hit?.written || "").replace(/\s+/g, " ").trim();
  const ids = Array.isArray(hit?.ids) ? hit.ids.join(",") : "";
  return written + "|" + ids;
}

export function formatSpeciesChecklist(entries, extraConfirmed = []) {
  const byName = new Map();
  for (const entry of entries || []) {
    const record = entry?.record;
    if (!record?.name || record.rank !== "species") continue;
    const written = [...(entry.written || [])]
      .map(w => String(w || "").replace(/\s+/g, " ").trim())
      .filter(w => w && w !== record.name);
    const prev = byName.get(record.name);
    const url = record.col || prev?.url || "";
    const aliases = new Set([...(prev?.aliases || []), ...written]);
    byName.set(record.name, {name: record.name, aliases, url});
  }
  for (const item of extraConfirmed || []) {
    const record = item?.record;
    if (!record?.name) continue;
    const written = String(item.written || "").replace(/\s+/g, " ").trim();
    const prev = byName.get(record.name);
    const url = record.col || prev?.url || "";
    const aliases = new Set(prev?.aliases || []);
    if (written && written !== record.name) aliases.add(written);
    byName.set(record.name, {name: record.name, aliases, url});
  }
  return [...byName.values()]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(item => {
      const aliasPart = item.aliases.size
        ? ` (as written: ${[...item.aliases].join(", ")})`
        : "";
      const linkPart = item.url ? ` — ${item.url}` : "";
      return `${item.name}${aliasPart}${linkPart}`;
    })
    .join("\n");
}

function readMap(storageValue) {
  return storageValue && typeof storageValue === "object" && !Array.isArray(storageValue)
    ? storageValue
    : {};
}

export async function loadDocumentDecisions(api, docKey) {
  const normalized = normalizeDocumentKey(docKey);
  if (!normalized || !api?.storage?.local) return {};
  try {
    const stored = await api.storage.local.get(REVIEW_DECISIONS_KEY);
    const all = readMap(stored?.[REVIEW_DECISIONS_KEY]);
    const entry = all[normalized];
    if (entry && typeof entry.items === "object" && !Array.isArray(entry.items)) {
      return {...entry.items};
    }
  } catch {}
  return {};
}

export async function saveDocumentDecision(api, docKey, itemKey, decision) {
  const normalized = normalizeDocumentKey(docKey);
  if (!normalized || !itemKey || !api?.storage?.local) return {};
  const stored = await api.storage.local.get(REVIEW_DECISIONS_KEY).catch(() => ({}));
  const all = {...readMap(stored?.[REVIEW_DECISIONS_KEY])};
  const current = all[normalized]?.items && typeof all[normalized].items === "object"
    ? {...all[normalized].items}
    : {};
  if (!decision) delete current[itemKey];
  else current[itemKey] = decision;
  if (!Object.keys(current).length) {
    delete all[normalized];
  } else {
    all[normalized] = {updatedAt: Date.now(), items: current};
    const keys = Object.keys(all);
    if (keys.length > MAX_STORED_DOCS) {
      keys.sort((a, b) => (all[b]?.updatedAt || 0) - (all[a]?.updatedAt || 0));
      for (const stale of keys.slice(MAX_STORED_DOCS)) delete all[stale];
    }
  }
  await api.storage.local.set({[REVIEW_DECISIONS_KEY]: all});
  return current;
}

export async function clearDocumentDecisions(api, docKey, statusFilter = null) {
  const normalized = normalizeDocumentKey(docKey);
  if (!normalized || !api?.storage?.local) return {};
  const stored = await api.storage.local.get(REVIEW_DECISIONS_KEY).catch(() => ({}));
  const all = {...readMap(stored?.[REVIEW_DECISIONS_KEY])};
  const current = all[normalized]?.items && typeof all[normalized].items === "object"
    ? {...all[normalized].items}
    : {};
  if (!statusFilter) {
    delete all[normalized];
  } else {
    for (const [k, v] of Object.entries(current)) {
      if (v?.status === statusFilter) delete current[k];
    }
    if (!Object.keys(current).length) delete all[normalized];
    else all[normalized] = {updatedAt: Date.now(), items: current};
  }
  await api.storage.local.set({[REVIEW_DECISIONS_KEY]: all});
  return statusFilter ? current : {};
}
