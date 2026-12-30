import {scanWithPdfHyphens} from "./pdf-hyphens.mjs";
import {lineTails,nameAcrossBreak} from "./pdf-breaks.mjs";
import {REVIEWED_SPELLINGS,REVIEWED_COMBINATIONS} from "./spelling-variants.mjs";
import {createContextScanner,INVERTED_ABBR_HINT,INVERTED_ABBR_LINE} from "./context-matcher.mjs";
import {createCommonNameMatcher} from "./common-name-matcher.mjs";
import {normalizeMatching} from "./matching-options.mjs";
import {EXTRA_FILTERS, referenceMatches, environmentText, effectiveEnvironment} from "./reference-filters.mjs";
import {buildTaxonExternalLinks} from "./taxon-external-links.mjs";
export const RANKS = ["order", "family", "genus", "species"];
export const CITATION = "Catalogue of Life (2026). Catalogue of Life, 2026-10-16 XR. https://doi.org/10.48580/dgzlf. CC BY 4.0. Adapted local index; FishBase, ChecklistBank 1010, 2026-11-01, https://doi.org/10.48580/d37v (CC BY 4.0); IUCN Red List 2026-1, https://doi.org/10.15468/0qnb58 (CC BY 4.0); iNaturalist taxonomy snapshot 2026-11-01, https://www.inaturalist.org/pages/developers (taxon IDs).";
export function describe(index, id, extras = null) {
  const row = index.taxa[id];
  if (!row) return null;
  const lineage = [];
  for (let cursor = id; cursor >= 0; cursor = index.taxa[cursor][2]) {
    const ancestor = index.taxa[cursor];
    lineage.unshift({id: cursor, name: ancestor[0], rank: RANKS[ancestor[1]]});
  }
  const canonical = index.canonical[id];
  const external_links = buildTaxonExternalLinks(canonical);
  const url = key => external_links.find(link => link.sourceKey === key)?.url || "";
  const water_range = extras?.waterRanges?.ranges?.[String(id)] || null;
  const effEnv = effectiveEnvironment(canonical, lineage);
  return {
    ...canonical,
    ...(effEnv != null ? { environment: effEnv } : {}),
    id, name: canonical.accepted_name, lineage, external_links,
    provisional: Boolean(row[3] & 1), extinct: Boolean(row[3] & 2),
    col: url("col"), direct: Boolean(url("col")), gbif: url("gbif"),
    fishbase: url("fishbase"), inat: url("inat"), iucn: url("iucn"),
    environment_text: environmentText(effEnv), iucn_version: index.sources?.iucn?.version || "",
    ...(water_range ? { water_range } : {})
  };
}

export function createMatcher(source, extras = {}) {
  // The persisted canonical objects own identifiers; compact rows are an
  // internal scan optimization. Aliases only reference accepted record IDs.
  const canonical = source.taxa.map((row, id) => Array.isArray(row) ? {
    accepted_name: row[0], rank: RANKS[row[1]], parent_id: row[2], flags: row[3],
    col_id: source.links?.[id]?.[0] || null, fb_spec_code: null,
    gbif_backbone_key: null, is_fish: true
  } : {...row});
  if (source.sources?.fishbase) for (const record of canonical) record.fishbase_checked = true;
  const fields = source.references?.fields || [];
  for (const row of source.references?.rows || []) {
    const record = canonical[row[0]];
    if (!record) continue;
    fields.forEach((field,i) => { if (row[i+1] != null) record[field] = row[i+1]; });
  }
  const index = {...source, canonical, taxa: canonical.map(row =>
    [row.accepted_name, RANKS.indexOf(row.rank), row.parent_id, row.flags])};
  const aliasStatuses = new Map(source.aliases.filter(row => row[2])
    .map(([name, id, status]) => [name + "|" + id, status]));
  const names = new Map();
  function insert(name, id) {
    const entry = names.get(name);
    if (!entry) names.set(name, [id]);
    else if (!entry.includes(id)) entry.push(id);
  }
  index.taxa.forEach((row, id) => insert(row[0], id));
  index.aliases.forEach(([name, id]) => insert(name, id));
  // A species name that is accepted today means that species, even when the
  // same name is also listed as a synonym of others (often a misapplied name:
  // "Leporinus desmotes" under L. fasciatus). Two accepted records of one name, and
  // provisional or extinct ones, stay for review. The match keeps a note of
  // the other species, since an older text may mean one of them.
  const alsoSynonymOf = new Map();
  for (const [name, ids] of names) {
    if (ids.length < 2) continue;
    const accepted = ids.filter(id => index.taxa[id][0] === name && index.taxa[id][1] === 3);
    if (accepted.length === 1 && !(index.taxa[accepted[0]][3] & 3)) {
      const others = ids.filter(id => id !== accepted[0] && index.taxa[id][1] === 3).map(id => index.taxa[id][0]);
      if (others.length) alsoSynonymOf.set(name, others.sort());
      names.set(name, accepted);
    }
  }

  const reviewedSpellings=new Map();
  for(const [written,known] of REVIEWED_SPELLINGS){
    const ids=(names.get(known)||[]).filter(id=>index.taxa[id][1]===3&&!(index.taxa[id][3]&1));
    if(ids.length!==1||names.has(written))continue;
    insert(written,ids[0]);
    aliasStatuses.set(written+"|"+ids[0],"spelling_variant");
    reviewedSpellings.set(written,known);
  }

  for(const [written,accepted] of REVIEWED_COMBINATIONS){
    const ids=(names.get(accepted)||[]).filter(id=>index.taxa[id][1]===3&&!(index.taxa[id][3]&1));
    if(ids.length!==1||names.has(written))continue;
    insert(written,ids[0]);aliasStatuses.set(written+"|"+ids[0],"reader_verified_combination");
  }
  // A genus-level synonym can refer to the type genus in the current
  // classification even when historical species combinations span several
  // current genera. Keep those standalone mentions as candidate groups.
  const formerGenera = new Map();
  for (const [name, id] of index.aliases) {
    if (index.taxa[id][1] !== 2) continue;
    const accepted = (names.get(name) || []).some(candidate =>
      index.taxa[candidate][1] === 2 && index.taxa[candidate][0] === name &&
      !(index.taxa[candidate][3] & 1));
    if (!accepted) {
      if (!formerGenera.has(name)) formerGenera.set(name, new Set());
      if (!(index.taxa[id][3] & 1)) formerGenera.get(name).add(id);
    }
  }
  for (const [name, id] of index.aliases) {
    const species = index.taxa[id];
    if (species[1] !== 3 || species[3] & 1) continue;
    const historicalGenus = name.split(" ")[0];
    const candidates = formerGenera.get(historicalGenus);
    if (!candidates) continue;
    for (let parent = species[2]; parent >= 0; parent = index.taxa[parent][2]) {
      const row = index.taxa[parent];
      if (row[1] !== 2) continue;
      if (!(row[3] & 1)) candidates.add(parent);
      break;
    }
  }

  const scanner = createContextScanner({index,names,aliasStatuses,formerGenera,reviewedSpellings,alsoSynonymOf});
  let commonMatcher = null;
  function getCommonMatcher() {
    if (!commonMatcher && (extras?.vernaculars || extras?.aquariumAliases)) {
      commonMatcher = createCommonNameMatcher(index, extras);
    }
    return commonMatcher;
  }
  function scan(text, options, context) {
    const hits = scanner.scan(text,options,context).hits;
    if (normalizeMatching(options).commonNames) {
      const cm = getCommonMatcher();
      if (cm) return [...hits, ...cm.scan(text, hits)].sort((a, b) => a.start - b.start);
    }
    return hits;
  }

  function contextSnippet(text, start, end) {
    if (typeof text !== "string" || !text) return "";
    const pad = 45;
    let lo = Math.max(0, start - pad);
    let hi = Math.min(text.length, end + pad);
    if (lo > 0) {
      const ws = text.slice(lo, start).search(/\s+/);
      if (ws > 0 && ws < 16) lo += ws + 1;
    }
    if (hi < text.length) {
      const tail = text.slice(end, hi);
      const lastWs = tail.lastIndexOf(" ");
      if (lastWs > 0 && tail.length - lastWs < 16) hi = end + lastWs;
    }
    const core = text.slice(lo, hi).replace(/\s+/g, " ").trim();
    if (!core) return "";
    return (lo > 0 ? "… " : "") + core + (hi < text.length ? " …" : "");
  }

  function scanBlocks(blocks, options, context = {}, hints = [], pdfHyphens = []) {
    const records = {};
    let next = context;
    const matchOpts = normalizeMatching(options);
    const cm = matchOpts.commonNames ? getCommonMatcher() : null;
    // Genera named so far on the page, most recent last (see context-matcher).
    const pageGenera=(Array.isArray(context?.pageGenera)?context.pageGenera:[]).filter(g=>typeof g==="string").slice(-40);
    // Whole-page genera pre-collected for inverted abbreviated-genus index entries.
    let allPageGenera=Array.isArray(context?.allPageGenera)?context.allPageGenera.filter(g=>typeof g==="string"):[];
    let invertedBlockCount=0;
    const hasInvHint=matchOpts.context&&blocks.length>1&&blocks.some(b=>typeof b==="string"&&INVERTED_ABBR_HINT.test(b));
    if(hasInvHint){
      if(!allPageGenera.length)allPageGenera=scanner.collectGeneraFromTexts(blocks);
      for(const b of blocks){
        if(typeof b!=="string"||!b)continue;
        for(const ln of b.split("\n")){
          if(INVERTED_ABBR_LINE.test(ln)&&++invertedBlockCount>=10)break;
        }
        if(invertedBlockCount>=10)break;
      }
    }
    const acrossBreaks=Boolean(options?.pdfMode);
    let tails=acrossBreaks&&Array.isArray(context?.tails)?context.tails.filter(t=>typeof t?.line==="string"&&Array.isArray(t.genera)):[];
    const results = blocks.map((text,i) => {
      const base=hints[i] || (options?.sequence ? next : options?.catalogueSequence ? {catalogue:next?.catalogue||null} : context);
      const incoming={...base,pageTitle:context?.pageTitle,pageGenera:pageGenera.slice(),...(allPageGenera.length?{allPageGenera}:{}),...(invertedBlockCount>=2?{invertedBlockCount}:{})};
      const result=Array.isArray(pdfHyphens[i])?scanWithPdfHyphens(scanner,text,options,incoming,pdfHyphens[i]):scanner.scan(text,options,incoming);
      next = result.context;
      if (acrossBreaks && tails.length) {
        const hit=nameAcrossBreak((joined,near)=>scanner.scan(joined,options,near).hits,tails,text,result.hits,id=>index.taxa[id][1]===3);
        if (hit) result.hits=[...result.hits,hit].sort((a,b)=>a.start-b.start);
      }
      const blockHits = cm ? [...result.hits, ...cm.scan(text, result.hits)].sort((a, b) => a.start - b.start) : result.hits;
      for (const hit of blockHits) {
        if (!hit.context_snippet && typeof text === "string" && text.length > hit.end - hit.start) {
          const snip = contextSnippet(text, hit.start, hit.end);
          if (snip) hit.context_snippet = snip;
        }
        for (const id of hit.ids) {
          if (records[id]) continue;
          records[id] = describe(index,id,extras);
          for (const ancestor of records[id].lineage) {
            if (!records[ancestor.id]) records[ancestor.id] = describe(index,ancestor.id,extras);
          }
        }
        if (hit.uncertain || hit.ids.length !== 1 || hit.form === "common-name") continue;
        // A subgenus or synonym genus counts as its accepted genus too.
        const record = records[hit.ids[0]];
        const genera = [record?.rank === "genus" ? record.name : record?.rank === "species" ? String(record.name).split(" ")[0] : "",
          String(hit.written || "").split(/[\s(]/)[0]];
        for (const g of genera) if (/^\p{Lu}\p{Ll}{2,}$/u.test(g)) { const at = pageGenera.indexOf(g); if (at >= 0) pageGenera.splice(at, 1); pageGenera.push(g); }
        if (pageGenera.length > 40) pageGenera.splice(0, pageGenera.length - 40);
      }
      // The body can end a block or two before the footer or a side caption.
      if (acrossBreaks) tails=[...(i?tails:[]),...lineTails(text,pageGenera)].slice(-8);
      return blockHits;
    });
    return {results, records, context:acrossBreaks?{...next,tails}:next, pageGenera};
  }
  function groupOptions(rank) {
    if (Object.hasOwn(EXTRA_FILTERS,rank)) return EXTRA_FILTERS[rank];
    const level = RANKS.indexOf(rank);
    if (level < 0 || level > 2) return [];
    const groups = [];
    for (let id = 0; id < index.taxa.length; id++) {
      const row = index.taxa[id];
      if (row[1] !== level) continue;
      const parent = row[2] >= 0 ? index.taxa[row[2]][0] : "";
      groups.push({id, name: row[0], rank, parent,
        provisional: Boolean(row[3] & 1), extinct: Boolean(row[3] & 2)});
    }
    return groups.sort((a, b) => a.name.localeCompare(b.name) || a.parent.localeCompare(b.parent) || a.id - b.id);
  }

  return {scan, scanBlocks, groupOptions, collectGenera: words => scanner.filterGenera(words), getRecord: id => describe(index, id, extras),
    setResolvedColId(id, colId) {
      if (canonical[id] && typeof colId === "string" && /^[A-Z0-9]+$/.test(colId)) canonical[id].col_id ||= colId;
      return describe(index, id, extras);
    }};
}

export function summarize(hits, records) {
  const species = new Map();
  const higher = new Map();
  const review = [];
  for (const hit of hits) {
    if (hit.uncertain) {
      review.push(hit);
      continue;
    }
    const id = hit.ids[0];
    const record = records[id];
    if (!record) continue;
    const bucket = record.rank === "species" ? species : higher;
    if (!bucket.has(id)) bucket.set(id, {record, hits: [], written: new Set()});
    const entry = bucket.get(id);
    entry.hits.push(hit);
    entry.written.add(hit.written.replace(/\s+/g, " "));
  }
  return {species: [...species.values()], higher: [...higher.values()], review};
}

export function buildTree(entries) {
  const root = {children: new Map(), species: 0, mentions: 0};
  for (const entry of entries) {
    let node = root;
    for (const taxon of entry.record.lineage) {
      if (!node.children.has(taxon.id)) {
        node.children.set(taxon.id, {...taxon, children: new Map(), species: 0, mentions: 0});
      }
      node = node.children.get(taxon.id);
      node.species++;
      node.mentions += entry.hits.length;
      if (taxon.rank === "species") node.entry = entry;
    }
    root.species++;
    root.mentions += entry.hits.length;
  }
  return root;
}

export function inGroup(hit, id, records) {
  return hit.ids.some(candidate => records[candidate]?.lineage.some(ancestor => ancestor.id === id));
}

export function normalizeFilter(value) {
  if (value && Object.hasOwn(EXTRA_FILTERS,value.rank) && ["only","emphasize"].includes(value.mode)) {
    const choice = EXTRA_FILTERS[value.rank].find(option => option.code === value.code);
    return choice ? {...choice,mode:value.mode} : null;
  }
  if (!value || !Number.isInteger(value.id) || value.id < 0 ||
    !RANKS.slice(0, 3).includes(value.rank) || typeof value.name !== "string" ||
    !["only", "emphasize"].includes(value.mode)) return null;
  return {id: value.id, rank: value.rank, name: value.name, mode: value.mode};
}

export function matchesFilter(hit, filter, records) {
  if (!filter) return true;
  if (Object.hasOwn(EXTRA_FILTERS,filter.rank)) return referenceMatches(hit, filter, records);
  return hit.ids.some(id => records[id]?.lineage.some(ancestor =>
    ancestor.id === filter.id && ancestor.rank === filter.rank && ancestor.name === filter.name));
}

export function isVisibleHit(hit, filter, records) {
  return filter?.mode !== "only" || matchesFilter(hit, filter, records);
}

// "AKA only" highlighting: a species with an AKA record (from the enabled
// AKA pack) or a match confirmed by an AKA species code.
export const HIGHLIGHT_SCOPE="highlightScope";
export const normalizeScope=value=>value==="aka"?"aka":"all";
export function isAkaHit(hit, records) {
  if (hit?.code && !hit.code_conflict) return true;
  return Boolean(hit?.ids?.some(id => records?.[id]?.pack_references?.some(ref => /^aka-kmi/.test(String(ref.pack_id)))));
}
export function inScope(hit, scope, records) {
  return normalizeScope(scope) !== "aka" || isAkaHit(hit, records);
}

export function isEmphasized(hit, filter, focus, records) {
  return (focus !== null && inGroup(hit, focus, records)) ||
    (filter?.mode === "emphasize" && matchesFilter(hit, filter, records));
}

export function normalizeDisplay(value) {
  return {
    linkStyle: ["subtle", "underline"].includes(value?.linkStyle) ? value.linkStyle : "badge",
    density: value?.density === "first" ? "first" : "every",
    higher: ["all", "first", "none"].includes(value?.higher) ? value.higher : "all",
    // PDF reader: underline a page whose badges would cover text.
    autoUnderline: value?.autoUnderline !== false
  };
}

// Badge boxes as the PDF reader places them (above the end of the name).
export function badgeBoxes(items, scale) {
  return items.map(({rect, label}) => {
    const width = label.length > 1 ? Math.max(37, Math.round(label.length * 6.2 + 6)) : 16;
    return {x: (rect.x + rect.width) * scale - width, y: rect.y * scale - 14, width, height: 14};
  });
}
// A crowded page: enough badges, and many of them would sit on top of other
// matched names or of each other (dense checklists, show results).
export function crowdedPage(badges, textRects, scale) {
  const hasBodyText = badges.some(b => b.index === -1);
  if (!badges.length || (!hasBodyText && badges.length < 6)) return false;
  const boxes = badgeBoxes(badges, scale);
  const texts = textRects.map(r => ({x: r.x * scale, y: r.y * scale, width: r.width * scale, height: r.height * scale}));
  const overlap = (a, b) => a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
  let covered = 0;
  boxes.forEach((box, i) => {
    if (texts.some((t, j) => j !== badges[i].index && overlap(box, t)) || boxes.some((o, j) => j !== i && overlap(box, o))) covered++;
  });
  return covered / boxes.length >= 0.3;
}

export function badgePolicy(hits, records, display) {
  const shown = new Set();
  const seen = new Set();
  for (const hit of hits) {
    const higher = hit.ids.every(id => records[id]?.rank !== "species");
    if (higher && display.higher === "none") continue;
    const first = higher ? display.higher === "first" : display.density === "first";
    const key = hit.ids.join(",") + (hit.uncertain ? "|review" : "");
    if (first && seen.has(key)) continue;
    seen.add(key);
    shown.add(hit.key);
  }
  return shown;
}

export function csvFor(summary) {
  const rows = [["Order", "Family", "Genus", "Accepted name", "Rank", "Names as written",
    "Mentions", "Status", "Catalogue of Life", "GBIF", "FishBase", "CoL ID", "FishBase SpecCode", "iNaturalist", "iNaturalist ID", "IUCN Red List", "IUCN taxon ID", "IUCN assessment ID", "IUCN category", "IUCN release", "IUCN match", "Environment", "Taxonomy source", "Matching methods", "Inferred names", "Quoted mentions", "Spelling variants", "Historical combinations", "Rejoined line breaks"]];
  for (const entry of [...summary.species, ...summary.higher].sort((a, b) =>
    a.record.name.localeCompare(b.record.name))) {
    const record = entry.record;
    const rankName = rank => record.lineage.find(node => node.rank === rank)?.name || "";
    const links=Object.fromEntries(buildTaxonExternalLinks(record).map(link=>[link.sourceKey,link.url]));
    rows.push([rankName("order"), rankName("family"), rankName("genus"), record.name,
      record.rank, [...entry.written].sort().join(" | "), entry.hits.length,
      record.extinct ? "extinct" : record.provisional ? "provisional" : "confirmed", links.col || "", links.gbif || "", links.fishbase || "", record.col_id ?? "", record.fb_spec_code ?? "", links.inat || "", record.inat_taxon_id ?? "", links.iucn || "", record.iucn_taxon_id ?? "", record.iucn_assessment_id ?? "", record.iucn_category || "", record.iucn_category ? record.iucn_version : "", record.iucn_match || "", record.environment_text || "", CITATION, [...new Set(entry.hits.map(h=>h.form+(h.context_genus?" ("+h.context_genus+")":"")))].join(" | "), [...new Set(entry.hits.map(h=>h.inferred_name).filter(Boolean))].join(" | "), entry.hits.filter(h=>h.quoted).length, [...new Set(entry.hits.map(h=>h.spelling_variant).filter(Boolean))].join(" | "), [...new Set(entry.hits.map(h=>h.historical_combination).filter(Boolean))].join(" | "), entry.hits.filter(h=>h.rejoined_line_break).length]);
  }
  return rows.map(row => row.map(value => {
    let safe = String(value);
    if (/^[=+\-@\t\r]/.test(safe)) safe = "'" + safe;
    return '"' + safe.replaceAll('"', '""') + '"';
  }).join(",")).join("\r\n") + "\r\n";
}
