import {mountProvenanceFooter} from "./provenance-footer.mjs";
import {mountPackManager} from "./pack-manager.mjs";
import {createQuickLookup} from "./lookup-ui.mjs";
import {createLookupContext} from "./lookup-context.mjs";
import {createExportTools,researchExport} from "./export-ui.mjs";
import {normalizeMatching} from "./matching-options.mjs";
import {webPdfUrl,pdfOrigin,pdfViewerUrl} from "./pdf-navigation.mjs";
import {createPdfAccessState,openKnownPdfFromClick} from "./pdf-permission-flow.mjs";
import {normalizeDisplay, normalizeFilter,isVisibleHit} from "./taxonomy.mjs";
import {FOLLOW_SETTING,BROAD_ORIGINS} from "./navigation-follow.mjs";
import {applyEmbeddedPanelView} from "./panel-views.mjs";
import {
  BASINMAP_ENABLED_KEY,
  BASINMAP_TARGET_KEY,
  isBasinMapFeatureAvailable,
  normalizeBasinMapTarget,
  setActiveBasinMapTarget,
  isBasinMapSiteUrl,
  lookupBasinMapSpecies,
  buildComparePageUrl,
  buildMultiSpeciesMapUrl,
  loadBasinMapState,
} from "./basinmap-bridge.mjs";
document.addEventListener("click",event=>{
  if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
  const anchor=event.target?.closest?.("a[href]");
  if(!anchor||anchor.hasAttribute("download"))return;
  if(isBasinMapSiteUrl(anchor.href)){
    event.preventDefault();
    void chrome.runtime.sendMessage({type:"fth-open-basinmap-tab",url:anchor.href}).catch(()=>{
      void chrome.tabs.create({url:anchor.href}).catch(()=>{});
    });
  }
});
const $ = id => document.getElementById(id);
const embedded = window.parent !== window && new URLSearchParams(location.search).get("panel")==="1";
// Inside the side panel the Matches tab already switches views, so the
// popup-only buttons (open panel, summary, scan, export tools) are hidden.
if(embedded){
  const setPanelView=next=>applyEmbeddedPanelView(document,next);
  setPanelView(new URLSearchParams(location.search).get("view"));
  window.addEventListener("message",event=>{
    if(event.origin===location.origin&&event.source===window.parent&&event.data?.type==="fth-panel-view")
      setPanelView(event.data.view);
  });
}
const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
let url;
try { url = new URL(tab?.url || ""); } catch {}
const origin = url && ["https:", "http:"].includes(url.protocol)
  ? url.protocol + "//" + url.hostname + "/*" : "";
$("site").textContent = origin ? url.hostname : "Browser page";
$("site-name").textContent = origin ? url.hostname : "Current site";
// Extension and browser pages cannot be scanned: no site override there.
if (!origin) {
  $("site-label").textContent = url?.protocol === "chrome-extension:" ? "Extension page" : "Browser page";
  $("site-name").parentElement.querySelector(".site-sep")?.remove();
  $("site-name").hidden = true; $("site-toggle").hidden = true; $("clear").hidden = true;
}
const currentPdf=webPdfUrl(url?.href);
const lookup=createQuickLookup($("quick-lookup"),{context:createLookupContext(tab),alwaysOn:true});
if(embedded&&tab?.id!=null&&chrome.storage.session){
  const key="fth-selection-lookup:"+tab.id;
  void chrome.storage.session.get(key).then(async saved=>{
    const entry=saved[key];
    if(!entry)return;
    await chrome.storage.session.remove(key);
    if(Date.now()-entry.at<=60000)await lookup.lookupSelection(entry.value);
  }).catch(()=>{});
}
const packs=mountPackManager($("reference-packs-controls"));
window.addEventListener("pagehide",()=>{packs.dispose();lookup.dispose?.();},{once:true});
if(currentPdf){
  $("pdf").textContent="Open this PDF";
  $("pdf").classList.add("primary");
  $("pdf-hint").hidden=false;
}
$("site-toggle").disabled = !origin;
$("scan").disabled = !origin || Boolean(currentPdf);
$("clear").disabled = !origin;

let current = {autoAll: false, autoSites: [], pausedSites: []};
let display = normalizeDisplay();
let changingGlobal = false;
const broadOrigins = ["http://*/*", "https://*/*"];

function notice(message, error = false) {
  $("message").hidden = !message;
  $("message").textContent = message;
  $("message").classList.toggle("error", error);
}

function revealPanel() {
  if(embedded){
    window.parent.postMessage({type:"fth-panel-matches"},location.origin);
    return;
  }
  if (tab?.windowId !== undefined) {
    chrome.sidePanel.open({windowId: tab.windowId}).catch(error => notice(error.message, true));
  }
}

function renderSettings(stored) {
  current = {autoAll: stored.autoAll === true, autoSites: stored.autoSites || [], pausedSites: stored.pausedSites || []};
  display = normalizeDisplay(stored.displaySettings);
  const matching=normalizeMatching(stored.matchingSettings);
  $("match-quotes").checked=matching.quotes;
  $("match-context").checked=matching.context;
  if($("match-common-names"))$("match-common-names").checked=matching.commonNames;
  $("auto-open-pdf").checked=stored.autoOpenPdf===true;
  $("auto-underline").checked=display.autoUnderline;
  const filter = normalizeFilter(stored.taxonFilter);
  const paused = current.pausedSites.includes(origin);
  const siteAuto = Boolean(origin && !paused && (current.autoAll || current.autoSites.includes(origin)));
  if (!changingGlobal) $("global-auto").checked = current.autoAll;
  // Highlight new pages: Off / Follow my links / All sites (one control for
  // "Keep on as I browse" and "Auto-scan all websites").
  const mode = current.autoAll ? "all" : stored[FOLLOW_SETTING] === true ? "follow" : "off";
  for (const b of document.querySelectorAll("[data-new-pages]")) b.setAttribute("aria-pressed", String(b.dataset.newPages === mode));
  $("new-pages-help").textContent = {off: "New pages are not highlighted automatically.", follow: "Pages you open from a highlighted page stay highlighted.", all: "Every page is highlighted."}[mode];
  $("state").textContent = current.autoAll ? paused ? "Paused" : "Global on" : siteAuto ? "Site on" : "Manual";
  if(currentPdf)$("state").textContent="PDF tab";
  $("state").classList.toggle("active", siteAuto);
  $("site-status").textContent = !origin ? "Scanning unavailable here"
    : siteAuto ? "Automatic scanning enabled" : current.autoAll && paused ? "Paused on this site" : "Manual scanning";
  if(currentPdf)$("site-status").textContent="Native PDF · open viewer for links";
  $("site-toggle").textContent = current.autoAll ? paused ? "Resume on site" : "Pause on site"
    : siteAuto ? "Disable on site" : "Enable on site";
  $("filter-status").textContent = filter ? (filter.mode === "only" ? "Only " : "Emphasize ") + filter.name : "All fish";
  for (const button of document.querySelectorAll(".segments[data-setting] button")) {
    const active = display[button.parentElement.dataset.setting] === button.dataset.value;
    button.setAttribute("aria-pressed", String(active));
  }
  const bmCard = $("controls-basinmap-card");
  if (bmCard) {
    const available = isBasinMapFeatureAvailable();
    bmCard.hidden = !available;
    if (available) {
      const bmDefaultOn = globalThis.fthBuildConfig?.basinMapDefaultEnabled !== false;
      const bmEnabled = stored[BASINMAP_ENABLED_KEY] !== undefined ? stored[BASINMAP_ENABLED_KEY] === true : bmDefaultOn;
      const bmTarget = setActiveBasinMapTarget(stored[BASINMAP_TARGET_KEY]);
      const bmHost = bmTarget === "production" ? "basinmap.org" : "staging.basinmap.org";
      const bmToggle = $("controls-basinmap-enabled");
      if (bmToggle) bmToggle.checked = bmEnabled;
      const bmHostEl = $("controls-basinmap-host");
      if (bmHostEl) bmHostEl.textContent = bmEnabled ? bmHost : (globalThis.fthI18n?.t?.("Off") ?? "Off");
      for (const btn of document.querySelectorAll("#controls-basinmap-target button[data-bm-target]")) {
        btn.disabled = !bmEnabled;
        btn.setAttribute("aria-pressed", String(btn.dataset.bmTarget === bmTarget));
      }
    }
  }
}

let statusRevision = 0;
async function settings() {
  const revision = ++statusRevision;
  const stored = await chrome.storage.local.get(["autoAll", "autoSites", "pausedSites", "displaySettings", "taxonFilter", "matchingSettings", "autoOpenPdf", FOLLOW_SETTING, BASINMAP_ENABLED_KEY, BASINMAP_TARGET_KEY]);
  if (revision !== statusRevision) return;
  renderSettings(stored);
  if (!origin || !tab?.id) return;
  try {
    const result = await chrome.tabs.sendMessage(tab.id, {type: "get-page"});
    if (revision !== statusRevision || result?.version !== 5) return;
    const status=$("site-status");
    let label=globalThis.fthI18n?.originalText(status)??status.textContent;
    if (result.state === "ready") {
      // Count matches, not visible badges (underline style hides badges).
      const matches = Array.isArray(result.hits) ? result.hits.length : result.badgeCount;
      label += " · " + matches + (matches === 1 ? " match" : " matches");
      if (result.underlinedCount) label += " · " + result.underlinedCount + " underlined";
      if (result.suppressedBadgeCount) label += " · " + result.suppressedBadgeCount + " in summary only";
      if (result.missingBadgeCount) label += " (" + result.missingBadgeCount + " missing)";
    } else if (result.state === "scanning") label += " · Scanning…";
    else if (result.state === "error") label += " · Scan failed";
    status.textContent=label;
    await renderPopupBasinMap(result, revision);
  } catch {}
}

async function renderPopupBasinMap(result, revision) {
  const box = $("popup-basinmap-summary");
  if (!box || embedded) return;
  if (!isBasinMapFeatureAvailable() || result?.state !== "ready" || !Array.isArray(result.hits)) {
    box.replaceChildren();
    box.hidden = true;
    return;
  }
  const byCol = new Map();
  for (const hit of result.hits) {
    if (!hit || hit.uncertain || hit.ids?.length !== 1) continue;
    const rec = result.records?.[hit.ids[0]];
    if (!rec || rec.rank !== "species" || rec.provisional) continue;
    const k = rec.col_id || rec.accepted_name || rec.name;
    if (!k) continue;
    if (!byCol.has(k)) byCol.set(k, rec);
  }
  if (!byCol.size) {
    box.replaceChildren();
    box.hidden = true;
    return;
  }
  const bmState = await loadBasinMapState(chrome).catch(() => null);
  if (revision !== statusRevision || !bmState?.enabled || !bmState.doc) {
    box.replaceChildren();
    box.hidden = true;
    return;
  }
  const coveredKeys = [];
  let threatCount = 0;
  let invCount = 0;
  for (const [, rec] of byCol) {
    const info = lookupBasinMapSpecies(bmState.doc, rec);
    if (!info) continue;
    coveredKeys.push(info.key);
    const iucn = rec.iucn_category || info.iucn;
    if (iucn === "CR" || iucn === "EN" || iucn === "VU") threatCount++;
    if (info.invasiveWatch) invCount++;
  }
  const multi = buildMultiSpeciesMapUrl(bmState.doc, coveredKeys);
  if (!multi) {
    box.replaceChildren();
    box.hidden = true;
    return;
  }
  const t = (key, vars) => {
    let out = globalThis.fthI18n?.t?.(key) ?? key;
    if (vars) for (const [k, v] of Object.entries(vars)) out = out.replace(`{${k}}`, String(v));
    return out;
  };
  const parts = [t("{n} on BasinMap", { n: multi.totalCovered })];
  if (threatCount > 0) parts.push(t("{n} threatened", { n: threatCount }));
  if (invCount > 0) parts.push(t("{n} invasive", { n: invCount }));

  const text = document.createElement("span");
  text.className = "popup-basinmap-text";
  text.dataset.noI18n = "";
  text.textContent = parts.join(" · ");

  const mapLabel = multi.groups?.length > 1 && multi.datasetId !== "all_fishes"
    ? t("Map {n} ({map}) ↗", { n: multi.count, map: multi.datasetShortTitle || multi.datasetId })
    : (multi.count === 1 ? t("Map on BasinMap ↗") : t("Map {n} on BasinMap ↗", { n: multi.count }));
  const mapAll = document.createElement("a");
  mapAll.className = "taxon-reference basinmap-map-all";
  mapAll.href = multi.url;
  mapAll.target = "_blank";
  mapAll.rel = "noopener noreferrer";
  mapAll.textContent = mapLabel;
  if (multi.count > 1 || multi.groups?.length > 1) mapAll.dataset.noI18n = "";
  if (multi.groups?.length > 1) {
    mapAll.title = (multi.datasetTitle || multi.datasetId) + " — " + t("Plot covered species together on basinmap.org");
  } else {
    mapAll.title = multi.totalCovered > multi.count
      ? t("Opens first {n} covered species on BasinMap", { n: multi.count })
      : t("Plot covered species together on basinmap.org");
  }

  const els = [text, mapAll];
  if (multi.keys.length >= 2) {
    const cmpUrl = buildComparePageUrl(multi.keys, bmState.doc);
    if (cmpUrl) {
      const cmp = document.createElement("a");
      cmp.className = "taxon-reference basinmap-compare";
      cmp.href = cmpUrl;
      cmp.target = "_blank";
      cmp.rel = "noopener noreferrer";
      cmp.dataset.noI18n = "";
      cmp.textContent = t("Compare {n} ↗", { n: Math.min(multi.keys.length, 3) });
      cmp.title = t("Compare up to 3 covered species side by side on BasinMap");
      els.push(cmp);
    }
  }
  box.replaceChildren(...els);
  box.hidden = false;
}

async function setOption(message) {
  const result = await chrome.runtime.sendMessage(message);
  if (result?.error) throw new Error(result.error);
}

// Highlight new pages. Chrome's permission prompt must start inside the click.
for (const button of document.querySelectorAll("[data-new-pages]")) button.addEventListener("click", async () => {
  const want = button.dataset.newPages;
  const buttons = [...document.querySelectorAll("[data-new-pages]")];
  buttons.forEach(b => b.disabled = true);changingGlobal = true;
  try {
    if (want === "all") {
      const preparation = setOption({type: "prepare-global-auto", tabId: tab?.id});
      const permission = chrome.permissions.request({origins: broadOrigins});
      await preparation;
      if (!(await permission)) { await setOption({type: "cancel-global-auto"}); throw new Error("Access to all websites was declined."); }
      await setOption({type: "set-global-auto", enabled: true, tabId: tab?.id});
      await chrome.storage.local.set({[FOLLOW_SETTING]: false});
      notice("Every page is highlighted.");
    } else if (want === "follow") {
      const permission = chrome.permissions.request({origins: BROAD_ORIGINS});
      if (!(await permission)) throw new Error("Chrome access to all sites is needed to keep highlighting as you browse.");
      await setOption({type: "set-global-auto", enabled: false, tabId: tab?.id});
      await chrome.storage.local.set({[FOLLOW_SETTING]: true});
      notice("Pages you open from a highlighted page stay highlighted.");
    } else {
      await setOption({type: "set-global-auto", enabled: false, tabId: tab?.id});
      await chrome.storage.local.set({[FOLLOW_SETTING]: false});
      notice("New pages are not highlighted automatically.");
    }
  } catch (error) { notice(error.message, true); }
  finally { changingGlobal = false; buttons.forEach(b => b.disabled = false); await settings(); }
});

$("global-auto").addEventListener("change", async () => {
  const enabled = $("global-auto").checked;
  $("global-auto").disabled = true;
  changingGlobal = true;
  try {
    if (enabled) {
      // The permission dialog can take focus and close this popup. Persist
      // the intent first; the worker also finishes it on permissions.onAdded.
      const preparation = setOption({type: "prepare-global-auto", tabId: tab?.id});
      const permission = chrome.permissions.request({origins: broadOrigins});
      await preparation;
      if (!(await permission)) {
        await setOption({type: "cancel-global-auto"});
        throw new Error("Access to all websites was declined.");
      }
    }
    await setOption({type: "set-global-auto", enabled, tabId: tab?.id});
    notice(enabled ? "Automatic scanning is on for all websites." : "Automatic scanning on all websites is off.");
  } catch (error) { notice(error.message, true); }
  finally { changingGlobal = false; await settings(); $("global-auto").disabled = false; }
});

$("site-toggle").addEventListener("click", async () => {
  $("site-toggle").disabled = true;
  try {
    if (current.autoAll) {
      const paused = !current.pausedSites.includes(origin);
      await setOption({type: "set-paused", origin, paused, tabId: tab.id});
      notice(paused ? "Automatic scanning paused on this site." : "Automatic scanning resumed.");
    } else {
      const enabled = !current.autoSites.includes(origin) || current.pausedSites.includes(origin);
      if (enabled && !(await chrome.permissions.request({origins: [origin]}))) throw new Error("Site access was declined.");
      await setOption({type: "set-auto", origin, enabled, tabId: tab.id});
      notice(enabled ? "Automatic scanning enabled on this site." : "Automatic scanning disabled on this site.");
    }
  } catch (error) { notice(error.message, true); }
  finally { await settings(); $("site-toggle").disabled = !origin; }
});

for (const button of document.querySelectorAll(".segments[data-setting] button")) {
  button.addEventListener("click", () => {
    display = {...display, [button.parentElement.dataset.setting]: button.dataset.value};
    for (const sibling of button.parentElement.children) sibling.setAttribute("aria-pressed", String(sibling === button));
    chrome.storage.local.set({displaySettings: display}).catch(error => notice(error.message, true));
  });
}

$("scan").addEventListener("click", () => {
  const work = chrome.runtime.sendMessage({type: "start-page", tabId: tab.id});
  revealPanel();
  work.then(result => notice(result?.error || ((result?.pdfOpened||result?.pdfNeedsAccess)?"Native PDF · open viewer for links":"Scanning…"), Boolean(result?.error)))
    .catch(error => notice(error.message, true));
});
$("summary").addEventListener("click", revealPanel);
$("open-panel").addEventListener("click", revealPanel);
$("clear").addEventListener("click", () => {
  chrome.tabs.sendMessage(tab.id, {type: "clear-page"})
    .then(() => notice("Badges cleared."))
    .catch(() => notice("There are no badges on this page."));
});

for(const [id,key] of [["match-quotes","quotes"],["match-context","context"],["match-common-names","commonNames"]]) {
  $(id)?.addEventListener("change",async()=>{
    const stored=await chrome.storage.local.get("matchingSettings");
    await chrome.storage.local.set({matchingSettings:{...normalizeMatching(stored.matchingSettings),[key]:$(id).checked}});
  });
}
$("match-context")&&null;
if (isBasinMapFeatureAvailable()) {
  $("controls-basinmap-enabled")?.addEventListener("change", () => {
    void chrome.storage.local.set({ [BASINMAP_ENABLED_KEY]: $("controls-basinmap-enabled").checked }).catch(() => {});
  });
  for (const btn of document.querySelectorAll("#controls-basinmap-target button[data-bm-target]")) {
    btn.addEventListener("click", () => {
      const target = normalizeBasinMapTarget(btn.dataset.bmTarget);
      setActiveBasinMapTarget(target);
      void chrome.storage.local.set({ [BASINMAP_TARGET_KEY]: target }).catch(() => {});
    });
  }
}
$("auto-underline").addEventListener("change",()=>{display={...display,autoUnderline:$("auto-underline").checked};chrome.storage.local.set({displaySettings:display}).catch(e=>notice(e.message,true));});
$("auto-open-pdf").addEventListener("change",()=>chrome.storage.local.set({autoOpenPdf:$("auto-open-pdf").checked}).catch(e=>notice(e.message,true)));

const exportTools=createExportTools({allowSelection:true,selectionAvailable:Boolean(origin&&!currentPdf),
  load:async(source,options)=>{
    if(source==="selection"||source==="selectionTable"){
      if(!origin||currentPdf)throw new Error("Select text on a readable webpage, or use the PDF matches panel.");
      const response=await chrome.runtime.sendMessage({type:"capture-export-selection",tabId:tab.id,source:source==="selectionTable"?"table":"selection",options});
      if(response?.error)throw new Error(response.error);
      return response.payload;
    }
    if(currentPdf||url?.protocol==="chrome-extension:")throw new Error("Use Export tools in the PDF viewer's matches panel.");
    const result=await chrome.tabs.sendMessage(tab.id,{type:"get-page"}).catch(()=>null);
    if(result?.state!=="ready")throw new Error("Scan this page first, then export the matches.");
    const stored=await chrome.storage.local.get("taxonFilter");
    const filter=normalizeFilter(stored.taxonFilter);
    return researchExport.table(result.hits.filter(hit=>isVisibleHit(hit,filter,result.records)),result.records,options);
  }});
exportTools.classList.add("popup-only");
document.querySelector("main").append(exportTools);

const pdfAccess=createPdfAccessState(chrome);
if(currentPdf)void pdfAccess.check(currentPdf);
async function openPdf(web) {
  const target=chrome.runtime.getURL("pdf.html");
  if(!web||!currentPdf) {
    await chrome.tabs.create({url:target+(web?"?open=url":"")});
    return;
  }
  $("pdf").disabled=true;
  try{
    await openKnownPdfFromClick(chrome,pdfAccess,tab.id,currentPdf);
  }catch(error){notice(error.message,true);}
  finally{$("pdf").disabled=false;}
}
$("pdf").addEventListener("click",()=>openPdf(true));
$("local-pdf").addEventListener("click",()=>openPdf(false));
chrome.storage.onChanged.addListener((changes, area) => {if (area === "local"&&Object.keys(changes).some(k=>k!=="uiLanguage")) settings().catch(() => {});});
chrome.runtime.onMessage.addListener(message => {
  if (message.type === "page-changed" && message.tabId === tab?.id) {settings().catch(() => {});void lookup.refreshContext();}
  if (message.type === "lookup-pdf-updated" && message.tabId === tab?.id) void lookup.refreshContext();
});
await settings();

const provenance=mountProvenanceFooter(document.querySelector("footer"));
window.addEventListener("pagehide",()=>provenance?.dispose(),{once:true});
