import {createPackClient} from "./reference-packs.mjs";
import {emptyPackIndex,confirmedPackHit} from "./pack-schema.mjs";
import {documentCsv,basinMapLocalitiesCsv,documentExportFilename,matchExplanation} from "./document-export.mjs";
import {createExportTools,researchExport} from "./export-ui.mjs";
import {summarize, buildTree, csvFor, isVisibleHit} from "./taxonomy.mjs";
import {IUCN_LABELS, formatWaterRange, formatWaterRangeTitle, describeTaxonGroup} from "./reference-filters.mjs";
import {createGroupFilter} from "./group-filter.mjs";
import {wireColLink} from "./col-links.mjs";
import {referencePresentation,renderTaxonExternalLinks,renderLiteratureLinks} from "./taxon-external-links.mjs";
import {
  formatHtmlName,
  formatBbcodeLink,
  formatBibtexCitation,
  formatRisCitation,
  formatApaCitation,
  formatMlaCitation,
  formatDocumentSummaryParagraph,
  formatDarwinCoreCsv,
} from "./citation-formats.mjs";
import {
  normalizeDocumentKey,
  reviewItemKey,
  formatSpeciesChecklist,
  loadDocumentDecisions,
  saveDocumentDecision,
  clearDocumentDecisions,
} from "./review-decisions.mjs";
import {BOOKMARKS_KEY, bookmarkKeyFor, loadBookmarks, toggleBookmark} from "./bookmarks.mjs";
import {
  BASINMAP_ENABLED_KEY,
  BASINMAP_TARGET_KEY,
  BASINMAP_CACHE_KEY,
  isBasinMapFeatureAvailable,
  lookupBasinMapSpecies,
  appendBasinMapCards,
  buildComparePageUrl,
  buildMultiSpeciesMapUrl,
  formatBasinMapEmbedHtml,
  formatTaxonCitation,
  loadBasinMapState,
  matchesBasinMapFilter,
  installBasinMapExternalProvider,
} from "./basinmap-bridge.mjs";

function make(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function action(label, callback, className) {
  const button = make("button", className, label);
  button.type = "button";
  button.addEventListener("click", callback);
  return button;
}

function link(label, url) {
  const node = make("a", "", label);
  node.href = url;
  node.target = "_blank";
  node.rel = "noopener noreferrer";
  return node;
}

function addLinks(container, record, packIndex=emptyPackIndex(), mentions) {
  const references = make("span", "reference-group");
  const render = () => {
    references.replaceChildren();
    if (!record.col) references.append(wireColLink(make("button", "taxon-primary", "Resolve CoL ID"), record, render));
    renderTaxonExternalLinks(references, packIndex.decorate(record),mentions);
    renderLiteratureLinks(references, record, mentions);
  };
  render();
  container.append(references);
}

function downloadCsv(text,filename="fish-taxonomy-summary.csv") {
  const url = URL.createObjectURL(new Blob(["\ufeff", text], {type: "text/csv;charset=utf-8"}));
  const anchor = make("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function createSummary(root, callbacks) {
  let openNodes = new Set();
  let collapsedNodes = new Set();
  const expandedCards=new Set();
  let previousTitle = "";
  let current = {state: "idle", hits: [], records: {}};
  let currentFocus = null;
  let currentFilter = null;
  let reviewDecisions = {};
  let reviewDocKey = "";
  let reviewLoadToken = 0;
  let bookmarksMap = {};
  const vernacularByIdByLang = new Map();
  const vernacularSearchById = new Map();
  if (typeof globalThis.chrome?.runtime?.getURL === "function" && typeof globalThis.fetch === "function") {
    const ingestVernacular = (data) => {
      for (const pair of data?.names || []) {
        if (!Array.isArray(pair) || typeof pair[0] !== "number" || typeof pair[1] !== "string") continue;
        const id = pair[0], label = pair[1];
        const lang = typeof pair[3] === "string" && pair[3].trim() ? pair[3].trim().toLowerCase() : "en";
        let langMap = vernacularByIdByLang.get(lang);
        if (!langMap) { langMap = new Map(); vernacularByIdByLang.set(lang, langMap); }
        if (!langMap.has(id)) langMap.set(id, label);
        const low = label.toLocaleLowerCase();
        const spaced = /[-–—]/.test(low) ? low.replace(/[-–—]/g, " ") : "";
        const prev = vernacularSearchById.get(id);
        vernacularSearchById.set(id, prev ? (spaced ? prev + "\n" + low + "\n" + spaced : prev + "\n" + low) : (spaced ? low + "\n" + spaced : low));
      }
    };
    void Promise.all([
      fetch(globalThis.chrome.runtime.getURL("data/aquarium-aliases.json")).then(r => (r?.ok ? r.json() : null)).catch(() => null),
      fetch(globalThis.chrome.runtime.getURL("data/vernacular.json")).then(r => (r?.ok ? r.json() : null)).catch(() => null),
    ]).then(([aquariumData, vernData]) => {
      ingestVernacular(aquariumData);
      ingestVernacular(vernData);
      if (vernacularByIdByLang.size && current.hits?.length) render(current, currentFocus);
    }).catch(() => {});
  }
  if (globalThis.chrome?.storage?.local) {
    void loadBookmarks(globalThis.chrome).then(bm => {
      bookmarksMap = bm;
      if (current.hits?.length) render(current, currentFocus);
    });
    globalThis.chrome.storage.onChanged?.addListener((changes, area) => {
      if (area === "local" && changes[BOOKMARKS_KEY]) {
        bookmarksMap = changes[BOOKMARKS_KEY].newValue || {};
        if (current.hits?.length) render(current, currentFocus);
      }
    });
  }
  let packIndex=emptyPackIndex(),packFilter=null,scopePack=null,basinMapFilter="all",lastMultiMapUrl="";
  let basinMapState = { enabled: false, doc: null, syncedAt: null, source: "disabled" };
  installBasinMapExternalProvider(() => basinMapState);
  if (globalThis.chrome?.storage?.local) {
    void loadBasinMapState(globalThis.chrome).then(bm => {
      basinMapState = bm;
      if (current.hits?.length) render(current, currentFocus);
    }).catch(() => {});
    void globalThis.chrome.storage.local.get("tempUnit").then(res => {
      globalThis.fthTempUnit = res?.tempUnit === "f" ? "f" : "c";
      if (current.hits?.length) render(current, currentFocus);
    }).catch(() => {});
    globalThis.chrome.storage.onChanged?.addListener((changes, area) => {
      if (area !== "local") return;
      if (changes.tempUnit) {
        globalThis.fthTempUnit = changes.tempUnit.newValue === "f" ? "f" : "c";
        if (current.hits?.length) render(current, currentFocus);
      }
      if (changes[BASINMAP_ENABLED_KEY] || changes[BASINMAP_TARGET_KEY] || changes[BASINMAP_CACHE_KEY]) {
        void loadBasinMapState(globalThis.chrome).then(bm => {
          basinMapState = bm;
          if (current.hits?.length) render(current, currentFocus);
        }).catch(() => {});
      }
    });
  }
  const offI18n = globalThis.fthI18n?.onChange?.(() => {
    if (current.hits?.length) render(current, currentFocus);
  });
  // Highlight scope "AKA only": the list opens on the AKA pack pill.
  const akaPack=()=>packIndex.packs.find(p=>/^aka-kmi/.test(p.pack_id))?.pack_id||null;
  const packClient=callbacks.packClient??createPackClient();
  const web=Boolean(callbacks.webViews), interactive=callbacks.pageViews||web;
  let view = callbacks.pageViews ? "page" : web?"alpha":"taxonomy";
  let webSort="appearance",visibleKeys=new Set(),pinnedKeys=null;
  const WEB_SCOPE_KEY = "fthWebScope";
  let query = "";
  let scope=callbacks.pageViews?"current":"document", scopeManual=false, pageNumber=1,pinned=null;
  if (web && globalThis.chrome?.storage?.local) {
    void globalThis.chrome.storage.local.get(WEB_SCOPE_KEY).then(stored => {
      const saved = stored?.[WEB_SCOPE_KEY];
      if (!scopeManual && (saved === "document" || saved === "visible") && saved !== scope) {
        scope = saved;
        callbacks.scopeChanged?.(scope);
        if (current.state === "ready") render(current, currentFocus);
      }
    }).catch(() => {});
  }
  const occurrences=new Map();
  const status = make("div", "status");
  status.setAttribute("role", "status");
  const title = make("p", "source-title");
  const body = make("div","match-results");
  const metrics=make("p","metrics-strip");
  const controls = createGroupFilter(filter => {
    currentFilter = filter;
    currentFocus = null;
    callbacks.filter?.(filter);
    render(current, currentFocus);
  });
  const viewControls = make("div", "summary-view-controls");
  // Filter box and sort side by side; the row stays on screen while the list
  // scrolls (with a compact Highlight control from the side panel).
  const filterRow = make("div", "filter-row");
  const filterSentinel = make("div", "filter-sentinel");
  const packControls=make("div","pack-filter");packControls.hidden=true;
  const packNote=make("p","notice pack-filter-note","Pack filter applies to the match list and list exports, not full-document PDF annotations.");packNote.hidden=true;
  const packBox=make("details","pack-filter-card filter-card");packBox.hidden=true;
  const packHeading=make("summary","","Reference packs");packBox.append(packHeading,packControls,packNote);
  const filterOptions=make("div","summary-filter-options");filterOptions.append(controls,packBox);
  const views = make("div", "segments");
  const scopes=make("div","segments"),pageLabel=make("span",""),pin=action("Pin page",()=>{pinned=pinned===null?pageNumber:null;render(current,currentFocus);});
  const pageControls=make("div","lookup-group");pageControls.append(pageLabel,pin);
  const csvStyle=make("select");csvStyle.setAttribute("aria-label","CSV rows");
  for(const [value,label] of [["unique","Unique taxa"],["mentions","Individual mentions"]]){const opt=make("option","",label);opt.value=value;csvStyle.append(opt);}
  const includeReview=make("input");includeReview.type="checkbox";
  const reviewLabel=make("label","setting-check");reviewLabel.append(includeReview,document.createTextNode(" Include review in CSV"));
  if(web){
    for(const [key,label] of [["document","This webpage"],["visible","Visible section"],["taxonomy","Taxonomy"],["review","Review"]]){
      const button=action(label,()=>{scopeManual=true;scope=key;view=key==="taxonomy"?"taxonomy":"alpha";pinnedKeys=null;if(key==="document"||key==="visible")void globalThis.chrome?.storage?.local?.set?.({[WEB_SCOPE_KEY]:key})?.catch?.(()=>{});render(current,currentFocus);callbacks.scopeChanged?.(key);});button.dataset.scope=key;scopes.append(button);
    }
    const webPin=action("Pin section",()=>{pinnedKeys=pinnedKeys?null:new Set(visibleKeys);render(current,currentFocus);});
    webPin.dataset.webPin="true";pageControls.replaceChildren(pageLabel,webPin);
    const sort=make("select");sort.setAttribute("aria-label","Sort matches");
    for(const [value,label] of [["appearance","Page order"],["alpha","A–Z"],["frequency","Most mentions"]]){const opt=make("option","",label);opt.value=value;sort.append(opt);}
    sort.addEventListener("change",()=>{webSort=sort.value;render(current,currentFocus);});
    viewControls.append(scopes,pageControls);
    filterRow.append(sort);
  }
  if (callbacks.pageViews) {
    for(const [key,label] of [["current","Current page"],["document","Entire document"],["review","Review"]]){
      const button=action(label,()=>{scope=key;render(current,currentFocus);});
      button.dataset.scope=key;scopes.append(button);
    }
    viewControls.append(scopes,pageControls);
    for (const [key, label] of [["page", "By page"], ["alpha", "A–Z"], ["taxonomy", "Taxonomy"]]) {
      const button = action(label, () => {
        view = key;
        for (const item of views.children) item.setAttribute("aria-pressed", String(item === button));
        render(current, currentFocus);
      });
      button.setAttribute("aria-pressed", String(key === view));
      views.append(button);
    }
    viewControls.append(views);
  }
  if(interactive){
    const search = make("input", "match-search");
    search.type = "search";
    search.placeholder = "Filter matches…";
    search.setAttribute("aria-label", "Filter displayed matches");
    search.addEventListener("input", () => {
      query = search.value.trim().toLocaleLowerCase();
      render(current, currentFocus);
    });
    filterRow.prepend(search);
  }
  if(callbacks.filterExtras){const extra=callbacks.filterExtras();if(extra){extra.classList.add("filter-extra");filterRow.append(extra);}}
  const bmSelect=make("select","basinmap-filter quick-match-filter");
  bmSelect.setAttribute("aria-label","Filter species");
  bmSelect.hidden=!interactive;
  const syncQuickFilterOptions=(hasBasinMap)=>{
    const options=[["all","All matches"],["synonyms","Synonyms / outdated names"]];
    if(hasBasinMap)options.push(["mapped","Mapped on BasinMap"],["single-basin","1 basin (narrow range)"],["invasive","Invasive watch only"]);
    options.push(["threatened","Threatened (VU / EN / CR)"]);
    const sig=options.map(o=>o[0]).join(",");
    if(bmSelect.dataset.optSig!==sig){
      bmSelect.dataset.optSig=sig;
      const prev=bmSelect.value||basinMapFilter||"all";
      bmSelect.replaceChildren();
      for(const [val,lbl] of options){
        const opt=make("option","",lbl);opt.value=val;bmSelect.append(opt);
      }
      const valid=options.some(o=>o[0]===prev)?prev:"all";
      bmSelect.value=valid;
      basinMapFilter=valid;
    }
  };
  syncQuickFilterOptions(false);
  bmSelect.addEventListener("change",()=>{basinMapFilter=bmSelect.value;render(current,currentFocus);});
  filterRow.append(bmSelect);
  const activeFiltersBar=make("div","active-filters-bar");
  activeFiltersBar.hidden=true;
  const clearFiltersBtn=action("Clear filters",()=>clearFilters(),"secondary clear-filters-btn");
  activeFiltersBar.append(clearFiltersBtn);
  function clearFilters(){
    query="";
    const searchEl=filterRow.querySelector(".match-search");
    if(searchEl)searchEl.value="";
    basinMapFilter="all";
    bmSelect.value="all";
    packFilter=null;
    render(current,currentFocus);
  }
  if(typeof IntersectionObserver==="function"){
    new IntersectionObserver(([entry])=>filterRow.classList.toggle("stuck",!entry.isIntersecting&&entry.boundingClientRect.top<0)).observe(filterSentinel);
  }
  const effectiveIucnFor=record=>{
    if(!record)return {code:"",viaBasinMap:false};
    if(record.iucn_category)return {code:record.iucn_category,viaBasinMap:false};
    if(basinMapState.enabled&&basinMapState.doc&&record.rank==="species"){
      const code=lookupBasinMapSpecies(basinMapState.doc,record)?.iucn||"";
      if(code)return {code,viaBasinMap:true};
    }
    return {code:"",viaBasinMap:false};
  };
  const scopedHits=()=> (current.hits||[]).filter(hit=>web?(scope==="review"?hit.uncertain:scope==="visible"?(pinnedKeys||visibleKeys).has(hit.key):true):!callbacks.pageViews||scope==="document"||scope==="review"&&hit.uncertain||scope==="current"&&hit.page===(pinned??pageNumber));
  const packAllowed=hit=>!packFilter||confirmedPackHit(hit,current.records,packIndex,packFilter);
  const basinMapAllowed=hit=>{
    if(basinMapFilter==="all")return true;
    if(basinMapFilter==="synonyms"){
      if(hit.uncertain||["common-name","abbreviation","context"].includes(hit.form))return false;
      if(hit.form==="alternative"||["synonym","historical_superseded","reader_verified_combination"].includes(hit.alias_status))return true;
      const cleanWritten=String(hit.written||"").replace(/\s+/g," ").trim().toLowerCase();
      return Boolean(cleanWritten&&hit.ids?.some(id=>{
        const recName=String(current.records?.[id]?.name||"").replace(/\s+/g," ").trim().toLowerCase();
        return recName&&recName!==cleanWritten;
      }));
    }
    if(basinMapFilter==="threatened"){
      return !hit.uncertain&&hit.ids?.some(id=>["VU","EN","CR"].includes(effectiveIucnFor(current.records[id]).code));
    }
    return !basinMapState.enabled||!basinMapState.doc||(!hit.uncertain&&hit.ids?.some(id=>matchesBasinMapFilter(basinMapState.doc,current.records[id],basinMapFilter)));
  };
  const baseVisibleHits=()=>scopedHits().filter(hit=>isVisibleHit(hit,currentFilter,current.records));
  const matchesCommon=id=>{
    const text=vernacularSearchById.get(id);
    return Boolean(text&&text.includes(query));
  };
  const matchesQuery=hit=>!query||hit.written.toLocaleLowerCase().includes(query)||hit.ids.some(id=>matchesCommon(id)||current.records[id]?.lineage.some(node=>node.name.toLocaleLowerCase().includes(query)||matchesCommon(node.id)));
  const searchedHits=()=>baseVisibleHits().filter(hit=>packAllowed(hit)&&basinMapAllowed(hit)&&matchesQuery(hit));
  function updatePackControls(){
    packControls.replaceChildren();packControls.hidden=!packIndex.packs.length;packBox.hidden=!packIndex.packs.length;packNote.hidden=!packFilter;
    const selectedPack=packIndex.packs.find(p=>p.pack_id===packFilter);
    packHeading.textContent=selectedPack?.title||"Reference packs";
    if(selectedPack)packHeading.dataset.noI18n="";else delete packHeading.dataset.noI18n;
    if(!packIndex.packs.length)return;
    // Counts are the page's totals on the Review tab too (never "(0)").
    const hits=(scope==="review"?(current.hits||[]).filter(hit=>isVisibleHit(hit,currentFilter,current.records)):baseVisibleHits()).filter(matchesQuery);
    const count=(id)=>new Set(hits.filter(h=>id?confirmedPackHit(h,current.records,packIndex,id):!h.uncertain&&h.ids.length===1&&current.records[h.ids[0]]?.rank==="species"&&!current.records[h.ids[0]]?.provisional).map(h=>h.ids[0])).size;
    const all=action("All fishes ("+count(null)+")",()=>{packFilter=null;render(current,currentFocus);});
    all.setAttribute("aria-pressed",String(!packFilter));packControls.append(all);
    for(const pack of packIndex.packs){
      const b=action(pack.title+" ("+count(pack.pack_id)+")",()=>{packFilter=pack.pack_id;render(current,currentFocus);});
      b.dataset.noI18n="";b.dataset.packId=pack.pack_id;b.setAttribute("aria-pressed",String(pack.pack_id===packFilter));packControls.append(b);
    }
  }
  const csvName=()=>interactive?documentExportFilename(current.title,"csv",{page:scope==="current"?pinned??pageNumber:undefined}):"fish-taxonomy-summary.csv";
  const decoratedRecords=()=>Object.fromEntries(Object.entries(current.records).map(([id,r])=>[id,packIndex.decorate(r)]));
  const exportCsv=()=>interactive||packIndex.packs.length||basinMapState.enabled?documentCsv(searchedHits(),current.records,{title:current.title,mentions:csvStyle.value==="mentions",includeReview:includeReview.checked||scope==="review",packIndex,basinMapDoc:basinMapState.enabled?basinMapState.doc:null}):csvFor(summarize(searchedHits(),current.records));
  const exportTools=createExportTools({filename:ext=>callbacks.pageViews?documentExportFilename(current.title,ext,{page:scope==="current"?pinned??pageNumber:undefined}):null,load:async(_source,options)=>{
    const hits=searchedHits();
    const payload=researchExport.table(hits,decoratedRecords(),options);
    if(interactive){
      payload.csv=documentCsv(hits,current.records,{title:current.title,mentions:!options.deduplicate,includeReview:includeReview.checked||scope==="review",packIndex,basinMapDoc:basinMapState.enabled?basinMapState.doc:null});
      if(!payload.count&&hits.some(h=>h.uncertain)&&(includeReview.checked||scope==="review"))payload.csvCount=hits.length;
    }
    return payload;
  }});
  // Copy / download buttons and CSV options live inside the Export tools drawer.
  const exportQuick=make("div","actions export-quick"),csvOptions=make("div","export-csv-options");
  csvOptions.append(csvStyle,reviewLabel);
  (exportTools.querySelector(".export-controls")||exportTools).prepend(exportQuick,csvOptions);
  const webExport=web?action("Export webpage…",()=>callbacks.exportWeb?.({scope:scope==="visible"?"visible":"page",keys:scope==="visible"?[...(pinnedKeys||visibleKeys)]:null}),"secondary web-export"):null;
  const pdfExport=callbacks.exportPdf?action("Download PDF",()=>callbacks.exportPdf(),"secondary web-export"):null;
  if(interactive){
    exportTools.classList.add("summary-export-dock");
    exportTools.querySelector("summary").textContent="Export…";
    const capture=make("div","export-capture-actions");
    if(webExport)capture.append(webExport);
    if(pdfExport)capture.append(pdfExport);
    if(capture.childElementCount){
      const captureGroup=make("div","export-group export-group-capture");
      captureGroup.append(make("span","export-group-title","Full page"),capture);
      exportTools.querySelector(".export-controls").prepend(captureGroup);
    }
  }
  const summaryContent=[title,status,metrics,viewControls,filterSentinel,...(filterRow.childElementCount?[filterRow]:[]),
    activeFiltersBar,filterOptions,body,...(callbacks.footer?[callbacks.footer]:[])];
  // Keep the export disclosure outside the match scroller. Focusing/opening
  // a sticky element inside a long scroll area could jump to its natural
  // location at the end of the list in Chrome.
  const scrollArea=interactive?make("div","summary-scroll"):root;
  if(interactive){
    scrollArea.append(...summaryContent);
    root.classList.add("summary-workspace");
    root.replaceChildren(scrollArea,exportTools);
  }else root.replaceChildren(...summaryContent,exportTools);

  let activeKey = null;
  function select(id, key) {
    currentFocus = id; activeKey = key ?? null;
    callbacks.focus(id, key);
    render(current, id);
  }

  function fmtNum(number) {
    const n = Number(number) || 0;
    return globalThis.fthI18n?.number ? globalThis.fthI18n.number(n) : n.toLocaleString();
  }

  function metric(number, label, onClick = null) {
    const box = onClick ? make("button", "metric-item metric-button") : make("span", "metric-item");
    if (onClick) {
      box.type = "button";
      box.addEventListener("click", onClick);
    }
    const labelEl = make("span", "", label);
    labelEl.dataset.noI18n = "";
    box.append(make("strong", "", fmtNum(number)), " ", labelEl);
    return box;
  }

  function card(entry) {
    const box = make("div", "species-card");
    const record = entry.record;
    const row = make("div");
    const name = make(record.rank === "species" || record.rank === "genus" ? "i" : "span",
      "species-name", record.name + (record.extinct ? " †" : ""));
    const rank = make("span", "rank-pill rank-" + record.rank, record.rank);
    row.className = "match-row";
    if(!interactive||record.rank!=="species")row.append(rank);
    row.append(name);
    if (record.authorship) {
      const auth = make("span", "card-authorship", record.authorship);
      auth.dataset.noI18n = "";
      row.append(auth);
    }
    if (record.rank === "species") {
      const uiBase = String(globalThis.fthI18n?.locale || "en").split("_")[0].toLowerCase();
      const common = vernacularByIdByLang.get(uiBase)?.get(record.id);
      if (common) {
        const cn = make("span", "card-common-name", common);
        cn.dataset.noI18n = "";
        row.append(cn);
      }
    }
    if (currentFocus === record.id) box.classList.add("active-card");
    const otherNames = [...entry.written].filter(written => written !== record.name);
    box.append(row);
    if (record.rank !== "species") {
      const cardGroup = describeTaxonGroup(record, { style: "sentence" });
      if (cardGroup) {
        const gd = make("div", "card-group-desc", cardGroup);
        gd.dataset.noI18n = "";
        box.append(gd);
      }
    }
    const commonOnly = entry.hits.length > 0 && entry.hits.every(h => h.form === "common-name");
    if (otherNames.length) {
      const map = make("div", "synonym-map");
      map.dataset.noI18n = "";
      const curTag = record.rank === "species" || record.rank === "genus" ? "i" : "span";
      const oldTag = commonOnly ? "span" : curTag;
      map.append(make(oldTag, "synonym-old", otherNames.join(" · ")), make("span", "synonym-arrow", " → "), make(curTag, "synonym-current", record.name));
      box.append(map);
    }
    // Mention count sits with the habitat and Red List pills.
    const traits = make("div", "reference-traits");
    traits.append(make("span", "counts", entry.hits.length + (entry.hits.length === 1 ? " mention" : " mentions")));
    if (commonOnly) traits.append(make("span", "common-name-pill", "Common name"));
    if (record.provisional) {
      const provPill = make("span", "provisional-pill", "Provisional");
      provPill.title = (globalThis.fthI18n?.t?.("Provisionally accepted in Catalogue of Life — taxonomic status or placement is still unsettled.")) ?? "Provisionally accepted in Catalogue of Life — taxonomic status or placement is still unsettled.";
      provPill.setAttribute("aria-label", provPill.title);
      traits.append(provPill);
    }
    box.append(traits);
    if (record.provisional) box.append(make("div", "written provisional-explain", "Provisionally accepted in Catalogue of Life — taxonomic status or placement is still unsettled."));
    if(interactive&&record.rank==="species"){
      const family=record.lineage?.find(n=>n.rank==="family");
      if(family){
        const famLower=family.name.toLocaleLowerCase();
        const famBtn=action(family.name,()=>{
          query=query===famLower?"":famLower;
          const searchEl=filterRow.querySelector(".match-search");
          if(searchEl)searchEl.value=query;
          render(current,currentFocus);
        },"taxonomy-jump-pill card-family-btn");
        famBtn.dataset.noI18n="";
        famBtn.setAttribute("aria-pressed",String(query===famLower));
        const famGroup=describeTaxonGroup({rank:"family",name:family.name});
        famBtn.title=(famGroup?famGroup+" · ":"")+((globalThis.fthI18n?.t?.("Filter to family {name}"))??"Filter to family {name}").replace("{name}",family.name);
        traits.append(famBtn);
      }
    }
    if (record.rank === "species") {
      const spGroup = describeTaxonGroup(record, { style: "short" });
      const famName = record.lineage?.find(n => n.rank === "family")?.name || "";
      if (spGroup && spGroup.toLowerCase() !== famName.toLowerCase()) {
        const gp = make("span", "group-desc-pill", spGroup);
        gp.dataset.noI18n = "";
        traits.append(gp);
      }
      if (record.environment_text) traits.append(make("span", "environment-pill", record.environment_text));
      if (record.water_range) {
        const wrText = formatWaterRange(record.water_range);
        if (wrText) {
          const wr = make("span", "water-range-pill", wrText);
          wr.dataset.noI18n = "";
          wr.title = formatWaterRangeTitle(record.water_range);
          traits.append(wr);
        }
      }
      const {code:iucnCode,viaBasinMap:iucnViaBm}=effectiveIucnFor(record);
      if (iucnCode) {
        const category = make("span", "conservation-pill iucn-" + iucnCode,
          interactive?iucnCode:iucnCode + " · " + (IUCN_LABELS[iucnCode] || iucnCode));
        category.title = (IUCN_LABELS[iucnCode] || iucnCode)+" · "+(iucnViaBm?((globalThis.fthI18n?.t?.("IUCN Red List (via BasinMap)"))??"IUCN Red List (via BasinMap)"):"IUCN Red List " + record.iucn_version + (record.iucn_match === "synonym" ? " · matched via synonym" : ""));
        category.setAttribute("aria-label",category.title);traits.append(category);
      }
    }
    const bmTarget = basinMapState.enabled && basinMapState.doc
      ? appendBasinMapCards(document, box, record, basinMapState.doc, { interactive })
      : null;
    const detail=interactive?make("div","card-detail-body"):box;
    if (otherNames.length) detail.append(make("div", "written",
      (entry.hits.some(hit => hit.alias_status === "historical_superseded") ? "Historical synonym / as written: " : "As written: ") + [...entry.written].join(" · ")));
    if(interactive){
      const lineage=(record.lineage||[]).filter(n=>["order","family","genus"].includes(n.rank)).map(n=>n.name);
      if(lineage.length){const trail=make("div","written",lineage.join(" › "));trail.dataset.noI18n="";detail.append(trail);}
      if(record.iucn_category)detail.append(make("div","written",record.iucn_category+" · "+(IUCN_LABELS[record.iucn_category]||record.iucn_category)));
    }
    if(interactive||entry.hits.some(h=>h.alias_status==="reader_verified_combination"||h.match_method==="parenthesized-subgenus")){const explanation=[...new Set(entry.hits.map(hit=>matchExplanation(hit,record)))].filter(text=>text!=="Accepted name");if(explanation.length)detail.append(make("div","written match-method",explanation.join(" · ")));}
    const contexts=[...new Set(entry.hits.filter(hit=>hit.context_genus).map(hit=>
      (hit.form==="abbreviation"?"Abbreviation":"Genus context")+": "+hit.context_genus))];
    if(contexts.length)detail.append(make("div","written match-method",contexts.join(" · ")));
    const spellings=[...new Set(entry.hits.map(hit=>hit.spelling_variant).filter(Boolean))];
    if(spellings.length)detail.append(make("div","written match-method","Spelling variant of "+spellings.join(" · ")));
    const historic=[...new Set(entry.hits.map(hit=>hit.historical_combination).filter(Boolean))];
    if(historic.length)detail.append(make("div","written match-method","Also known as "+historic.join(" · ")));
    const others=[...new Set(entry.hits.flatMap(hit=>hit.also_synonym_of||[]))];
    if(others.length)detail.append(make("div","written match-method","Also listed as a synonym of "+others.join(" · ")));
    if(entry.hits.some(hit=>hit.across_break))detail.append(make("div","written match-method","Name split across a page or column break"));
    if(entry.hits.some(hit=>hit.rejoined_line_break))detail.append(make("div","written match-method","Includes rejoined line break"));
    if(entry.hits.some(hit=>hit.quoted))detail.append(make("div","written match-method","Includes quoted name"));
    if (callbacks.pageViews && view !== "page") {
      const pageNumbers = [...new Set(entry.hits.map(hit => hit.page).filter(Boolean))].sort((a,b) => a-b);
      if (pageNumbers.length) detail.append(make("div", "written", "Page" + (pageNumbers.length > 1 ? "s " : " ") + pageNumbers.join(", ")));
    }
    // Top right: Show, the occurrence shown ("1/2"), ‹ ›, and a copy menu.
    const nav = make("span", "card-nav");
    nav.append(action(interactive ? "Show" : "Highlight", () => {occurrences.set(record.id,0);select(record.id, entry.hits[0].key);}));
    if(interactive&&entry.hits.length>1){
      const at=currentFocus===record.id&&occurrences.has(record.id)?occurrences.get(record.id)+1:null;
      if(at)nav.append(make("span","occurrence",at+"/"+entry.hits.length));
      for(const [step,label] of [[-1,"‹"],[1,"›"]])nav.append(action(label,()=>{
        const next=((occurrences.get(record.id)??(step>0?-1:0))+step+entry.hits.length)%entry.hits.length;
        occurrences.set(record.id,next);select(record.id,entry.hits[next].key);
      }));
    }
    const links = make("div", "links");
    addLinks(links, record, packIndex,entry.hits);
    if (record.rank === "species" && globalThis.chrome?.storage?.local) {
      const bmKey = bookmarkKeyFor(record), isSaved = Boolean(bookmarksMap[bmKey]);
      const star = action(isSaved ? "★" : "☆", async () => {
        const res = await toggleBookmark(globalThis.chrome, record);
        bookmarksMap = res.bookmarks;
        star.textContent = res.saved ? "★" : "☆";
        star.setAttribute("aria-pressed", String(res.saved));
      }, "secondary bookmark-btn");
      star.title = (globalThis.fthI18n?.t?.("Save species locally with notes")) ?? "Save species locally with notes";
      star.setAttribute("aria-label", star.title);
      star.setAttribute("aria-pressed", String(isSaved));
      nav.append(star);
    }
    const copy=copyMenu(links,record,bmTarget);if(copy)nav.append(copy);
    row.append(nav);
    box.append(links);
    if(interactive&&detail.childElementCount){
      detail.hidden=!expandedCards.has(record.id);
      const toggle=action("Details",()=>{
        detail.hidden=!detail.hidden;
        if(detail.hidden)expandedCards.delete(record.id);else expandedCards.add(record.id);
        toggle.setAttribute("aria-expanded",String(!detail.hidden));
      },"card-details-toggle text-button");
      toggle.setAttribute("aria-expanded",String(!detail.hidden));
      traits.append(toggle);box.append(detail);
    }
    return box;
  }

  // ⧉ menu: copy the main link, or every reference link (one per line).
  function copyMenu(links, record, bmTarget){
    const anchors=[...links.querySelectorAll("a.taxon-reference[href]")];
    const citation=formatTaxonCitation(record);
    const apa=formatApaCitation(record);
    const mla=formatMlaCitation(record);
    const bibtex=formatBibtexCitation(record);
    const ris=formatRisCitation(record);
    const embedHtml=bmTarget?formatBasinMapEmbedHtml(bmTarget):"";
    if(!anchors.length&&!citation&&!apa&&!mla&&!bibtex&&!ris&&!embedHtml)return null;
    const menu=make("details","copy-menu"),summary=make("summary","","⧉");
    const copyHint=isBasinMapFeatureAvailable()
      ?((globalThis.fthI18n?.t?.("Copy link, citation & BasinMap embed"))??"Copy link, citation & BasinMap embed")
      :((globalThis.fthI18n?.t?.("Copy link & citation"))??"Copy link & citation");
    summary.title=copyHint;summary.setAttribute("aria-label",copyHint);
    const items=make("div","copy-items");
    const copy=(label,text)=>{const b=action(label,async event=>{
      try{await navigator.clipboard.writeText(text());event.target.textContent="Copied";}catch{event.target.textContent="Copy unavailable";}
      setTimeout(()=>{event.target.textContent=label;menu.open=false;},1200);
    });items.append(b);};
    if(anchors.length){
      const main=links.querySelector(".taxon-primary[href]")||anchors[0];
      copy("Copy main link",()=>main.href);
      if(anchors.length>1)copy("Copy all links",()=>anchors.map(a=>a.href).join("\n"));
    }
    const mainHref=links.querySelector(".taxon-primary[href]")?.href||anchors[0]?.href||"";
    const htmlName=formatHtmlName(record);
    if(htmlName)copy("Copy HTML",()=>htmlName);
    const bbcode=formatBbcodeLink(record,mainHref);
    if(bbcode)copy("Copy BBCode",()=>bbcode);
    if(citation)copy("Copy citation",()=>citation);
    if(apa)copy("Copy APA",()=>apa);
    if(mla)copy("Copy MLA",()=>mla);
    if(bibtex)copy("Copy BibTeX",()=>bibtex);
    if(ris)copy("Copy RIS",()=>ris);
    if(embedHtml)copy("Copy BasinMap embed",()=>embedHtml);
    menu.append(summary,items);return menu;
  }

  function nodeElement(node, depth) {
    if (node.entry) return card(node.entry);
    // A chain with one branch and the same counts (order › family › genus)
    // is shown as one breadcrumb row.
    const chain=[node];
    for(let n=node;n.children?.size===1;){
      const child=[...n.children.values()][0];
      if(child.entry||child.species!==n.species||child.mentions!==n.mentions)break;
      chain.push(child);n=child;
    }
    if(chain.length>1){
      const last=chain.at(-1);
      const element=nodeElement({...last,breadcrumb:chain.slice(0,-1).map(c=>c.name)},depth);
      return element;
    }
    const details = make("details");
    details.dataset.id = node.id;
    details.open = openNodes.has(node.id) || (!collapsedNodes.has(node.id) && depth === 0);
    const summary = make("summary");
    const label = make("span", "node-text");
    label.append(make("span", "node-rank", node.rank.toUpperCase()), document.createTextNode(" " + node.name));
    if (["family", "order", "genus"].includes(node.rank)) {
      const nodeRec = current?.records?.[node.id] || { rank: node.rank, name: node.name };
      const nodeGroup = describeTaxonGroup(nodeRec, { style: node.rank === "genus" ? "short" : "sentence" });
      if (nodeGroup) {
        const gd = make("span", "node-group-desc", " · " + nodeGroup);
        gd.dataset.noI18n = "";
        label.append(gd);
      }
    }
    if (node.breadcrumb?.length) label.prepend(make("span", "node-breadcrumb", node.breadcrumb.join(" › ") + " › "));
    const selectButton = action("Highlight", event => {
      event.preventDefault();
      event.stopPropagation();
      select(node.id);
    }, "node-focus");
    selectButton.setAttribute("aria-pressed", String(currentFocus === node.id));
    summary.append(label, make("span", "node-count",
      node.species + " species" + " · " + node.mentions + " mentions"), selectButton);
    details.append(summary);
    const children = make("div");
    let built = false;
    const build = () => {
      if (built) return;
      built = true;
      for (const child of [...node.children.values()].sort((a, b) => a.name.localeCompare(b.name))) {
        children.append(nodeElement(child, depth + 1));
      }
      const sources = make("div", "species-card");
      const links = make("div", "links");
      addLinks(links, current.records[node.id],packIndex);
      sources.append(links);
      children.append(sources);
    };
    details.addEventListener("toggle", () => {
      if (!details.isConnected) return;
      if (details.open) {
        collapsedNodes.delete(node.id);
        openNodes.add(node.id);
        build();
      } else {
        openNodes.delete(node.id);
        collapsedNodes.add(node.id);
      }
    });
    details.append(children);
    if (details.open) build();
    return details;
  }

  function section(name, note, content) {
    const element = make("section", "section");
    element.append(make("h2", "", name));
    if (note) element.append(make("p", "section-note", note));
    element.append(content);
    return element;
  }

  function render(data, focus = currentFocus) {
    current = data || {state: "idle", hits: [], records: {}};
    currentFocus = focus;
    if (previousTitle !== (current.sourceKey||current.title)) {
      openNodes.clear();
      collapsedNodes.clear();
      expandedCards.clear();
      exportTools.open=false; // A new source should not inherit an open export drawer.
      previousTitle = current.sourceKey||current.title;
      const nextDocKey = normalizeDocumentKey(current.sourceKey || current.title);
      if (nextDocKey !== reviewDocKey) {
        reviewDocKey = nextDocKey;
        reviewDecisions = {};
        const token = ++reviewLoadToken;
        if (nextDocKey) {
          void loadDocumentDecisions(globalThis.chrome, nextDocKey).then(loaded => {
            if (token === reviewLoadToken && nextDocKey === reviewDocKey && Object.keys(loaded).length) {
              reviewDecisions = loaded;
              render(current, currentFocus);
            }
          });
        }
      }
      packFilter=scopePack&&packIndex.packs.some(p=>p.pack_id===scopePack)?scopePack:null;pinned=null;pinnedKeys=null;visibleKeys=new Set(current.visibleKeys||[]);pageNumber=1;occurrences.clear();
    }
    title.textContent = current.title || "";title.title=current.title||"";
    const state = current.state;
    status.textContent = state === "scanning" ? (current.progress !== undefined && current.total
      ? "Scanning " + current.progress + " of " + current.total + " sections…" : "Scanning…") :
      state === "error" ? current.error : state === "idle"
        ? "Scan a webpage or open a readable PDF to begin." :
        current.note || (!current.hits.length ? "No fish names found in the readable text." : "");
    status.classList.toggle("error", state === "error");
    status.classList.toggle("empty-state", state === "idle");
    status.hidden = !status.textContent;
    const emptyIdle = state === "idle" || state === "error";
    viewControls.hidden = emptyIdle;
    filterRow.hidden = emptyIdle;
    filterOptions.hidden = emptyIdle;
    exportTools.hidden = emptyIdle;
    const scrollHost=interactive?scrollArea:root.parentElement;
    const scroll = scrollHost?.scrollTop || 0;
    if(callbacks.pageViews){
      for(const item of scopes.children)item.setAttribute("aria-pressed",String(item.dataset.scope===scope));
      pageControls.hidden=scope!=="current";views.hidden=scope!=="document";
      pageLabel.textContent=(pinned!==null?"Pinned page ":"Page ")+(pinned??pageNumber)+" of "+(current.total||"—");
      pin.textContent=pinned!==null?"Unpin":"Pin page";
    }
    if(web){
      for(const item of scopes.children)item.setAttribute("aria-pressed",String(item.dataset.scope===scope));
      pageControls.hidden=scope!=="visible";pageLabel.textContent=pinnedKeys?"Pinned visible section":"Follows visible text on screen";
      pageControls.querySelector("[data-web-pin]").textContent=pinnedKeys?"Unpin":"Pin section";
      webExport.disabled=current.state==="idle"||current.state==="error"||Boolean(packFilter&&packFilter!==scopePack);
    }
    if(pdfExport)pdfExport.disabled=state!=="ready"||!current.total;
    const hasBm=Boolean(basinMapState.enabled&&basinMapState.doc);
    syncQuickFilterOptions(hasBm);
    bmSelect.hidden=!interactive;
    filterRow.classList.toggle("has-basinmap",!bmSelect.hidden);
    activeFiltersBar.hidden=emptyIdle||!(query||basinMapFilter!=="all"||packFilter);
    updatePackControls();
    const allHits = scopedHits();
    const visibleHits = baseVisibleHits().filter(packAllowed);
    const summary = summarize(visibleHits, current.records || {});
    const tree = buildTree(summary.species);
    const matchingHits = (query ? visibleHits.filter(matchesQuery) : visibleHits).filter(basinMapAllowed);
    const displayed = summarize(matchingHits, current.records || {});
    const displayedTree = buildTree(displayed.species);
    const fragment = document.createDocumentFragment();
    // One summary line: "100 Species · 127 Mentions · 58 Higher-rank · 2 Review".
    const pendingReviewCount = summary.review.filter(hit => !reviewDecisions[reviewItemKey(hit)]).length;
    const mappedCount = interactive && basinMapState.enabled && basinMapState.doc
      ? summary.species.filter(entry => matchesBasinMapFilter(basinMapState.doc, entry.record, "mapped")).length
      : 0;
    metrics.replaceChildren();
    const openReview = interactive && pendingReviewCount > 0 ? () => {
      scope = "review";
      if (web) { view = "alpha"; pinnedKeys = null; callbacks.scopeChanged?.("review"); }
      render(current, currentFocus);
    } : null;
    const toggleMapped = mappedCount > 0 ? () => {
      basinMapFilter = basinMapFilter === "mapped" ? "all" : "mapped";
      bmSelect.value = basinMapFilter;
      render(current, currentFocus);
    } : null;
    const tMetric = (n, singularKey, pluralKey, fallback) => {
      const key = n === 1 ? singularKey : pluralKey;
      const val = globalThis.fthI18n?.t?.(key);
      return val && val !== key ? val : fallback;
    };
    const higherTotal = summary.higher.reduce((count, entry) => count + entry.hits.length, 0);
    const metricEntries = [
      [tree.species, tMetric(tree.species, "Species", "summary.species.plural", "Species")],
      [tree.mentions, tMetric(tree.mentions, "Mention", "Mentions", tree.mentions === 1 ? "Mention" : "Mentions")],
      [higherTotal, tMetric(higherTotal, "Higher-rank", "summary.higher.plural", "Higher-rank")],
    ];
    if (mappedCount > 0) metricEntries.push([mappedCount, tMetric(mappedCount, "on BasinMap", "on BasinMap", "on BasinMap"), toggleMapped, "basinmap"]);
    metricEntries.push([pendingReviewCount, tMetric(pendingReviewCount, "Review", "Review", "Review"), openReview, "review"]);
    metricEntries.forEach(([number, label, onClick, kind], i) => {
      if (i) metrics.append(make("span", "sep", "·"));
      const item = metric(number, label, onClick);
      if (kind === "basinmap" && onClick) {
        item.classList.add("metric-basinmap");
        item.setAttribute("aria-pressed", String(basinMapFilter === "mapped"));
        item.title = (globalThis.fthI18n?.t?.("Filter to species mapped on BasinMap")) ?? "Filter to species mapped on BasinMap";
      }
      metrics.append(item);
    });
    const uniqueReviews = new Map();
    for (const hit of displayed.review) {
      const itemKey = reviewItemKey(hit);
      if (!uniqueReviews.has(itemKey)) uniqueReviews.set(itemKey, {itemKey, hit, count: 0});
      uniqueReviews.get(itemKey).count++;
    }
    const pendingReviews = [];
    const confirmedReviews = [];
    const dismissedReviews = [];
    for (const group of uniqueReviews.values()) {
      const dec = reviewDecisions[group.itemKey];
      if (dec?.status === "confirmed" && current.records[dec.recordId]) {
        confirmedReviews.push({...group, record: current.records[dec.recordId]});
      } else if (dec?.status === "dismissed") {
        dismissedReviews.push(group);
      } else {
        pendingReviews.push(group);
      }
    }
    lastMultiMapUrl = "";
    if (displayed.species.length || confirmedReviews.length) {
      const metricsActions = make("div", "metrics-actions");
      const copyBtn = action("Copy checklist", async event => {
        const text = formatSpeciesChecklist(
          displayed.species,
          confirmedReviews.map(item => ({record: item.record, written: item.hit.written}))
        );
        if (!text) return;
        const btn = event.target;
        try {
          await navigator.clipboard.writeText(text);
          btn.textContent = (globalThis.fthI18n?.t?.("Copied")) ?? "Copied";
        } catch {
          btn.textContent = (globalThis.fthI18n?.t?.("Copy unavailable")) ?? "Copy unavailable";
        }
        setTimeout(() => { btn.textContent = (globalThis.fthI18n?.t?.("Copy checklist")) ?? "Copy checklist"; }, 1500);
      }, "secondary metrics-copy");
      metricsActions.append(copyBtn);
      if (basinMapState.enabled && basinMapState.doc) {
        const colKeys = [
          ...displayed.species.map(entry => entry.record?.col_id || entry.record?.accepted_name || entry.record?.name),
          ...confirmedReviews.map(item => item.record?.col_id || item.record?.accepted_name || item.record?.name),
        ].filter(Boolean);
        const multi = buildMultiSpeciesMapUrl(basinMapState.doc, colKeys);
        if (multi) {
          lastMultiMapUrl = multi.url;
          const t = (k) => (globalThis.fthI18n?.t?.(k)) ?? k;
          const mapLabel = multi.groups?.length > 1 && multi.datasetId !== "all_fishes"
            ? t("Map {n} ({map}) ↗").replace("{n}", String(multi.count)).replace("{map}", multi.datasetShortTitle || multi.datasetId)
            : (multi.count === 1 ? t("Map on BasinMap ↗") : t("Map {n} on BasinMap ↗").replace("{n}", String(multi.count)));
          const mapAll = link(mapLabel, multi.url);
          mapAll.className = "taxon-reference basinmap-map-all";
          if (multi.count > 1 || multi.groups?.length > 1) mapAll.dataset.noI18n = "";
          if (multi.groups?.length > 1) {
            mapAll.title = (multi.datasetTitle || multi.datasetId) + " — " + t("Plot covered species together on basinmap.org");
          } else if (multi.totalCovered > multi.count) {
            mapAll.title = t("Opens first {n} covered species on BasinMap").replace("{n}", String(multi.count));
          } else {
            mapAll.title = t("Plot covered species together on basinmap.org");
          }
          metricsActions.append(mapAll);
          if (multi.groups && multi.groups.length > 1) {
            const byMapMenu = make("details", "copy-menu basinmap-map-menu");
            const byMapSum = make("summary", "", t("By map ({n})").replace("{n}", String(multi.groups.length)));
            byMapSum.dataset.noI18n = "";
            const byMapItems = make("div", "copy-items");
            for (const grp of multi.groups) {
              const glink = link(`${grp.shortTitle || grp.datasetId} (${grp.count}) ↗`, grp.url);
              glink.dataset.noI18n = "";
              glink.title = grp.title || grp.datasetId;
              byMapItems.append(glink);
            }
            byMapMenu.append(byMapSum, byMapItems);
            metricsActions.append(byMapMenu);
          }
          if (multi.keys.length >= 2) {
            const cmpUrl = buildComparePageUrl(multi.keys, basinMapState.doc);
            if (cmpUrl) {
              const cmpLink = link(t("Compare {n} ↗").replace("{n}", String(Math.min(multi.keys.length, 3))), cmpUrl);
              cmpLink.className = "taxon-reference basinmap-compare";
              cmpLink.dataset.noI18n = "";
              cmpLink.title = t("Compare up to 3 covered species side by side on BasinMap");
              metricsActions.append(cmpLink);
            }
          }
        }
      }
      metrics.append(metricsActions);
    }
    metrics.hidden=state==="idle"||state==="error";
    if (currentFilter) {
      fragment.append(make("p", "filter-indicator", currentFilter.mode === "only"
        ? "Showing only " + currentFilter.name + " · " + visibleHits.length + " of " + allHits.length + " mentions"
        : "Emphasizing " + currentFilter.name));
      if (currentFilter.mode === "only" && allHits.length && !visibleHits.length) {
        fragment.append(make("p", "empty", "No mentions in the selected group on this source."));
      }
    }
    if (tree.species || summary.higher.length || interactive&&displayed.review.length) {
      const copyActions = make("div", "actions export-group-buttons");
      copyActions.append(action(callbacks.pageViews?"Copy list":"Copy species list", async event => {
        try {
          await navigator.clipboard.writeText(displayed.species.map(entry => entry.record.name).sort().join("\n"));
          event.target.textContent = "Copied";
        } catch { event.target.textContent = "Copy unavailable"; }
      }));
      if(displayed.species.length)copyActions.append(action("Copy publication list",async event=>{
        try{
          const list=displayed.species.map(entry=>entry.record).sort((a,b)=>a.name.localeCompare(b.name));
          const plain=list.map(r=>r.name+(r.authorship?" "+r.authorship:"")).join("\n");
          const html=list.map(r=>"<em>"+researchExport.escapeHtml(r.name)+"</em>"+(r.authorship?" "+researchExport.escapeHtml(r.authorship):"")).join("<br>");
          await researchExport.copyPayload({plain,html},"rich");event.target.textContent="Copied";
        }catch{event.target.textContent="Copy unavailable";}
      }));
      if(displayed.species.length&&packIndex.packs.length)copyActions.append(action("Copy auction list",async event=>{
        try{
          const names=displayed.species.flatMap(entry=>{
            const r=entry.record,decorated=packIndex.decorate(r);
            // Preserve independently matched community names, even if two
            // distinct AKA profiles share the accepted CoL taxon.
            return entry.hits.map(hit=>{
              const primary=referencePresentation(decorated,"preferred",[hit]).primary;
              return primary?.isPack?primary.ref.name:r.name;
            });
          });
          await navigator.clipboard.writeText([...new Set(names)].sort().join("\n"));event.target.textContent="Copied";
        }catch{event.target.textContent="Copy unavailable";}
      }));
      if(interactive)copyActions.append(action("Copy CSV",async event=>{
        try{await navigator.clipboard.writeText(exportCsv());event.target.textContent="Copied";}
        catch{event.target.textContent="Copy unavailable";}
      }));
      if(displayed.species.length)copyActions.append(action("Copy summary",async event=>{
        try{
          const text=formatDocumentSummaryParagraph(displayed.species,{title:current.title,totalMentions:tree.mentions});
          if(!text)return;
          await navigator.clipboard.writeText(text);
          event.target.textContent="Copied";
        }catch{event.target.textContent="Copy unavailable";}
      }));
      const copyGroup = make("div", "export-group");
      copyGroup.append(make("span", "export-group-title", "Quick copy"), copyActions);

      const fileActions = make("div", "actions export-group-buttons");
      fileActions.append(action("Download CSV", () => downloadCsv(exportCsv(),csvName())));
      if(displayed.species.length)fileActions.append(action("Darwin Core CSV",()=>downloadCsv(
        formatDarwinCoreCsv(searchedHits(),current.records,{title:current.title,includeReview:includeReview.checked||scope==="review"}),
        documentExportFilename(current.title,"csv",{kind:"darwincore"})
      )));
      const showBmFiles = isBasinMapFeatureAvailable() && displayed.species.length > 0;
      if(showBmFiles)fileActions.append(action("BasinMap localities CSV",()=>downloadCsv(
        basinMapLocalitiesCsv(searchedHits(),current.records,{title:current.title}),
        documentExportFilename(current.title,"csv",{kind:"basinmap-localities"})
      )));
      const fileGroup = make("div", "export-group");
      fileGroup.append(make("span", "export-group-title", isBasinMapFeatureAvailable() ? "Files & BasinMap" : "Files"), fileActions);
      if(showBmFiles)fileGroup.append(make("small", "export-group-hint", "Template for plotting localities on basinmap.org"));

      const actions = make("div");
      actions.append(copyGroup, fileGroup);
      exportQuick.replaceChildren(...actions.childNodes);
    } else exportQuick.replaceChildren();
    if (currentFocus !== null && current.records[currentFocus]) {
      const focusBar = make("div", "focus-bar", "Highlighting " + current.records[currentFocus].name);
      focusBar.append(action("Clear focus", () => select(null)));
      fragment.append(focusBar);
    }
    let legend=null;
    if (visibleHits.length) {
      legend = make("div", "legend");
      for (const [label, color] of [["Accepted","#2463b4"],["Alternative","#42699b"],
                                     ["Family/genus/order","#765297"],["Review","#c45a0a"],["Emphasis","#ffd176"]]) {
        const item = make("span", "", label);
        item.style.setProperty("--swatch", color);
        legend.append(item);
      }
      if(packIndex.preferredProvider==="aka-kmi-local-review"&&packIndex.packs.some(p=>p.pack_id===packIndex.preferredProvider&&p.reference_origin==="https://aka.org")){
        const item=make("span","","AKA primary");item.style.setProperty("--swatch","#187647");legend.append(item);
      }
    }
    if(web&&["document","visible"].includes(scope)){
      const sorted=entries=>[...entries].sort((a,b)=>webSort==="alpha"?a.record.name.localeCompare(b.record.name):webSort==="frequency"?b.hits.length-a.hits.length||a.record.name.localeCompare(b.record.name):0);
      const rawSpHeading=globalThis.fthI18n?.t?.("summary.species.heading");
      const spHeading=displayed.species.length===1?"Species":(rawSpHeading&&rawSpHeading!=="summary.species.heading"?rawSpHeading:"Species");
      for(const [name,entries,noI18n] of [[spHeading,displayed.species,displayed.species.length!==1],["Higher-rank mentions",displayed.higher,false]]){
        const list=make("div","page-match-list");for(const entry of sorted(entries))list.append(card(entry));
        if(list.children.length){
          const sec=section(name,"",list);
          if(noI18n){const h=sec.querySelector("h2");if(h)h.dataset.noI18n="";}
          fragment.append(sec);
        }
      }
      if(!allHits.length&&state!=="idle"&&state!=="error")fragment.append(make("p","empty",scope==="visible"?"No matches in this visible section. Scroll to another section.":"No matches on this webpage."));
    } else if (scope==="current"||scope==="document"&&view==="page") {
      const pages = new Map();
      for (const hit of matchingHits) {
        if (!pages.has(hit.page)) pages.set(hit.page, []);
        pages.get(hit.page).push(hit);
      }
      for (const [page, hits] of [...pages.entries()].sort((a,b) => a[0]-b[0])) {
        const pageSummary = summarize(hits, current.records);
        const entries = [...pageSummary.species, ...pageSummary.higher];
        if (!entries.length) continue;
        const list = make("div", "page-match-list");
        for (const entry of entries) list.append(card(entry));
        const block = section("Page " + page, "", list);
        block.classList.add("page-match-section");
        fragment.append(block);
      }
    } else if (scope==="document"&&view === "alpha") {
      const list = make("div", "page-match-list");
      for (const entry of [...displayed.species, ...displayed.higher].sort((a,b) =>
        a.record.name.localeCompare(b.record.name))) list.append(card(entry));
      if (list.children.length) fragment.append(section("Matches", "", list));
    } else if ((scope==="document"||web&&scope==="taxonomy")&&displayedTree.species) {
      const sortedOrders=[...displayedTree.children.values()].sort((a,b)=>a.name.localeCompare(b.name));
      const nodes = make("div", "tree");
      if(sortedOrders.length>=3){
        const jumpBar=make("div","taxonomy-jump-bar");
        jumpBar.setAttribute("role","navigation");
        jumpBar.setAttribute("aria-label",(globalThis.fthI18n?.t?.("Jump to order"))??"Jump to order");
        for(const orderNode of sortedOrders){
          const pill=action(orderNode.name,()=>{
            openNodes.add(orderNode.id);collapsedNodes.delete(orderNode.id);
            const targetEl=[...nodes.children].find(el=>el.tagName==="DETAILS"&&Number(el.dataset.id)===orderNode.id);
            if(targetEl){targetEl.open=true;targetEl.scrollIntoView?.({block:"nearest"});}
          },"taxonomy-jump-pill");
          pill.dataset.noI18n="";
          jumpBar.append(pill);
        }
        fragment.append(jumpBar);
      }
      for (const node of sortedOrders) {
        nodes.append(nodeElement(node, 0));
      }
      fragment.append(section("Taxonomic summary", "Expand a group or highlight its matches without hiding other badges.", nodes));
    }
    if ((scope==="document"||web&&scope==="taxonomy")&&view === "taxonomy" && displayed.higher.length) {
      const nodes = make("div", "tree");
      for (const entry of displayed.higher.sort((a, b) =>
        a.record.lineage.length - b.record.lineage.length || a.record.name.localeCompare(b.record.name))) nodes.append(card(entry));
      fragment.append(section("Higher-rank mentions", "Names mentioned independently of a species.", nodes));
    }
    if (pendingReviews.length || confirmedReviews.length || dismissedReviews.length) {
      const setDecision = async (itemKey, decision) => {
        if (!decision) delete reviewDecisions[itemKey];
        else reviewDecisions[itemKey] = decision;
        render(current, currentFocus);
        if (reviewDocKey) {
          await saveDocumentDecision(globalThis.chrome, reviewDocKey, itemKey, decision).catch(() => {});
        }
      };
      const nodes = make("div", "tree");
      const appendReviewIucn = (targetEl, record) => {
        if (!record || record.rank !== "species") return;
        const { code: iucnCode, viaBasinMap: iucnViaBm } = effectiveIucnFor(record);
        if (!iucnCode) return;
        const category = make("span", "conservation-pill iucn-" + iucnCode, iucnCode);
        category.title = (IUCN_LABELS[iucnCode] || iucnCode) + " · " + (iucnViaBm
          ? ((globalThis.fthI18n?.t?.("IUCN Red List (via BasinMap)")) ?? "IUCN Red List (via BasinMap)")
          : "IUCN Red List " + record.iucn_version + (record.iucn_match === "synonym" ? " · matched via synonym" : ""));
        category.setAttribute("aria-label", category.title);
        targetEl.append(category);
      };
      for (const {itemKey, hit, count} of pendingReviews) {
        const box = make("div", "species-card review-card");
        const raw=make("strong", "", hit.written.replace(/\s+/g, " ") + " · " + count +
          (callbacks.pageViews && hit.page ? " · page " + hit.page : ""));raw.dataset.noI18n="";
        box.append(raw,make("div", "written", hit.form === "former-genus" ? "Former genus · possible current genera" : hit.review_reason || (hit.ids.length > 1 ? "Multiple possible taxa" : "Provisional or qualified name")));
        const rowActions = make("div", "review-card-actions");
        rowActions.append(
          action("Find in text", () => callbacks.jump(hit.key)),
          action("Dismiss", () => void setDecision(itemKey, {status: "dismissed"}), "secondary")
        );
        const candidatesBox = make("div", "review-candidates");
        const limited=id=>hit.form==="former-genus"&&/^roloffia$/i.test(hit.written.trim())&&current.records[id]?.name==="Epiplatys";
        for (const id of [...hit.ids].sort((a,b)=>Number(limited(a))-Number(limited(b)))) {
          const record = current.records[id];
          const candidate = make("div", "links review-candidate");
          const candidateName=make("strong","",record.name);candidateName.dataset.noI18n="";candidate.append(candidateName);
          appendReviewIucn(candidate, record);
          if(limited(id))candidate.append(make("span","written","Limited record"));
          addLinks(candidate, record,emptyPackIndex(),[hit]);
          candidate.append(action("Confirm", () => void setDecision(itemKey, {status: "confirmed", recordId: id}), "secondary"));
          candidatesBox.append(candidate);
        }
        box.append(rowActions);
        if (candidatesBox.childElementCount) box.append(candidatesBox);
        if (hit.ids.length === 1 && basinMapState.enabled && basinMapState.doc) {
          const onlyRec = current.records[hit.ids[0]];
          if (onlyRec) appendBasinMapCards(document, box, onlyRec, basinMapState.doc, { interactive: true });
        }
        nodes.append(box);
      }
      if (confirmedReviews.length) {
        const confirmedBox = make("div", "review-confirmed");
        confirmedBox.append(make("p", "section-note", "Confirmed in this document"));
        for (const {itemKey, hit, record} of confirmedReviews) {
          const box = make("div", "species-card review-card");
          const row = make("div", "review-actions");
          const titleEl = make("strong", "", record.name); titleEl.dataset.noI18n = "";
          row.append(titleEl);
          appendReviewIucn(row, record);
          row.append(action("Undo", () => void setDecision(itemKey, null), "secondary"));
          const orig = make("div", "written", "Matched as " + hit.written.replace(/\s+/g, " "));
          const links = make("div", "links");
          links.append(action("Find in text", () => callbacks.jump(hit.key)));
          addLinks(links, record, emptyPackIndex(), [hit]);
          box.append(row, orig, links);
          if (basinMapState.enabled && basinMapState.doc) {
            appendBasinMapCards(document, box, record, basinMapState.doc, { interactive: true });
          }
          confirmedBox.append(box);
        }
        nodes.append(confirmedBox);
      }
      if (dismissedReviews.length) {
        const restoreBtn = action(
          ((globalThis.fthI18n?.t?.("Restore dismissed ({n})", {n: dismissedReviews.length})) ?? ("Restore dismissed (" + dismissedReviews.length + ")")),
          async () => {
            for (const item of dismissedReviews) delete reviewDecisions[item.itemKey];
            render(current, currentFocus);
            if (reviewDocKey) await clearDocumentDecisions(globalThis.chrome, reviewDocKey, "dismissed").catch(() => {});
          },
          "secondary review-restore"
        );
        nodes.append(restoreBtn);
      }
      fragment.append(section("Needs review", "These mentions are outside the confirmed species totals.", nodes));
    }
    if(callbacks.pageViews&&scope==="current"&&!allHits.length)fragment.append(make("p","empty",current.state==="scanning"?"Page references are not yet available.":"No taxonomic references on this page."));
    if(packFilter&&!visibleHits.length)fragment.append(make("p","empty","No confirmed matches in this reference pack."));
    if (query && visibleHits.length && !matchingHits.length) fragment.append(make("p", "empty", "No matches for this search."));
    if (!query && basinMapFilter !== "all" && visibleHits.length && !matchingHits.length) fragment.append(make("p", "empty", "No matches for this BasinMap filter."));
    if(legend)fragment.append(legend);
    body.replaceChildren(fragment);
    if (scrollHost) scrollHost.scrollTop = scroll;
  }
  void packClient.start(next=>{
    const had=packIndex.packs.length;
    packIndex=next;if(packFilter&&!next.packs.some(p=>p.pack_id===packFilter))packFilter=null;
    if(scopePack==="pending"){scopePack=akaPack();if(scopePack)packFilter=scopePack;}
    if(had||next.packs.length)render(current,currentFocus);
  });
  function setScope(value){
    const aka=value==="aka";
    scopePack=aka?(akaPack()||"pending"):null;
    packFilter=aka&&scopePack!=="pending"?scopePack:null;
    render(current,currentFocus);
  }
  return {
    render,
    setScope,
    setBasinMapFilter(value){
      const allowed=["all","threatened","mapped","single-basin","invasive"];
      const next=allowed.includes(value)?value:"all";
      const valid=[...bmSelect.options].some(o=>o.value===next)?next:"all";
      basinMapFilter = valid;
      bmSelect.value = valid;
      render(current, currentFocus);
    },
    clearFilters,
    openExport(){
      if (!exportTools.hidden) {
        exportTools.open = true;
        exportTools.scrollIntoView?.({ block: "nearest" });
      }
    },
    async copySummaryParagraph(){
      const hits=searchedHits();
      const disp=summarize(hits,current.records||{});
      const text=formatDocumentSummaryParagraph(disp.species,{title:current.title,totalMentions:hits.length});
      if(!text)return false;
      await navigator.clipboard.writeText(text);
      return true;
    },
    downloadDarwinCoreCsv(){
      const hits=searchedHits();
      if(!hits.length)return false;
      downloadCsv(
        formatDarwinCoreCsv(hits,current.records,{title:current.title,includeReview:includeReview.checked||scope==="review"}),
        documentExportFilename(current.title,"csv",{kind:"darwincore"})
      );
      return true;
    },
    getBasinMapDoc(){
      return basinMapState.enabled && basinMapState.doc ? basinMapState.doc : null;
    },
    getBasinMapInfo(){
      return {
        enabled: Boolean(basinMapState.enabled && basinMapState.doc),
        filter: basinMapFilter,
        multiUrl: lastMultiMapUrl,
      };
    },
    dispose(){offI18n?.();packClient.dispose();},setVisible(keys){const next=new Set(keys||[]);if(next.size===visibleKeys.size&&[...next].every(k=>visibleKeys.has(k)))return;visibleKeys=next;if(web&&scope==="visible"&&!pinnedKeys)render(current,currentFocus);},needsViewport(){return web&&scope==="visible"&&!pinnedKeys;},resetPage(){pageNumber=1;pinned=null;occurrences.clear();},setPage(number){if(number===pageNumber)return;pageNumber=number;if(callbacks.pageViews&&scope==="current"&&pinned===null)render(current,currentFocus);}};
}
