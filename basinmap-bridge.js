(() => {
  const BASINMAP_ENABLED_KEY = "fthBasinMapEnabled";
  const BASINMAP_SYNC_KEY = "fthBasinMapSyncEnabled";
  const BASINMAP_TARGET_KEY = "fthBasinMapTarget";
  const BASINMAP_CACHE_KEY = "fthBasinMapCache";
  const BASINMAP_LAST_TRY_KEY = "fthBasinMapLastSyncAttempt";
  const BASINMAP_ORIGIN = "https://data.basinmap.org/*";
  const BASINMAP_TARGETS = Object.freeze({
    staging: "https://staging.basinmap.org",
    production: "https://basinmap.org",
  });
  const BASINMAP_SITE_ORIGIN = BASINMAP_TARGETS.production;
  const BASINMAP_BASE_URL = "https://data.basinmap.org";
  const BASINMAP_SYNC_URL = `${BASINMAP_BASE_URL}/releases/species-maps.json`;
  const BASINMAP_DATASETS_URL = `${BASINMAP_BASE_URL}/releases/datasets.json`;
  const BASINMAP_SNAPSHOT_PATH = "data/basinmap-species.json";
  const COL_XR_CITATION = "Catalogue of Life 2026-10-16 XR (https://doi.org/10.48580/dgzlf)";
  const SYNC_INTERVAL_MS = 24 * 60 * 60 * 1000;
  const SCHEMA = "basinmap-species-maps/1";
  const THREATENED = new Set(["CR", "EN", "VU"]);
  const MAX_MULTI_SPECIES = 40;
  const DEFAULT_PAUSED_ORIGINS = Object.freeze([
    "https://basinmap.org/*",
    "https://staging.basinmap.org/*",
  ]);
  const DEFAULT_PAUSED_APPLIED_KEY = "defaultPausedApplied";

  function isBasinMapFeatureAvailable() {
    return globalThis.fthBuildConfig?.basinMapFeatureAvailable !== false;
  }

  function isBasinMapDefaultPrimary() {
    return isBasinMapFeatureAvailable() && globalThis.fthBuildConfig?.basinMapDefaultPrimary === true;
  }

  function isFreshwaterFishRecord(record) {
    if (!record || typeof record !== "object" || record.is_fish === false) return false;
    if (String(record.rank || "").toLowerCase() !== "species") return false;
    const genusFromLineage = Array.isArray(record.lineage)
      ? record.lineage.find((n) => n?.rank === "genus")?.name || ""
      : "";
    const genusFromName = String(record.accepted_name || record.name || "").trim().split(/\s+/)[0];
    if (genusFromLineage === "Fundulus" || genusFromName === "Fundulus") return true;
    if (typeof record.environment === "number") return (record.environment & 1) !== 0;
    if (typeof record.environment_text === "string") return /\bfreshwater\b/i.test(record.environment_text);
    return false;
  }

  function normalizeBasinMapTarget(value) {
    if (value === "production") return "production";
    if (value === "staging") return "staging";
    return globalThis.fthBuildConfig?.basinMapDefaultTarget === "production" ? "production" : "staging";
  }

  function getBasinMapSiteOrigin(target) {
    return BASINMAP_TARGETS[normalizeBasinMapTarget(target)];
  }

  let activeTarget = normalizeBasinMapTarget();

  function setActiveBasinMapTarget(target) {
    activeTarget = normalizeBasinMapTarget(target);
    return activeTarget;
  }

  function getActiveBasinMapTarget() {
    return activeTarget;
  }

  function getActiveBasinMapSiteOrigin() {
    return getBasinMapSiteOrigin(activeTarget);
  }

  function resolveSiteOrigin(siteOrTarget) {
    if (typeof siteOrTarget === "string" && /^https?:\/\//i.test(siteOrTarget)) {
      return siteOrTarget.replace(/\/+$/, "");
    }
    return getBasinMapSiteOrigin(siteOrTarget || activeTarget);
  }

  function isBasinMapSiteUrl(url) {
    try {
      const parsed = new URL(String(url || ""));
      if (!/^https?:$/i.test(parsed.protocol)) return false;
      const host = parsed.hostname.toLowerCase();
      return host === "basinmap.org" || host === "www.basinmap.org" || host === "staging.basinmap.org";
    } catch {
      return false;
    }
  }

  function applyDefaultPausedSites(stored, isSupported = (v) => typeof v === "string" && v.length > 0) {
    const autoSites = Array.isArray(stored?.autoSites) ? stored.autoSites.filter(isSupported) : [];
    const pausedSet = new Set(Array.isArray(stored?.pausedSites) ? stored.pausedSites.filter(isSupported) : []);
    const appliedSet = new Set(Array.isArray(stored?.[DEFAULT_PAUSED_APPLIED_KEY]) ? stored[DEFAULT_PAUSED_APPLIED_KEY].filter(isSupported) : []);
    let seeded = false;
    for (const origin of DEFAULT_PAUSED_ORIGINS) {
      if (!isSupported(origin) || appliedSet.has(origin)) continue;
      appliedSet.add(origin);
      if (!autoSites.includes(origin) && !pausedSet.has(origin)) {
        pausedSet.add(origin);
      }
      seeded = true;
    }
    return {
      pausedSites: [...pausedSet],
      applied: [...appliedSet],
      seeded,
    };
  }

  let bundledPromise;
  const taxonIndexCache = new WeakMap();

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

  function buildSpeciesMapUrl(colKey, datasetId, report, siteOrigin) {
    const key = encodeURIComponent(String(colKey || ""));
    if (!key) return "";
    const origin = resolveSiteOrigin(siteOrigin);
    const params = [];
    if (datasetId && datasetId !== "default") {
      params.push(`dataset=${encodeURIComponent(datasetId)}`);
      params.push(`report=${encodeURIComponent(report || "species")}`);
    } else if (report) {
      params.push(`report=${encodeURIComponent(report)}`);
    }
    params.push(`species=${key}`);
    return `${origin}/?${params.join("&")}`;
  }

  function buildTaxonMapUrl(kind, name, datasetId, embed = false, siteOrigin) {
    if (!kind || !name) return "";
    const origin = resolveSiteOrigin(siteOrigin);
    const params = [];
    if (embed) params.push("embed=1");
    if (datasetId && datasetId !== "default") params.push(`dataset=${encodeURIComponent(datasetId)}`);
    params.push(`taxon=${encodeURIComponent(`${kind}:${name}`)}`);
    return `${origin}/?${params.join("&")}`;
  }

  function buildGenusPageUrl(genusName, siteOrigin) {
    const clean = String(genusName || "").trim();
    if (!clean) return "";
    const origin = resolveSiteOrigin(siteOrigin);
    return `${origin}/genus?name=${encodeURIComponent(clean)}`;
  }

  function buildHabitatPageUrl(colKey, datasetIdOrOrigin, siteOrigin) {
    const key = String(colKey || "").trim();
    if (!key) return "";
    let datasetId = "";
    let originArg = siteOrigin;
    if (siteOrigin === undefined && typeof datasetIdOrOrigin === "string") {
      if (datasetIdOrOrigin === "staging" || datasetIdOrOrigin === "production" || /^https?:\/\//i.test(datasetIdOrOrigin)) {
        originArg = datasetIdOrOrigin;
      } else {
        datasetId = datasetIdOrOrigin.trim();
      }
    } else if (typeof datasetIdOrOrigin === "string") {
      datasetId = datasetIdOrOrigin.trim();
    }
    const origin = resolveSiteOrigin(originArg);
    if (datasetId && datasetId !== "default") {
      return `${origin}/habitat?dataset=${encodeURIComponent(datasetId)}&species=${encodeURIComponent(key)}`;
    }
    return `${origin}/habitat?species=${encodeURIComponent(key)}`;
  }

  function buildComparePageUrl(colKeys, docOrOrigin, siteOrigin) {
    if (!Array.isArray(colKeys)) return "";
    const hasDoc = isValidBasinMapDoc(docOrOrigin);
    const origin = resolveSiteOrigin(hasDoc ? siteOrigin : docOrOrigin);
    const seen = new Set();
    const items = [];
    for (const raw of colKeys) {
      const k = String(raw || "").trim();
      if (!k) continue;
      if (hasDoc) {
        const sp = lookupBasinMapSpecies(docOrOrigin, k, origin);
        if (!sp || seen.has(sp.key)) continue;
        seen.add(sp.key);
        const ds = sp.primaryMapId || "default";
        items.push(`${encodeURIComponent(ds)}:${encodeURIComponent(sp.key)}`);
      } else {
        const colonIdx = k.indexOf(":");
        if (colonIdx > 0) {
          const ds = k.slice(0, colonIdx).trim();
          const spKey = k.slice(colonIdx + 1).trim();
          if (!spKey || seen.has(spKey)) continue;
          seen.add(spKey);
          items.push(`${encodeURIComponent(ds)}:${encodeURIComponent(spKey)}`);
        } else {
          if (seen.has(k)) continue;
          seen.add(k);
          items.push(encodeURIComponent(k));
        }
      }
      if (items.length >= 3) break;
    }
    if (items.length < 2) return "";
    return `${origin}/compare?species=${items.join(",")}`;
  }

  function buildMapsCatalogUrl(siteOrigin) {
    const origin = resolveSiteOrigin(siteOrigin);
    return `${origin}/?report=maps`;
  }

  function buildBasinMapSearchUrl(doc, text, matchedRecord, siteOrigin) {
    const origin = resolveSiteOrigin(siteOrigin);
    if (matchedRecord && typeof matchedRecord === "object") {
      const sp = lookupBasinMapSpecies(doc, matchedRecord, origin);
      if (sp?.primaryUrl) return sp.primaryUrl;
      const tax = lookupBasinMapTaxon(doc, matchedRecord, origin);
      if (tax?.primaryUrl) return tax.primaryUrl;
      if (matchedRecord.col_id && matchedRecord.rank === "species") {
        return buildSpeciesMapUrl(matchedRecord.col_id, "", "", origin);
      }
      if (matchedRecord.rank === "genus" && matchedRecord.name) {
        return buildGenusPageUrl(matchedRecord.name, origin);
      }
      if (matchedRecord.rank === "family" && matchedRecord.name) {
        return buildTaxonMapUrl("family", matchedRecord.name, "", false, origin);
      }
    }
    const clean = String(text || "").trim().replace(/\s+/g, " ");
    if (!clean) return "";
    if (/^[A-Z][a-z]+idae$/.test(clean)) return buildTaxonMapUrl("family", clean, "", false, origin);
    const binMatch = /^([A-Z][a-z]{2,})(?:\s+\([A-Z][a-z]+\))?\s+([a-z][a-z-]{1,})(?:\s+[a-z][a-z-]{1,})?$/.exec(clean);
    if (binMatch) {
      const spName = `${binMatch[1]} ${binMatch[2]}`.toLowerCase();
      if (isValidBasinMapDoc(doc)) {
        for (const [key, row] of Object.entries(doc.species)) {
          if (typeof row?.[0] === "string" && row[0].toLowerCase() === spName) {
            return lookupBasinMapSpecies(doc, key, origin)?.primaryUrl || buildSpeciesMapUrl(key, "", "", origin);
          }
        }
      }
      return buildGenusPageUrl(binMatch[1], origin);
    }
    if (/^[A-Z][a-z]{2,}$/.test(clean)) return buildGenusPageUrl(clean, origin);
    return buildTaxonMapUrl("common", clean, "", false, origin);
  }

  function buildBasinMapEmbedUrl(info, siteOrigin) {
    if (!info || typeof info !== "object") return "";
    const origin = resolveSiteOrigin(siteOrigin);
    if (info.embedUrl && !siteOrigin) return String(info.embedUrl);
    if (info.kind && info.name) return buildTaxonMapUrl(info.kind, info.name, info.primaryMapId, true, origin);
    if (info.name) return buildTaxonMapUrl("species", info.name, info.primaryMapId, true, origin);
    if (info.key) {
      const params = ["embed=1"];
      if (info.primaryMapId && info.primaryMapId !== "default") params.push(`dataset=${encodeURIComponent(info.primaryMapId)}`);
      params.push(`species=${encodeURIComponent(String(info.key))}`);
      return `${origin}/?${params.join("&")}`;
    }
    return "";
  }

  function escAttr(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/"/g, "&quot;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function formatBasinMapEmbedHtml(info) {
    const src = buildBasinMapEmbedUrl(info);
    if (!src) return "";
    const title = `BasinMap: ${String(info.name || info.key || "Distribution")}`;
    return `<iframe src="${escAttr(src)}" title="${escAttr(title)}" width="100%" height="420" style="border:0;border-radius:8px;" loading="lazy" referrerpolicy="no-referrer"></iframe>`;
  }

  function getTaxonIndex(doc) {
    if (!isValidBasinMapDoc(doc)) return null;
    if (taxonIndexCache.has(doc)) return taxonIndexCache.get(doc);
    const genera = new Map();
    const families = new Map();
    const familyAgg = new Map();
    const coveredFamilies = new Set();
    const mapRecords = new Map();
    const byName = new Map();
    const ambiguousNames = new Set();

    for (const [spKey, row] of Object.entries(doc.species)) {
      if (!Array.isArray(row) || typeof row[0] !== "string") continue;
      const spNameKey = row[0].trim().toLowerCase();
      if (spNameKey.includes(" ")) {
        if (byName.has(spNameKey)) {
          byName.delete(spNameKey);
          ambiguousNames.add(spNameKey);
        } else if (!ambiguousNames.has(spNameKey)) {
          byName.set(spNameKey, spKey);
        }
      }
      const rowFlags = row[2] && typeof row[2] === "object" ? row[2] : null;
      const famName = typeof rowFlags?.family === "string" ? rowFlags.family.trim() : "";
      const famKey = famName ? famName.toLowerCase() : "";
      if (famKey) coveredFamilies.add(famKey);

      const genus = row[0].trim().split(/\s+/)[0] || "";
      const gKey = /^[A-Z][a-z-]+$/.test(genus) ? genus.toLowerCase() : "";
      let g = gKey ? genera.get(gKey) : null;
      if (gKey && !g) {
        g = { name: genus, speciesCount: 0, records: 0, byMap: new Map() };
        genera.set(gKey, g);
      }
      if (g) g.speciesCount += 1;

      let fAgg = famKey ? familyAgg.get(famKey) : null;
      if (famKey && !fAgg) {
        fAgg = { name: famName, speciesCount: 0, records: 0, byMap: new Map() };
        familyAgg.set(famKey, fAgg);
      }
      if (fAgg) fAgg.speciesCount += 1;

      const pairs = Array.isArray(row[1]) ? row[1] : [];
      const seenMaps = new Set();
      let maxRec = 0;
      for (const pair of pairs) {
        if (!Array.isArray(pair)) continue;
        const m = doc.maps[Number(pair[0]) || 0];
        if (!m?.id) continue;
        const mid = String(m.id);
        const mTitle = String(m.title || mid);
        const rec = Number(pair[1]) || 0;
        if (rec > maxRec) maxRec = rec;
        mapRecords.set(mid, (mapRecords.get(mid) || 0) + rec);
        if (!seenMaps.has(mid)) {
          seenMaps.add(mid);
          if (g) {
            const cur = g.byMap.get(mid) || { id: mid, title: mTitle, speciesCount: 0, records: 0 };
            cur.speciesCount += 1;
            cur.records += rec;
            g.byMap.set(mid, cur);
          }
          if (fAgg) {
            const curF = fAgg.byMap.get(mid) || { id: mid, title: mTitle, speciesCount: 0, records: 0 };
            curF.speciesCount += 1;
            curF.records += rec;
            fAgg.byMap.set(mid, curF);
          }
        }
      }
      if (g) g.records += maxRec;
      if (fAgg) fAgg.records += maxRec;
    }

    const byId = new Map();
    for (const m of doc.maps) {
      if (!m?.id) continue;
      const mid = String(m.id);
      const title = String(m.title || mid);
      byId.set(mid, { id: mid, title, speciesCount: Number(m.species) || 0, records: mapRecords.get(mid) || 0 });
      const candidates = [mid.trim().toLowerCase()];
      const paren = /\(([^)]+)\)/.exec(title);
      if (paren?.[1]) {
        for (const tok of paren[1].split(/[,\s]+/)) {
          if (/^[A-Za-z]+idae$/i.test(tok)) candidates.push(tok.toLowerCase());
        }
      }
      for (const key of candidates) {
        if (key && key.endsWith("idae")) {
          families.set(key, byId.get(mid));
        }
      }
    }
    if (!families.has("cottidae") && !familyAgg.has("cottidae") && byId.has("sculpins")) {
      families.set("cottidae", byId.get("sculpins"));
    }

    for (const key of families.keys()) coveredFamilies.add(key);

    const built = { genera, families, familyAgg, coveredFamilies, byName };
    taxonIndexCache.set(doc, built);
    return built;
  }

  function lookupBasinMapTaxon(doc, record, siteOrigin) {
    if (!isValidBasinMapDoc(doc) || !record || typeof record !== "object") return null;
    const rank = String(record.rank || "").toLowerCase();
    const rawName = String(record.accepted_name || record.name || "").trim();
    if (!rawName || (rank !== "genus" && rank !== "family")) return null;
    const idx = getTaxonIndex(doc);
    if (!idx) return null;
    const origin = resolveSiteOrigin(siteOrigin);

    if (rank === "genus") {
      const g = idx.genera.get(rawName.toLowerCase());
      if (!g || !g.speciesCount) {
        const famNode = Array.isArray(record.lineage)
          ? record.lineage.find((n) => n && n.rank === "family" && n.name)
          : null;
        if (famNode && idx.coveredFamilies?.has(String(famNode.name).trim().toLowerCase())) {
          return {
            kind: "genus",
            name: rawName,
            speciesCount: 0,
            records: 0,
            viaFamily: true,
            primaryMapId: "default",
            primaryMapTitle: String(famNode.name),
            primaryUrl: buildGenusPageUrl(rawName, origin),
            embedUrl: "",
            maps: [],
          };
        }
        return null;
      }
      const ranked = [...g.byMap.values()].sort(
        (a, b) => b.speciesCount - a.speciesCount || b.records - a.records || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
      );
      const primary = ranked[0] || { id: "default", title: "", speciesCount: g.speciesCount, records: g.records };
      return {
        kind: "genus",
        name: g.name,
        speciesCount: g.speciesCount,
        records: g.records,
        primaryMapId: primary.id,
        primaryMapTitle: primary.title,
        primaryUrl: buildGenusPageUrl(g.name, origin),
        embedUrl: buildTaxonMapUrl("genus", g.name, primary.id, true, origin),
        maps: ranked,
      };
    }

    const fam = idx.families.get(rawName.toLowerCase());
    if (fam) {
      return {
        kind: "family",
        name: rawName,
        speciesCount: fam.speciesCount,
        records: fam.records,
        primaryMapId: fam.id,
        primaryMapTitle: fam.title,
        primaryUrl: buildTaxonMapUrl("family", rawName, fam.id, false, origin),
        embedUrl: buildTaxonMapUrl("family", rawName, fam.id, true, origin),
        maps: [{ id: fam.id, title: fam.title, speciesCount: fam.speciesCount, records: fam.records }],
      };
    }

    const agg = idx.familyAgg?.get(rawName.toLowerCase());
    if (!agg || !agg.speciesCount) return null;
    const rankedFam = [...agg.byMap.values()].sort(
      (a, b) =>
        Number(a.id === "invasive-watch") - Number(b.id === "invasive-watch") ||
        b.speciesCount - a.speciesCount ||
        b.records - a.records ||
        (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
    );
    const primaryFam = rankedFam[0] || { id: "default", title: "", speciesCount: agg.speciesCount, records: agg.records };
    return {
      kind: "family",
      name: agg.name,
      speciesCount: agg.speciesCount,
      records: agg.records,
      primaryMapId: primaryFam.id,
      primaryMapTitle: primaryFam.title,
      primaryUrl: buildTaxonMapUrl("family", agg.name, primaryFam.id, false, origin),
      embedUrl: buildTaxonMapUrl("family", agg.name, primaryFam.id, true, origin),
      maps: rankedFam,
    };
  }

  function matchesBasinMapFilter(doc, record, mode = "all") {
    if (!mode || mode === "all" || !isValidBasinMapDoc(doc) || !record) return true;
    const sp = record.rank === "species" ? lookupBasinMapSpecies(doc, record) : null;
    if (mode === "invasive") return Boolean(sp?.invasiveWatch);
    if (mode === "single-basin") return Boolean(sp?.singleBasin);
    if (mode === "mapped") {
      if (sp) return true;
      return Boolean(lookupBasinMapTaxon(doc, record));
    }
    return true;
  }

  function buildMultiSpeciesMapUrl(doc, colKeys, maxKeys = MAX_MULTI_SPECIES, siteOrigin) {
    if (!isValidBasinMapDoc(doc) || !Array.isArray(colKeys)) return null;
    const origin = resolveSiteOrigin(siteOrigin);
    const limit = Math.max(1, Number(maxKeys) || MAX_MULTI_SPECIES);
    const seen = new Set();
    const covered = [];
    for (const raw of colKeys) {
      const info = lookupBasinMapSpecies(doc, raw, origin);
      if (!info || seen.has(info.key)) continue;
      seen.add(info.key);
      covered.push(info.key);
    }
    if (!covered.length) return null;
    if (covered.length === 1) {
      const info = lookupBasinMapSpecies(doc, covered[0], origin);
      const group = {
        datasetId: info.primaryMapId || "default",
        title: info.primaryMapTitle || info.primaryMapId || "default",
        count: 1,
        totalCount: 1,
        records: info.records,
        keys: [covered[0]],
        url: info.primaryUrl,
      };
      return {
        url: info.primaryUrl,
        count: 1,
        primaryCount: 1,
        totalCovered: 1,
        datasetId: group.datasetId,
        datasetTitle: group.title,
        overlays: [],
        multiMap: false,
        groups: [group],
        keys: [covered[0]],
      };
    }

    const byGroup = new Map();
    const chosen = covered.slice(0, limit);
    for (const key of covered) {
      const info = lookupBasinMapSpecies(doc, key, origin);
      if (!info) continue;
      const mapObj = info.maps.find((m) => m.id && m.id !== "invasive-watch") || info.maps[0];
      const datasetId = mapObj?.id || "default";
      const title = mapObj?.title || datasetId;
      let grp = byGroup.get(datasetId);
      if (!grp) {
        grp = { datasetId, title, keys: [], records: 0 };
        byGroup.set(datasetId, grp);
      }
      grp.keys.push(key);
      grp.records += Number(mapObj?.records) || 0;
    }

    const shortMapTitle = (t) => String(t || "").replace(/\s*\([^)]*\)\s*(?::.*)?$/, "").replace(/\s*:.*$/, "").trim();
    const groups = [...byGroup.values()]
      .sort((a, b) => b.keys.length - a.keys.length || b.records - a.records || (a.datasetId < b.datasetId ? -1 : a.datasetId > b.datasetId ? 1 : 0))
      .map((g) => {
        const sliced = g.keys.slice(0, limit);
        let url;
        if (sliced.length === 1) {
          url = buildSpeciesMapUrl(sliced[0], g.datasetId, "", origin);
        } else {
          const p = [];
          if (g.datasetId && g.datasetId !== "default") p.push(`dataset=${encodeURIComponent(g.datasetId)}`);
          p.push(`species=${sliced.map((k) => encodeURIComponent(k)).join(",")}`);
          url = `${origin}/?${p.join("&")}`;
        }
        return {
          datasetId: g.datasetId,
          title: g.title,
          shortTitle: shortMapTitle(g.title) || g.datasetId,
          count: sliced.length,
          totalCount: g.keys.length,
          records: g.records,
          keys: sliced,
          url,
        };
      });

    const hasAllFishes = doc.maps.some((m) => m && m.id === "all_fishes");
    if (groups.length > 1 && hasAllFishes) {
      const params = [
        "dataset=all_fishes",
        `species=${chosen.map((k) => encodeURIComponent(k)).join(",")}`,
      ];
      return {
        url: `${origin}/?${params.join("&")}`,
        count: chosen.length,
        primaryCount: chosen.length,
        totalCovered: covered.length,
        datasetId: "all_fishes",
        datasetTitle: "All fishes together",
        datasetShortTitle: "All fishes",
        overlays: [],
        multiMap: true,
        groups,
        keys: chosen,
      };
    }

    const primary = groups[0];
    return {
      url: primary.url,
      count: primary.count,
      primaryCount: primary.count,
      totalCovered: covered.length,
      datasetId: primary.datasetId,
      datasetTitle: primary.title,
      datasetShortTitle: primary.shortTitle,
      overlays: [],
      multiMap: groups.length > 1,
      groups,
      keys: chosen,
    };
  }

  function resolveSpeciesMapKey(doc, keyOrRecord) {
    if (!isValidBasinMapDoc(doc) || !keyOrRecord) return "";
    const byName = getTaxonIndex(doc)?.byName;
    if (typeof keyOrRecord === "object") {
      const rawCol = String(keyOrRecord.col_id || "").trim();
      if (rawCol) return Object.hasOwn(doc.species, rawCol) ? rawCol : "";
      const rank = String(keyOrRecord.rank || "").toLowerCase();
      if (rank && rank !== "species") return "";
      const name = String(keyOrRecord.accepted_name || keyOrRecord.name || "").trim().toLowerCase();
      return name && byName ? (byName.get(name) || "") : "";
    }
    const raw = String(keyOrRecord).trim();
    if (!raw) return "";
    if (Object.hasOwn(doc.species, raw)) return raw;
    if (raw.includes(" ") && byName) return byName.get(raw.toLowerCase()) || "";
    return "";
  }

  function lookupBasinMapSpecies(doc, keyOrRecord, siteOrigin) {
    const key = resolveSpeciesMapKey(doc, keyOrRecord);
    if (!key) return null;
    const row = Object.hasOwn(doc.species, key) ? doc.species[key] : null;
    if (!Array.isArray(row) || row.length < 2) return null;
    const origin = resolveSiteOrigin(siteOrigin);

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
          url: buildSpeciesMapUrl(key, meta?.id ? String(meta.id) : "", "", origin),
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
      invasiveUrl: invasiveEntry ? buildSpeciesMapUrl(key, "invasive-watch", "species", origin) : "",
      habitatUrl: buildHabitatPageUrl(key, primary.id, origin),
      sensitive: Boolean(flags.sensitive),
      iucn: typeof flags.iucn === "string" ? flags.iucn : "",
      primaryMapId: primary.id,
      primaryMapTitle: primary.title,
      primaryUrl: buildSpeciesMapUrl(key, primary.id, "", origin),
      maps: entries,
    };
  }

  function formatNumber(value) {
    const n = Number(value) || 0;
    return globalThis.fthI18n?.number ? globalThis.fthI18n.number(n) : n.toLocaleString();
  }

  function formatBasinMapSummary(info, translate) {
    if (!info) return "";
    const t = typeof translate === "function" ? translate : (s) => s;
    const records = Number(info.records) || 0;
    const basins = Number(info.basins) || 0;
    if (records <= 0) return t("BasinMap checklist · 0 GBIF records");
    const recFmt = formatNumber(records);
    const basFmt = formatNumber(basins);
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

  function formatBasinMapTaxonSummary(info, translate) {
    if (!info) return "";
    const t = typeof translate === "function" ? translate : (s) => s;
    const spCount = Number(info.speciesCount) || 0;
    const records = Number(info.records) || 0;
    if (info.viaFamily && !spCount) {
      return t("BasinMap genus page");
    }
    const spFmt = formatNumber(spCount);
    const recFmt = formatNumber(records);
    if (records > 0) {
      return t("{species} mapped species · {records} GBIF records")
        .replace("{species}", spFmt)
        .replace("{records}", recFmt);
    }
    return t("{species} mapped species").replace("{species}", spFmt);
  }

  function appendBasinMapCards(ownerDoc, container, record, bmDoc, { interactive = true, translate } = {}) {
    if (!bmDoc || !record || !container || !ownerDoc) return null;
    const t = typeof translate === "function" ? translate : (k) => globalThis.fthI18n?.t?.(k) ?? k;
    const spInfo = record.rank === "species" ? lookupBasinMapSpecies(bmDoc, record) : null;
    const taxInfo = !spInfo ? lookupBasinMapTaxon(bmDoc, record) : null;
    const bmTarget = spInfo || taxInfo;
    if (!bmTarget) return null;

    const bmRow = ownerDoc.createElement("div");
    bmRow.className = "basinmap-meta";

    const sumSpan = ownerDoc.createElement("span");
    sumSpan.className = "basinmap-summary";
    sumSpan.dataset.noI18n = "";
    sumSpan.textContent = spInfo ? formatBasinMapSummary(spInfo, t) : formatBasinMapTaxonSummary(taxInfo, t);
    bmRow.append(sumSpan);

    if (spInfo) {
      if (spInfo.singleBasin) {
        const s = ownerDoc.createElement("span");
        s.className = "bm-pill bm-pill-narrow";
        s.textContent = t("1 basin (GBIF)");
        bmRow.append(s);
      }
      if (spInfo.invasiveWatch && spInfo.invasiveUrl) {
        const inv = ownerDoc.createElement("a");
        inv.className = "bm-pill bm-pill-invasive";
        inv.href = spInfo.invasiveUrl;
        inv.target = "_blank";
        inv.rel = "noopener noreferrer";
        inv.textContent = t("Invasive watch ↗");
        inv.title = t("Tracked on BasinMap invasive watch (introduced outside its native range)");
        bmRow.append(inv);
      }
      if (spInfo.sensitive) {
        const sen = ownerDoc.createElement("span");
        sen.className = "bm-pill bm-pill-sensitive";
        sen.textContent = t("Sensitive");
        sen.title = t("Threatened or collector-sensitive species — BasinMap withholds exact collecting localities");
        sen.setAttribute("aria-label", sen.title);
        bmRow.append(sen);
      }
      for (const m of spInfo.maps) {
        if (!m.id || m.id === spInfo.primaryMapId || m.id === "invasive-watch" || !m.url) continue;
        const also = ownerDoc.createElement("a");
        also.className = "bm-pill bm-pill-also";
        also.dataset.noI18n = "";
        also.href = m.url;
        also.target = "_blank";
        also.rel = "noopener noreferrer";
        also.textContent = t("Also in {map} ↗").replace("{map}", m.title || m.id);
        bmRow.append(also);
      }
    }

    let miniWrap = null;
    if (spInfo && interactive && spInfo.habitatUrl) {
      const hab = ownerDoc.createElement("a");
      hab.className = "taxon-reference bm-habitat-link";
      hab.href = spInfo.habitatUrl;
      hab.target = "_blank";
      hab.rel = "noopener noreferrer";
      hab.textContent = t("Habitat ↗");
      hab.title = t("View river-basin climate and habitat profile on BasinMap");
      bmRow.append(hab);
    }
    const embedUrl = interactive ? buildBasinMapEmbedUrl(bmTarget) : "";
    if (embedUrl) {
      const btn = ownerDoc.createElement("button");
      btn.type = "button";
      btn.className = "bm-preview-btn";
      btn.setAttribute("aria-expanded", "false");
      btn.textContent = t("Preview map");
      btn.title = t("Load interactive BasinMap inside this card");
      btn.addEventListener("click", () => {
        if (miniWrap) {
          miniWrap.remove();
          miniWrap = null;
          btn.setAttribute("aria-expanded", "false");
          btn.textContent = t("Preview map");
          return;
        }
        miniWrap = ownerDoc.createElement("div");
        miniWrap.className = "basinmap-mini-wrap";
        const frame = ownerDoc.createElement("iframe");
        frame.className = "basinmap-mini-frame";
        frame.src = embedUrl;
        frame.loading = "lazy";
        frame.setAttribute("referrerpolicy", "no-referrer");
        frame.title = "BasinMap: " + String(bmTarget.name || bmTarget.key || "");
        miniWrap.append(frame);
        bmRow.after(miniWrap);
        btn.setAttribute("aria-expanded", "true");
        btn.textContent = t("Hide map");
      });
      bmRow.append(btn);
    }

    container.append(bmRow);
    return bmTarget;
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
    if (!isBasinMapFeatureAvailable()) {
      setActiveBasinMapTarget("production");
      return {
        available: false,
        enabled: false,
        syncEnabled: false,
        target: "production",
        siteOrigin: BASINMAP_TARGETS.production,
        doc: null,
        syncedAt: null,
        source: "disabled",
        lastAttempt: 0,
      };
    }
    if (!api?.storage?.local) {
      const target = setActiveBasinMapTarget();
      return {
        available: true,
        enabled: false,
        syncEnabled: false,
        target,
        siteOrigin: getBasinMapSiteOrigin(target),
        doc: null,
        syncedAt: null,
        source: "disabled",
      };
    }
    const stored = await api.storage.local.get([
      BASINMAP_ENABLED_KEY,
      BASINMAP_SYNC_KEY,
      BASINMAP_TARGET_KEY,
      BASINMAP_CACHE_KEY,
      BASINMAP_LAST_TRY_KEY,
    ]);
    const defaultEnabled = globalThis.fthBuildConfig?.basinMapDefaultEnabled !== false;
    const enabled = stored?.[BASINMAP_ENABLED_KEY] !== undefined
      ? stored[BASINMAP_ENABLED_KEY] === true
      : defaultEnabled;
    const syncEnabled = stored?.[BASINMAP_SYNC_KEY] === true;
    const target = setActiveBasinMapTarget(stored?.[BASINMAP_TARGET_KEY]);
    const siteOrigin = getBasinMapSiteOrigin(target);
    const lastAttempt = Number(stored?.[BASINMAP_LAST_TRY_KEY]) || 0;
    if (!enabled) {
      return {
        available: true,
        enabled: false,
        syncEnabled,
        target,
        siteOrigin,
        doc: null,
        syncedAt: null,
        source: "disabled",
        lastAttempt,
      };
    }

    const cached = stored?.[BASINMAP_CACHE_KEY];
    if (isValidBasinMapDoc(cached?.doc)) {
      return {
        available: true,
        enabled: true,
        syncEnabled,
        target,
        siteOrigin,
        doc: cached.doc,
        syncedAt: cached.syncedAt || cached.doc.generated_at || null,
        source: "synced",
        lastAttempt,
      };
    }

    const bundled = await loadBundledSnapshot(api);
    if (bundled) {
      return {
        available: true,
        enabled: true,
        syncEnabled,
        target,
        siteOrigin,
        doc: bundled,
        syncedAt: bundled.generated_at || null,
        source: "bundled",
        lastAttempt,
      };
    }

    return {
      available: true,
      enabled: true,
      syncEnabled,
      target,
      siteOrigin,
      doc: null,
      syncedAt: null,
      source: "unavailable",
      lastAttempt,
    };
  }

  function installBasinMapExternalProvider(getState) {
    const existing = Array.isArray(globalThis.fthExternalProviders) ? globalThis.fthExternalProviders : [];
    const filtered = existing.filter((p) => p?.id !== "basinmap");
    filtered.push({
      id: "basinmap",
      sourceKey: "basinmap",
      shortLabel: "BasinMap",
      isDefaultPrimary(accepted, colId) {
        if (!isBasinMapDefaultPrimary()) return false;
        const state = typeof getState === "function" ? getState() : null;
        if (!state?.enabled || !state?.doc) return false;
        if (String(accepted?.rank || "").toLowerCase() === "genus") {
          return Boolean(accepted?.is_fish !== false && lookupBasinMapTaxon(state.doc, accepted));
        }
        const target = (accepted && typeof accepted === "object")
          ? (colId && colId !== accepted.col_id ? { ...accepted, col_id: colId } : accepted)
          : colId;
        if (!lookupBasinMapSpecies(state.doc, target)) return false;
        if (isFreshwaterFishRecord(accepted)) return true;
        // Provisionally accepted or newly indexed species often lack a FishBase
        // environment tag (environment === 0 / undefined). Since BasinMap is a
        // freshwater river-basin atlas, promote them when covered by BasinMap as
        // long as they are not explicitly tagged brackish/marine-only.
        const hasExplicitEnv =
          (typeof accepted?.environment === "number" && accepted.environment > 0) ||
          (typeof accepted?.environment_text === "string" && accepted.environment_text.trim().length > 0);
        return accepted?.is_fish !== false && String(accepted?.rank || "").toLowerCase() === "species" && !hasExplicitEnv;
      },
      buildLink(accepted, colId) {
        if (!isBasinMapFeatureAvailable()) return null;
        const state = typeof getState === "function" ? getState() : null;
        if (!state?.enabled || !state?.doc) return null;
        const origin = resolveSiteOrigin(state.siteOrigin || state.target);
        const target = (accepted && typeof accepted === "object")
          ? (colId && colId !== accepted.col_id ? { ...accepted, col_id: colId } : accepted)
          : colId;
        const info =
          lookupBasinMapSpecies(state.doc, target, origin) ||
          lookupBasinMapTaxon(state.doc, accepted, origin);
        if (!info || !info.primaryUrl) return null;
        return { label: "BasinMap", url: info.primaryUrl, sourceKey: "basinmap" };
      },
    });
    globalThis.fthExternalProviders = filtered;
  }

  globalThis.fthBasinMap = {
    BASINMAP_ENABLED_KEY,
    BASINMAP_SYNC_KEY,
    BASINMAP_TARGET_KEY,
    BASINMAP_CACHE_KEY,
    BASINMAP_LAST_TRY_KEY,
    BASINMAP_ORIGIN,
    BASINMAP_TARGETS,
    BASINMAP_SITE_ORIGIN,
    BASINMAP_SYNC_URL,
    BASINMAP_DATASETS_URL,
    BASINMAP_SNAPSHOT_PATH,
    COL_XR_CITATION,
    SYNC_INTERVAL_MS,
    SCHEMA,
    MAX_MULTI_SPECIES,
    DEFAULT_PAUSED_ORIGINS,
    DEFAULT_PAUSED_APPLIED_KEY,
    isBasinMapFeatureAvailable,
    isBasinMapDefaultPrimary,
    isFreshwaterFishRecord,
    normalizeBasinMapTarget,
    getBasinMapSiteOrigin,
    setActiveBasinMapTarget,
    getActiveBasinMapTarget,
    getActiveBasinMapSiteOrigin,
    isBasinMapSiteUrl,
    applyDefaultPausedSites,
    isValidBasinMapDoc,
    lookupBasinMapSpecies,
    lookupBasinMapTaxon,
    matchesBasinMapFilter,
    buildSpeciesMapUrl,
    buildTaxonMapUrl,
    buildGenusPageUrl,
    buildHabitatPageUrl,
    buildComparePageUrl,
    buildMapsCatalogUrl,
    buildMultiSpeciesMapUrl,
    buildBasinMapSearchUrl,
    buildBasinMapEmbedUrl,
    formatBasinMapEmbedHtml,
    formatBasinMapSummary,
    formatBasinMapTaxonSummary,
    appendBasinMapCards,
    formatTaxonCitation,
    loadBundledSnapshot,
    syncBasinMapSnapshot,
    loadBasinMapState,
    buildFromDatasets,
    installBasinMapExternalProvider,
  };
})();
