(() => {
  const BASINMAP_ENABLED_KEY = "fthBasinMapEnabled";
  const BASINMAP_SYNC_KEY = "fthBasinMapSyncEnabled";
  const BASINMAP_CACHE_KEY = "fthBasinMapCache";
  const BASINMAP_LAST_TRY_KEY = "fthBasinMapLastSyncAttempt";
  const BASINMAP_ORIGIN = "https://data.basinmap.org/*";
  const BASINMAP_SITE_ORIGIN = "https://basinmap.org";
  const BASINMAP_BASE_URL = "https://data.basinmap.org";
  const BASINMAP_SYNC_URL = `${BASINMAP_BASE_URL}/releases/species-maps.json`;
  const BASINMAP_DATASETS_URL = `${BASINMAP_BASE_URL}/releases/datasets.json`;
  const BASINMAP_SNAPSHOT_PATH = "data/basinmap-species.json";
  const COL_XR_CITATION = "Catalogue of Life 2026-10-16 XR (https://doi.org/10.48580/dgzlf)";
  const SYNC_INTERVAL_MS = 24 * 60 * 60 * 1000;
  const SCHEMA = "basinmap-species-maps/1";
  const THREATENED = new Set(["CR", "EN", "VU"]);
  const MAX_MULTI_SPECIES = 40;

  let bundledPromise;

  function isValidBasinMapDoc(doc) {
    return Boolean(
      doc &&
        typeof doc === "object" &&
        doc.schema === SCHEMA &&
        Array.isArray(doc.maps) &&
        doc.species &&
        typeof doc.species === "object"
    );
  }

  function joinDataUrl(path) {
    const raw = String(path || "");
    if (/^https?:\/\//i.test(raw)) return raw;
    return `${BASINMAP_BASE_URL}/${raw.replace(/^\/+/, "")}`;
  }

  function buildSpeciesMapUrl(colKey, datasetId, report) {
    const key = encodeURIComponent(String(colKey || ""));
    if (!key) return "";
    const params = [];
    if (datasetId && datasetId !== "default") params.push(`dataset=${encodeURIComponent(datasetId)}`);
    if (report) params.push(`report=${encodeURIComponent(report)}`);
    params.push(`species=${key}`);
    return `${BASINMAP_SITE_ORIGIN}/?${params.join("&")}`;
  }

  function buildMultiSpeciesMapUrl(doc, colKeys, maxKeys = MAX_MULTI_SPECIES) {
    if (!isValidBasinMapDoc(doc) || !Array.isArray(colKeys)) return null;
    const seen = new Set();
    const covered = [];
    for (const raw of colKeys) {
      const key = String(raw || "").trim();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      if (lookupBasinMapSpecies(doc, key)) covered.push(key);
    }
    if (!covered.length) return null;
    if (covered.length === 1) {
      const info = lookupBasinMapSpecies(doc, covered[0]);
      return {
        url: info.primaryUrl,
        count: 1,
        totalCovered: 1,
        datasetId: info.primaryMapId || "default",
        keys: [covered[0]],
      };
    }
    const chosen = covered.slice(0, Math.max(1, Number(maxKeys) || MAX_MULTI_SPECIES));
    const counts = new Map();
    for (const key of chosen) {
      const info = lookupBasinMapSpecies(doc, key);
      if (!info) continue;
      const seenMap = new Set();
      for (const m of info.maps) {
        if (!m.id || seenMap.has(m.id)) continue;
        seenMap.add(m.id);
        const cur = counts.get(m.id) || { id: m.id, covered: 0, records: 0 };
        cur.covered += 1;
        cur.records += m.records;
        counts.set(m.id, cur);
      }
    }
    const ranked = [...counts.values()].sort(
      (a, b) => b.covered - a.covered || b.records - a.records || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
    );
    const datasetId = ranked[0]?.id || "default";
    const params = [];
    if (datasetId && datasetId !== "default") params.push(`dataset=${encodeURIComponent(datasetId)}`);
    params.push(`species=${chosen.map((k) => encodeURIComponent(k)).join(",")}`);
    return {
      url: `${BASINMAP_SITE_ORIGIN}/?${params.join("&")}`,
      count: chosen.length,
      totalCovered: covered.length,
      datasetId,
      keys: chosen,
    };
  }

  function lookupBasinMapSpecies(doc, colKey) {
    if (!isValidBasinMapDoc(doc) || !colKey) return null;
    const key = String(colKey).trim();
    if (!key) return null;
    const row = Object.hasOwn(doc.species, key) ? doc.species[key] : null;
    if (!Array.isArray(row) || row.length < 2) return null;

    const pairs = Array.isArray(row[1]) ? row[1] : [];
    const flags = row[2] && typeof row[2] === "object" ? row[2] : {};
    const entries = pairs
      .filter((pair) => Array.isArray(pair) && pair.length >= 3)
      .map((pair) => {
        const mapIdx = Number(pair[0]) || 0;
        const meta = doc.maps[mapIdx] || null;
        return {
          mapIdx,
          id: meta?.id ? String(meta.id) : "",
          title: meta?.title ? String(meta.title) : meta?.id ? String(meta.id) : "",
          version: meta?.version ? String(meta.version) : "",
          records: Number(pair[1]) || 0,
          basins: Number(pair[2]) || 0,
        };
      });

    if (!entries.length) return null;
    const primary = entries[0];
    const invasiveEntry = entries.find((e) => e.id === "invasive-watch") || null;

    return {
      key,
      name: typeof row[0] === "string" ? row[0] : "",
      records: primary.records,
      basins: primary.basins,
      singleBasin: primary.records > 0 && primary.basins === 1,
      invasiveWatch: Boolean(invasiveEntry),
      invasiveUrl: invasiveEntry ? buildSpeciesMapUrl(key, "invasive-watch", "species") : "",
      sensitive: Boolean(flags.sensitive),
      iucn: typeof flags.iucn === "string" ? flags.iucn : "",
      primaryMapId: primary.id,
      primaryMapTitle: primary.title,
      primaryUrl: buildSpeciesMapUrl(key, primary.id),
      maps: entries,
    };
  }

  function formatBasinMapSummary(info, translate) {
    if (!info) return "";
    const t = typeof translate === "function" ? translate : (s) => s;
    const records = Number(info.records) || 0;
    const basins = Number(info.basins) || 0;
    if (records <= 0) return t("BasinMap checklist · 0 GBIF records");
    const recFmt = records.toLocaleString();
    const basFmt = basins.toLocaleString();
    if (records === 1 && basins === 1) {
      return t("{records} GBIF record · 1 basin").replace("{records}", recFmt);
    }
    if (records === 1) {
      return t("{records} GBIF record · {basins} basins")
        .replace("{records}", recFmt)
        .replace("{basins}", basFmt);
    }
    if (basins === 1) {
      return t("{records} GBIF records · 1 basin").replace("{records}", recFmt);
    }
    return t("{records} GBIF records · {basins} basins")
      .replace("{records}", recFmt)
      .replace("{basins}", basFmt);
  }

  function formatTaxonCitation(record) {
    if (!record || typeof record !== "object") return "";
    const name = String(record.accepted_name || record.name || "").trim();
    if (!name) return "";
    const auth = String(record.authorship || "").trim();
    const taxPart = auth ? `${name} ${auth}` : name;
    const colUrl = String(
      record.col || (record.col_id ? `https://www.catalogueoflife.org/data/taxon/${encodeURIComponent(record.col_id)}` : "")
    ).trim();
    return colUrl ? `${taxPart} — ${COL_XR_CITATION} (${colUrl})` : `${taxPart} — ${COL_XR_CITATION}`;
  }

  async function loadBundledSnapshot(api = globalThis.chrome) {
    const getURL = api?.runtime?.getURL?.bind(api.runtime) || globalThis.chrome?.runtime?.getURL?.bind(globalThis.chrome.runtime);
    if (!getURL) return null;
    if (!bundledPromise) {
      bundledPromise = fetch(getURL(BASINMAP_SNAPSHOT_PATH))
        .then((r) => {
          if (!r.ok) throw new Error("Unable to load bundled BasinMap snapshot");
          return r.json();
        })
        .then((doc) => (isValidBasinMapDoc(doc) ? doc : null))
        .catch(() => {
          bundledPromise = undefined;
          return null;
        });
    }
    return bundledPromise;
  }

  async function fetchJson(url, fetchFn = globalThis.fetch) {
    const resp = await fetchFn(url, { headers: { Accept: "application/json" } });
    if (!resp.ok) {
      const err = new Error(`HTTP ${resp.status} for ${url}`);
      err.status = resp.status;
      throw err;
    }
    return resp.json();
  }

  function layerPath(layers, name) {
    const val = layers?.[name];
    if (typeof val === "string") return val;
    if (val && typeof val === "object") return String(val.path || "");
    return "";
  }

  async function buildFromDatasets(datasetsDoc, fetchFn = globalThis.fetch) {
    const datasets = Array.isArray(datasetsDoc?.datasets) ? datasetsDoc.datasets : [];
    const ordered = datasets
      .filter((d) => d && typeof d === "object" && d.id && d.manifest_path)
      .sort((a, b) => String(a.id).localeCompare(String(b.id)));

    const mapsOut = [];
    const speciesAgg = new Map();

    for (const ds of ordered) {
      const manifest = await fetchJson(joinDataUrl(ds.manifest_path), fetchFn);
      const layers = manifest?.layers || {};
      const siPath = layerPath(layers, "species_index");
      if (!siPath) continue;

      const siDoc = await fetchJson(joinDataUrl(siPath), fetchFn);
      const tax = manifest?.taxonomy || siDoc?.source || ds?.taxonomy || {};
      const keyType = String(siDoc?.key_type || tax?.key_type || manifest?.key_type || ds?.key_type || "col");
      if (keyType !== "col") continue;

      const taxName = typeof tax === "object" ? String(tax.name || tax.title || tax.dataset || "Catalogue of Life XR") : String(tax || "Catalogue of Life XR");
      const taxDoi = typeof tax === "object" ? String(tax.doi || manifest?.taxonomy_doi || "") : String(manifest?.taxonomy_doi || "");

      const rawRows = Array.isArray(siDoc?.species)
        ? siDoc.species
        : siDoc?.species && typeof siDoc.species === "object"
          ? Object.values(siDoc.species)
          : [];

      const sensitiveKeys = new Set();
      const sensPath = layerPath(layers, "sensitive");
      if (sensPath) {
        try {
          const sensDoc = await fetchJson(joinDataUrl(sensPath), fetchFn);
          const rawSens = sensDoc?.species;
          if (Array.isArray(rawSens)) {
            for (const item of rawSens) {
              if (typeof item === "string") sensitiveKeys.add(item);
              else if (item && typeof item === "object") {
                const sk = item.speciesKey || item.col_id || item.key;
                if (sk) sensitiveKeys.add(String(sk));
              }
            }
          } else if (rawSens && typeof rawSens === "object") {
            for (const k of Object.keys(rawSens)) sensitiveKeys.add(String(k));
          }
        } catch {}
      }

      const mapIdx = mapsOut.length;
      let count = 0;
      for (const row of rawRows) {
        if (!row || typeof row !== "object") continue;
        const rawKey = row.speciesKey ?? row.key ?? row.id;
        if (rawKey == null) continue;
        const key = String(rawKey).trim();
        if (!key) continue;
        const name = String(row.scientificName || row.canonicalName || row.name || "").trim();
        const records = Number(row.records ?? row.occurrence_count ?? row.count ?? 0) || 0;
        const basins = Number(row.basin_count ?? row.basins ?? 0) || 0;
        const iucn = String(row.iucn_category || row.iucn || "").trim().toUpperCase();
        const isSens = Boolean(row.sensitive) || sensitiveKeys.has(key);
        count += 1;

        let entry = speciesAgg.get(key);
        if (!entry) {
          entry = { name, pairs: [], flags: {} };
          speciesAgg.set(key, entry);
        } else if (name && !entry.name) {
          entry.name = name;
        }
        entry.pairs.push([mapIdx, records, basins]);
        if (THREATENED.has(iucn) && !entry.flags.iucn) entry.flags.iucn = iucn;
        if (isSens) entry.flags.sensitive = 1;
      }

      mapsOut.push({
        id: String(ds.id),
        title: String(ds.title || manifest?.title || ds.id),
        version: String(manifest?.version || ds.current_version || ds.version || ""),
        key_type: keyType,
        taxonomy: taxName,
        taxonomy_doi: taxDoi,
        species: count,
      });
    }

    const compactSpecies = {};
    for (const key of [...speciesAgg.keys()].sort()) {
      const entry = speciesAgg.get(key);
      const pairs = [...entry.pairs].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
      const val = [entry.name, pairs];
      if (Object.keys(entry.flags).length) val.push(entry.flags);
      compactSpecies[key] = val;
    }

    return {
      schema: SCHEMA,
      generated_at: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
      maps: mapsOut,
      species: compactSpecies,
    };
  }

  async function syncBasinMapSnapshot(api = globalThis.chrome, { fetchFn = globalThis.fetch } = {}) {
    if (!api?.permissions?.contains || !api?.storage?.local) {
      return { ok: false, error: "unavailable" };
    }
    const allowed = await api.permissions.contains({ origins: [BASINMAP_ORIGIN] });
    if (!allowed) return { ok: false, error: "permission-denied" };

    await api.storage.local.set({ [BASINMAP_LAST_TRY_KEY]: Date.now() }).catch(() => {});

    let doc = null;
    let source = "species-maps";
    try {
      const candidate = await fetchJson(BASINMAP_SYNC_URL, fetchFn);
      if (isValidBasinMapDoc(candidate)) doc = candidate;
    } catch (err) {
      if (err?.status !== 404) throw err;
    }
    if (!doc) {
      const datasetsDoc = await fetchJson(BASINMAP_DATASETS_URL, fetchFn);
      doc = await buildFromDatasets(datasetsDoc, fetchFn);
      source = "datasets";
    }
    if (!isValidBasinMapDoc(doc)) {
      return { ok: false, error: "invalid-schema" };
    }

    const syncedAt = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
    await api.storage.local.set({
      [BASINMAP_CACHE_KEY]: { doc, syncedAt, source },
    });
    return { ok: true, doc, syncedAt, source };
  }

  async function loadBasinMapState(api = globalThis.chrome) {
    if (!api?.storage?.local) {
      return { enabled: false, syncEnabled: false, doc: null, syncedAt: null, source: "disabled" };
    }
    const stored = await api.storage.local.get([
      BASINMAP_ENABLED_KEY,
      BASINMAP_SYNC_KEY,
      BASINMAP_CACHE_KEY,
      BASINMAP_LAST_TRY_KEY,
    ]);
    const enabled = stored?.[BASINMAP_ENABLED_KEY] !== false;
    const syncEnabled = stored?.[BASINMAP_SYNC_KEY] === true;
    const lastAttempt = Number(stored?.[BASINMAP_LAST_TRY_KEY]) || 0;
    if (!enabled) {
      return { enabled: false, syncEnabled, doc: null, syncedAt: null, source: "disabled", lastAttempt };
    }

    const cached = stored?.[BASINMAP_CACHE_KEY];
    if (isValidBasinMapDoc(cached?.doc)) {
      return {
        enabled: true,
        syncEnabled,
        doc: cached.doc,
        syncedAt: cached.syncedAt || cached.doc.generated_at || null,
        source: "synced",
        lastAttempt,
      };
    }

    const bundled = await loadBundledSnapshot(api);
    if (bundled) {
      return {
        enabled: true,
        syncEnabled,
        doc: bundled,
        syncedAt: bundled.generated_at || null,
        source: "bundled",
        lastAttempt,
      };
    }

    return { enabled: true, syncEnabled, doc: null, syncedAt: null, source: "unavailable", lastAttempt };
  }

  function installBasinMapExternalProvider(getState) {
    const existing = Array.isArray(globalThis.fthExternalProviders) ? globalThis.fthExternalProviders : [];
    const filtered = existing.filter((p) => p?.id !== "basinmap");
    filtered.push({
      id: "basinmap",
      buildLink(accepted, colId) {
        const state = typeof getState === "function" ? getState() : null;
        if (!state?.enabled || !state?.doc) return null;
        const info = lookupBasinMapSpecies(state.doc, colId || accepted?.col_id);
        if (!info || !info.primaryUrl) return null;
        return { label: "BasinMap", url: info.primaryUrl, sourceKey: "basinmap" };
      },
    });
    globalThis.fthExternalProviders = filtered;
  }

  globalThis.fthBasinMap = {
    BASINMAP_ENABLED_KEY,
    BASINMAP_SYNC_KEY,
    BASINMAP_CACHE_KEY,
    BASINMAP_LAST_TRY_KEY,
    BASINMAP_ORIGIN,
    BASINMAP_SITE_ORIGIN,
    BASINMAP_SYNC_URL,
    BASINMAP_DATASETS_URL,
    BASINMAP_SNAPSHOT_PATH,
    COL_XR_CITATION,
    SYNC_INTERVAL_MS,
    SCHEMA,
    MAX_MULTI_SPECIES,
    isValidBasinMapDoc,
    lookupBasinMapSpecies,
    buildMultiSpeciesMapUrl,
    formatBasinMapSummary,
    formatTaxonCitation,
    loadBundledSnapshot,
    syncBasinMapSnapshot,
    loadBasinMapState,
    buildFromDatasets,
    installBasinMapExternalProvider,
  };
})();
