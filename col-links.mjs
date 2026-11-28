import {COL_XR_CHECKLIST, buildTaxonExternalLinks} from "./taxon-external-links.mjs";
const ID = /^[A-Z0-9]+$/;

// Accept a current Catalogue of Life XR match only when it agrees exactly
// with the bundled accepted name and its known order/family/genus lineage.
export function verifiedColId(record, response) {
  const usage = response?.usage;
  if (!usage || response.synonym !== false || response.diagnostics?.matchType !== "EXACT" ||
    usage.canonicalName !== record.name || usage.rank !== record.rank.toUpperCase() ||
    usage.status !== "ACCEPTED" || typeof usage.key !== "string" || !ID.test(usage.key) ||
    !Array.isArray(response.classification)) return null;
  const parents = record.lineage.filter(item => item.id !== record.id);
  if (!parents.every(parent => response.classification.some(item =>
    item.rank === parent.rank.toUpperCase() && item.name === parent.name))) return null;
  return usage.key;
}

// Return a stable status code as well as the verified identifier. The
// caller can localize failures without conflating connectivity with taxonomy.
export async function resolveColResult(record, storage, request = fetch, {
  online = () => globalThis.navigator?.onLine !== false, timeoutMs = 4500
} = {}) {
  if (record.col_id) return {status:"bundled", id:record.col_id};
  const key = colCacheKey(record);
  let cached;
  try { cached = (await storage.get(key))[key]; } catch { /* Local cache is optional. */ }
  if (cached && typeof cached.id === "string" && ID.test(cached.id) &&
      Date.now() - cached.time >= 0 && Date.now() - cached.time < 30 * 86400000)
    return {status:"cached", id:cached.id};
  if (!online()) return {status:"offline", id:null};

  const parameters = new URLSearchParams({
    scientificName: record.name, rank: record.rank.toUpperCase(),
    checklistKey: COL_XR_CHECKLIST, strict: "true"
  });
  for (const ancestor of record.lineage) {
    if (ancestor.id !== record.id) parameters.set(ancestor.rank, ancestor.name);
  }
  const controller = new AbortController();
  let timer;
  try {
    // Bound both the request and JSON decoding. Abort also cancels the
    // real fetch; the race protects against a transport which ignores it.
    const result = await Promise.race([
      (async () => {
        try {
          const response = await request("https://api.gbif.org/v2/species/match?" + parameters,
            {credentials: "omit", signal: controller.signal});
          if (!response.ok) return {status:"service-error", id:null};
          const id = verifiedColId(record, await response.json());
          return id ? {status:"verified", id} : {status:"no-match", id:null};
        } catch {
          return {status:!online()?"offline":"network-error", id:null};
        }
      })(),
      new Promise(resolve => { timer=setTimeout(() => {
        resolve({status:"timeout", id:null});controller.abort();
      },timeoutMs); })
    ]);
    if(result.id) {
      try { await storage.set({[key]: {id:result.id, time:Date.now()}}); } catch { /* Cache write is best effort. */ }
    }
    return result;
  } finally { clearTimeout(timer); }
}

// Compatibility: export callers which only need an ID retain the old API.
export async function resolveColId(record, storage, request = fetch) {
  return (await resolveColResult(record, storage, request)).id;
}

export function colCacheKey(record) {
  return "colResolved:" + record.rank + ":" + record.id + ":" + record.name;
}

export async function resolveColUrl(record, storage, request = fetch) {
  const id = await resolveColId(record, storage, request);
  return buildTaxonExternalLinks({...record, col_id: id}).find(link => link.sourceKey === "col")?.url || null;
}

export function wireColLink(node, record, onResolved, mentions) {
  return globalThis.wireFishTaxonomyPrimary(node, record, onResolved, mentions);
}
