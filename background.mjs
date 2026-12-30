import "./src/i18n/i18n.js";
import {webPdfUrl,pdfOrigin,pdfViewerUrl} from "./pdf-navigation.mjs";
import {createMatcher,normalizeFilter,isVisibleHit,inScope} from "./taxonomy.mjs";
import {resolveColResult, colCacheKey} from "./col-links.mjs";
import {TOOLBAR_MODE,applyToolbarMode} from "./toolbar-mode.mjs";
import {createContextMenuRegistry} from "./context-menu-registry.mjs";

import {getPackStore,loadCorePackRelease,PRIMARY_PROVIDER} from "./reference-packs.mjs";
import {buildPackIndex,emptyPackIndex,PACK_CHANGE} from "./pack-schema.mjs";
import {referencePresentation} from "./taxon-external-links.mjs";
import {installRemoteScheduler} from "./pack-remote.mjs";
import {annotateCodes,addStandaloneCodes} from "./code-matcher.mjs";
import {addProviderOnly} from "./aka-only.mjs";
import {createNavigationFollow,FOLLOW_SETTING,BROAD_ORIGINS} from "./navigation-follow.mjs";
import {resumeAuthorizedWebPage} from "./panel-web-resume.mjs";
import {panelAutoScanEnabled} from "./panel-auto-scan.mjs";
import {requestSelection as requestFrameSelection,captureWebResearch} from "./web-capture.mjs";
import {
  BASINMAP_ORIGIN,
  SYNC_INTERVAL_MS,
  DEFAULT_PAUSED_APPLIED_KEY,
  isBasinMapFeatureAvailable,
  isBasinMapSiteUrl,
  applyDefaultPausedSites,
  buildBasinMapSearchUrl,
  loadBasinMapState,
  syncBasinMapSnapshot,
} from "./basinmap-bridge.mjs";

let basinMapRefreshPromise;
async function getBasinMapStateForMessage() {
  const state = await loadBasinMapState(chrome);
  if (state.enabled && state.syncEnabled && !basinMapRefreshPromise) {
    const parsedSync = Date.parse(state.syncedAt || "") || 0;
    const latestMark = Math.max(Number(state.lastAttempt) || 0, parsedSync);
    if (Date.now() - latestMark >= SYNC_INTERVAL_MS) {
      basinMapRefreshPromise = syncBasinMapSnapshot(chrome)
        .catch(() => null)
        .finally(() => { basinMapRefreshPromise = undefined; });
    }
  }
  return {
    available: state.available,
    enabled: state.enabled,
    target: state.target,
    siteOrigin: state.siteOrigin,
    doc: state.doc,
    syncedAt: state.syncedAt,
    source: state.source,
  };
}

let packPromise,packRevisionSeen;
async function workerPackIndex(){
  // Pages and the PDF reader rescan as soon as a pack setting changes; their
  // request can arrive before this worker's own change listener runs, so
  // compare the stored revision on every call.
  try{const rev=(await chrome.storage.local.get(PACK_CHANGE))[PACK_CHANGE];if(rev!==packRevisionSeen){packRevisionSeen=rev;packPromise=undefined;}}catch{}
  if(!packPromise){
    packPromise=(async()=>{
      const store=getPackStore();
      if(!store.available||!(await store.list()).some(m=>m.enabled))return emptyPackIndex();
      const release=await loadCorePackRelease(),packs=await store.active(release);
      const pref=(await chrome.storage.local.get(PRIMARY_PROVIDER))[PRIMARY_PROVIDER];
      return buildPackIndex(packs,release,pref);
    })().catch(()=>emptyPackIndex());
  }
  const pending=packPromise,index=await pending;
  return pending===packPromise?index:workerPackIndex();
}
// Exact species name -> {id, record} for codes; cached per name.
const speciesNames=new Map();
function resolveSpeciesName(matcher,name){
  if(speciesNames.has(name))return speciesNames.get(name);
  const r=matcher.scanBlocks([name],{context:false,quotes:false}),h=r.results[0]?.[0];
  const value=h&&!h.uncertain&&h.start===0&&h.end===name.length&&h.ids.length===1&&r.records[h.ids[0]]?.rank==="species"?{id:h.ids[0],record:r.records[h.ids[0]]}:null;
  speciesNames.set(name,value);return value;
}
async function decorateMatches(result,blocks){
  const index=await workerPackIndex();
  // Codes are read against the undecorated core records (CoL ids).
  if(Array.isArray(blocks)&&index.hasSpeciesCodes?.()){
    annotateCodes(blocks,result.results,result.records,index);
    const matcher=await getMatcher();
    addStandaloneCodes(blocks,result.results,result.records,index,name=>resolveSpeciesName(matcher,name));
  }
  if(index.packs.length)result.records=Object.fromEntries(Object.entries(result.records).map(([id,r])=>[id,index.decorate(r)]));
  // Exact names of pack records not in this CoL edition (after decoration,
  // which only links CoL records).
  if(Array.isArray(blocks)&&index.packs.length)addProviderOnly(blocks,result.results,result.records,index);
  return result;
}
async function updatePackIcon(clear=false){
  if(!chrome.action?.setIcon)return;
  const index=await workerPackIndex(),active=index.packs.length>0;
  const path=Object.fromEntries([16,32,48,128].map(size=>[size,"icons/"+(active?"active":"")+size+".png"]));
  await chrome.action.setIcon({path});
  await chrome.action.setTitle?.({title:active?"Fish Taxonomy Highlighter · "+index.packs.map(p=>p.title).join(", "):"Fish Taxonomy Highlighter"});
  if(clear){
    await chrome.action.setBadgeText?.({text:""});
    for(const tab of await chrome.tabs.query({}))if(tab.id!=null)await chrome.action.setBadgeText?.({tabId:tab.id,text:""}).catch(()=>{});
  }
}
const refreshIcon=clear=>void updatePackIcon(clear).catch(error=>console.warn("Pack icon:",error.message));
chrome.runtime.onInstalled.addListener(()=>refreshIcon(true));
chrome.runtime.onStartup.addListener(()=>refreshIcon(true));
chrome.storage.onChanged?.addListener((changes,area)=>{
  if(area==="local"&&(changes[PACK_CHANGE]||changes[PRIMARY_PROVIDER])){
    packPromise=undefined;refreshIcon(false);
  }
});
refreshIcon(false);
let matcherPromise;
function getMatcher() {
  if (!matcherPromise) matcherPromise = Promise.all([
    fetch(chrome.runtime.getURL("data/fish.json")).then(response => {
      if (!response.ok) throw new Error("Unable to load the local taxonomy index");
      return response.json();
    }),
    fetch(chrome.runtime.getURL("data/vernacular.json")).then(r => (r.ok ? r.json() : null)).catch(() => null),
    fetch(chrome.runtime.getURL("data/aquarium-aliases.json")).then(r => (r.ok ? r.json() : null)).catch(() => null),
    fetch(chrome.runtime.getURL("data/water-ranges.json")).then(r => (r.ok ? r.json() : null)).catch(() => null),
  ]).then(([source, vernaculars, aquariumAliases, waterRanges]) => createMatcher(source, { vernaculars, aquariumAliases, waterRanges })).then(async matcher => {
      // Restore verified IDs without new requests; never override the release.
      const cached = await chrome.storage.local.get(null);
      for (const [key, value] of Object.entries(cached)) {
        const match = /^colResolved:[^:]+:(\d+):/.exec(key);
        if (!match || !value || Date.now() - value.time >= 30 * 86400000 ||
            typeof value.time !== "number" || typeof value.id !== "string") continue;
        const id = Number(match[1]);
        const record = matcher.getRecord(id);
        if (record && colCacheKey(record) === key) matcher.setResolvedColId(id, value.id);
      }
      return matcher;
    }).catch(error => {
      matcherPromise = undefined;
      throw error;
    });
  return matcherPromise;
}

const registrationId = "fish-taxonomy-auto";
let settingsQueue = Promise.resolve();

const broadOrigins = ["http://*/*", "https://*/*"];
const settingKeys = ["autoSites", "autoAll", "pausedSites", DEFAULT_PAUSED_APPLIED_KEY];

async function autoSettings() {
  const value = await chrome.storage.local.get(settingKeys);
  const autoSites = Array.isArray(value.autoSites) ? value.autoSites.filter(supportedOrigin) : [];
  const applied = applyDefaultPausedSites(
    { ...value, autoSites },
    supportedOrigin
  );
  if (applied.seeded) {
    await chrome.storage.local.set({
      pausedSites: applied.pausedSites,
      [DEFAULT_PAUSED_APPLIED_KEY]: applied.applied,
    }).catch(() => {});
  }
  return {
    autoAll: value.autoAll === true,
    autoSites,
    pausedSites: applied.pausedSites,
  };
}

function supportedOrigin(value) {
  return typeof value === "string" && /^https?:\/\/[a-zA-Z0-9.\-\[\]:]+\/\*$/.test(value);
}

function pageOrigin(url) {
  try {
    const parsed = new URL(url);
    return ["http:", "https:"].includes(parsed.protocol) ? parsed.protocol + "//" + parsed.hostname + "/*" : "";
  } catch { return ""; }
}

function shouldAuto(settings, origin) {
  return Boolean(origin && !settings.pausedSites.includes(origin) &&
    (settings.autoAll || settings.autoSites.includes(origin)));
}

async function register(settings) {
  const matches = settings.autoAll ? broadOrigins : settings.autoSites;
  const excludeMatches = settings.pausedSites;
  const existing = await chrome.scripting.getRegisteredContentScripts({ids: [registrationId]});
  if (!matches.length) {
    if (existing.length) await chrome.scripting.unregisterContentScripts({ids: [registrationId]});
    return;
  }
  const script = {id: registrationId, matches, excludeMatches, js: ["src/i18n/i18n.js", "build-config.js", "reference-links.js", "basinmap-bridge.js", "preview.js", "page.js"], css: ["page.css"],
    runAt: "document_idle", persistAcrossSessions: true};
  if (existing.length) await chrome.scripting.updateContentScripts([script]);
  else await chrome.scripting.registerContentScripts([script]);
}

async function reconcile() {
  const settings = await autoSettings();
  if (settings.autoAll && !(await chrome.permissions.contains({origins: broadOrigins}))) settings.autoAll = false;
  const allowed = [];
  for (const origin of settings.autoSites) {
    if (await chrome.permissions.contains({origins: [origin]})) allowed.push(origin);
  }
  settings.autoSites = allowed;
  await register(settings);
  await chrome.storage.local.set(settings);
}

function queue(work) {
  const next = settingsQueue.then(work);
  settingsQueue = next.catch(error => console.error("Settings:", error));
  return next;
}

// Default to the persistent side panel. Reconcile on every worker startup,
// installation, and explicit preference change (including older installs).
let toolbarQueue=Promise.resolve();
function syncToolbar(){
  toolbarQueue=toolbarQueue.catch(()=>{}).then(async()=>{
    const saved=await chrome.storage.local.get(TOOLBAR_MODE);
    await applyToolbarMode(chrome,saved[TOOLBAR_MODE]);
  });
  toolbarQueue.catch(error=>console.warn("Toolbar:",error.message));
}
if(chrome.sidePanel?.setPanelBehavior&&chrome.action?.setPopup){
  syncToolbar();
  chrome.runtime.onInstalled.addListener(syncToolbar);
  chrome.runtime.onStartup.addListener(syncToolbar);
  chrome.storage.onChanged.addListener((changes,area)=>{
    if(area==="local"&&changes[TOOLBAR_MODE])syncToolbar();
  });
}
const hiddenPanelTabs = new Set();
const manuallyOpenedPanelTabs = new Set();

async function openBasinMapTab(url) {
  if (!isBasinMapSiteUrl(url)) return { ok: false };
  const created = await chrome.tabs.create({ url });
  if (created?.id != null) {
    hiddenPanelTabs.add(created.id);
    if (chrome.sidePanel?.setOptions) {
      await chrome.sidePanel.setOptions({ tabId: created.id, enabled: false }).catch(() => {});
    }
    chrome.runtime.sendMessage({ type: "fth-close-panel-for-basinmap", tabId: created.id }).catch(() => {});
  }
  return { ok: true, tabId: created?.id };
}

function syncBasinMapSidePanel(tab) {
  if (!chrome.sidePanel?.setOptions || !Number.isInteger(tab?.id)) return;
  const url = tab.url;
  if (!url) return;
  if (isBasinMapSiteUrl(url)) {
    if (!manuallyOpenedPanelTabs.has(tab.id)) {
      if (!hiddenPanelTabs.has(tab.id)) {
        hiddenPanelTabs.add(tab.id);
        void chrome.sidePanel.setOptions({ tabId: tab.id, enabled: false }).catch(() => {});
      }
      if (tab.active) {
        chrome.runtime.sendMessage({ type: "fth-close-panel-for-basinmap", tabId: tab.id }).catch(() => {});
      }
    }
    return;
  }
  manuallyOpenedPanelTabs.delete(tab.id);
  if (hiddenPanelTabs.delete(tab.id)) {
    void chrome.sidePanel.setOptions({ tabId: tab.id, path: "panel.html", enabled: true }).catch(() => {});
  }
}

function syncOpenTabsSidePanel() {
  void chrome.tabs?.query?.({})?.then?.(tabs => tabs.forEach(syncBasinMapSidePanel))?.catch?.(() => {});
}
syncOpenTabsSidePanel();
chrome.runtime.onInstalled.addListener(syncOpenTabsSidePanel);
chrome.runtime.onStartup.addListener(syncOpenTabsSidePanel);

chrome.action?.onClicked?.addListener(tab=>{
  if(!tab?.id)return;
  const reopenTab = hiddenPanelTabs.delete(tab.id) || isBasinMapSiteUrl(tab.url);
  if (isBasinMapSiteUrl(tab.url)) manuallyOpenedPanelTabs.add(tab.id);
  if (reopenTab) {
    void chrome.sidePanel?.setOptions?.({tabId:tab.id,path:"panel.html",enabled:true})?.catch?.(()=>{});
  }
  // Open synchronously inside the action click so Chrome preserves the activeTab grant.
  const opened=chrome.sidePanel?.open?.(reopenTab||tab.windowId==null?{tabId:tab.id}:{windowId:tab.windowId});
  if(opened?.catch)opened.catch(error=>console.warn("Panel open:",error.message));
  chrome.runtime.sendMessage({type:"page-access-granted",tabId:tab.id}).catch(()=>{});
});

const exportMenus={
  "fth-lookup-selection":{title:"Look up selected fish name",lookup:true},
  ...(isBasinMapFeatureAvailable()?{"fth-search-basinmap":{title:"Search selected name on BasinMap",basinmap:true}}:{}),
  "fth-copy-rich":{title:"Copy linked selection — Rich text",format:"rich",source:"selection"},
  "fth-copy-html":{title:"Copy linked selection — Clean HTML",format:"html",source:"selection"},
  "fth-copy-markdown":{title:"Copy linked selection — Markdown",format:"markdown",source:"selection"},
  "fth-copy-species-markdown":{title:"Copy species table — Markdown",format:"markdown",source:"table"}
};
const menuRegistry=createContextMenuRegistry(chrome,exportMenus,broadOrigins,globalThis.fthI18n);
chrome.runtime.onInstalled.addListener(()=>menuRegistry.install().catch(console.error));
chrome.storage.onChanged?.addListener((changes,area)=>{
  if(area!=="local"||!changes.uiLanguage||!chrome.contextMenus)return;
  menuRegistry.languageChanged(changes.uiLanguage.newValue).catch(console.error);
});
const requestSelection=(tabId,frameId,message)=>requestFrameSelection(chrome,tabId,frameId,message);
if(chrome.contextMenus)chrome.contextMenus.onClicked.addListener((info,tab)=>{
  const menu=exportMenus[info.menuItemId];
  if(!menu||!tab?.id)return;
  if(menu.lookup){
    const value=String(info.selectionText||"").trim().replace(/\s+/g," ");
    if(!value||value.length>180)return;
    // Must call open directly inside the Chrome context-menu gesture.
    const opened=chrome.sidePanel.open(tab.windowId==null?{tabId:tab.id}:{windowId:tab.windowId});
    void chrome.storage.session.set({["fth-selection-lookup:"+tab.id]:{value,at:Date.now()}}).catch(console.warn);
    opened.catch(console.warn);return;
  }
  if(menu.basinmap){
    const value=String(info.selectionText||"").trim().replace(/\s+/g," ");
    if(!value||value.length>180)return;
    Promise.all([getMatcher(),loadBasinMapState(chrome)])
      .then(([matcher,bmState])=>{
        const scan=matcher.scanBlocks([value],{context:false,quotes:false});
        const firstHit=scan.results?.[0]?.[0];
        const rec=firstHit&&!firstHit.uncertain&&firstHit.ids?.length===1?scan.records?.[firstHit.ids[0]]:null;
        const targetUrl=buildBasinMapSearchUrl(bmState?.doc,value,rec);
        if(targetUrl)return openBasinMapTab(targetUrl);
      })
      .catch(error=>console.warn("BasinMap search:",error?.message||error));
    return;
  }
  chrome.storage.local.get("exportSettings").then(stored=>requestSelection(tab.id,info.frameId||0,
    {source:menu.source,format:menu.format,copy:true,options:stored.exportSettings,selectionText:info.selectionText}))
    .catch(error=>console.warn("Selection export:",error.message));
});

chrome.runtime.onInstalled.addListener(() => queue(reconcile));
chrome.runtime.onStartup.addListener(() => queue(reconcile));
chrome.permissions.onRemoved.addListener(() => queue(reconcile));
chrome.permissions.onAdded.addListener(() => queue(async()=>{try{await finishPendingGlobal();}finally{await finishPendingPdf();}}));


const startingPages=new Map(),panelStops=new Map();
async function startPage(tabId, mode, onlyIfMissing = false) {
  const existing=startingPages.get(tabId);
  if(existing){
    if(onlyIfMissing)return existing;
    await existing.catch(()=>{});
    // Explicit requests that overlap a startup should still be honored.
    return startPage(tabId,mode,onlyIfMissing);
  }
  const work=injectAndScanPage(tabId,mode,onlyIfMissing);
  startingPages.set(tabId,work);
  try{return await work;}
  finally{if(startingPages.get(tabId)===work)startingPages.delete(tabId);}
}
async function injectAndScanPage(tabId, mode, onlyIfMissing = false) {
  let status;
  try { status = await chrome.tabs.sendMessage(tabId, {type: "get-page"}); } catch {}
  if (!status || status.version !== 5) {
    if (status) await chrome.tabs.sendMessage(tabId, {type: "clear-page"}).catch(() => {});
    await chrome.scripting.insertCSS({target: {tabId}, files: ["page.css"]});
    await chrome.scripting.executeScript({target: {tabId}, files: ["src/i18n/i18n.js", "build-config.js", "reference-links.js", "basinmap-bridge.js", "preview.js", "page.js"]});
  } else if (onlyIfMissing && !(status.state === "ready" && status.missingBadgeCount > 0)) return {ok: true};
  return chrome.tabs.sendMessage(tabId, {type: "scan-page", mode});
}

// A manual scan is also the recovery path from a panel whose tab URL was
// withheld. Before any injection, inspect the authorized current tab. Open
// recognized PDFs in the reader; the reader checks existing host permission
// and, if missing, presents its existing explicit Open consent action.
async function startManualPage({tabId,expectedPdf}) {
  if(!Number.isInteger(tabId)||tabId<=0)throw new Error("Scan unavailable.");
  const tab=await chrome.tabs.get(tabId);
  if(tab.active===false)throw new Error("Scan unavailable.");
  const pdf=webPdfUrl(tab.url);
  if(expectedPdf&&(!pdf||pdf!==webPdfUrl(expectedPdf)))
    throw new Error("The active PDF changed; open it again.");
  if(pdf){
    // A recovered scan is asynchronous: it cannot lawfully request host
    // permission here. Stay on the source tab if consent is still needed,
    // so the panel's Open this PDF click can request it and then launch.
    if(!await chrome.permissions.contains({origins:[pdfOrigin(pdf)]}))
      return {ok:true,pdfNeedsAccess:true};
    const current=await chrome.tabs.get(tabId);
    if(current.active===false||webPdfUrl(current.url)!==pdf)
      throw new Error("The active PDF changed; open it again.");
    await chrome.tabs.create({url:pdfViewerUrl(chrome.runtime.getURL("pdf.html"),pdf)});
    return {ok:true,pdfOpened:true};
  }
  if(tab.url&&!/^https?:\/\//i.test(tab.url))throw new Error("Scan unavailable.");
  return startPage(tabId,"manual");
}

// Highlighting follows the user's navigation (see navigation-follow.mjs).
// Pages already covered by automatic highlighting, paused sites and web PDFs
// (handled by the PDF opener) are left to those features.
const follow=createNavigationFollow({api:chrome,startPage:tabId=>startPage(tabId,"manual",true),
  skip:async tab=>{const settings=await autoSettings(),origin=pageOrigin(tab.url);
    return Boolean(webPdfUrl(tab.url)||settings.pausedSites.includes(origin)||shouldAuto(settings,origin));}});

async function setAuto({origin, enabled, tabId}) {
  if (!supportedOrigin(origin)) throw new Error("Automatic scanning requires a website");
  const settings = await autoSettings();
  if (enabled) {
    if (!(await chrome.permissions.contains({origins: [origin]}))) throw new Error("Chrome site access was not granted");
    settings.autoSites = [...new Set([...settings.autoSites, origin])];
    settings.pausedSites = settings.pausedSites.filter(site => site !== origin);
  } else {
    settings.autoSites = settings.autoSites.filter(site => site !== origin);
  }
  await register(settings);
  await chrome.storage.local.set(settings);
  if (enabled && tabId) {const tab=await chrome.tabs.get(tabId);if(webPdfUrl(tab.url))await maybeAutoOpenPdf(tabId,tab.url);else await startPage(tabId,"auto");}
  return {ok: true};
}

const pendingKey = "globalAutoPermissionPending";

async function prepareGlobalAuto({tabId}) {
  await chrome.storage.local.set({[pendingKey]: {tabId, time: Date.now()}});
  await finishPendingGlobal();
  return {ok: true};
}

async function finishPendingGlobal() {
  const pending = (await chrome.storage.local.get(pendingKey))[pendingKey];
  if (!pending) return;
  if (Date.now() - pending.time > 5 * 60 * 1000) {
    await chrome.storage.local.remove(pendingKey);
    return;
  }
  if (await chrome.permissions.contains({origins: broadOrigins})) {
    await setGlobalAuto({enabled: true, tabId: pending.tabId});
  }
}

async function setGlobalAuto({enabled, tabId}) {
  const settings = await autoSettings();
  if (enabled && !(await chrome.permissions.contains({origins: broadOrigins}))) {
    throw new Error("Chrome access to all websites was not granted");
  }
  const next = enabled === true;
  if (settings.autoAll === next) {
    await chrome.storage.local.remove(pendingKey);
    return {ok: true};
  }
  settings.autoAll = next;
  await register(settings);
  await chrome.storage.local.set(settings);
  await chrome.storage.local.remove(pendingKey);
  if (settings.autoAll && tabId) {
    const tab = await chrome.tabs.get(tabId);
    if (shouldAuto(settings, pageOrigin(tab.url))) {
      if(webPdfUrl(tab.url))await maybeAutoOpenPdf(tabId,tab.url);
      else await startPage(tabId, "auto").catch(() => {});
    }
  }
  return {ok: true};
}

async function setPaused({origin, paused, tabId}) {
  if (!supportedOrigin(origin)) throw new Error("A website is required");
  const settings = await autoSettings();
  settings.pausedSites = paused ? [...new Set([...settings.pausedSites, origin])] :
    settings.pausedSites.filter(site => site !== origin);
  await register(settings);
  await chrome.storage.local.set(settings);
  if (!paused && tabId && shouldAuto(settings, origin)) await startPage(tabId, "auto").catch(() => {});
  return {ok: true};
}

const pendingPdfKey="pendingPdfPermission";
async function preparePdfOpen({tabId,url}) {
  const tab=await chrome.tabs.get(tabId);
  const actual=webPdfUrl(tab.url);
  if(!actual||actual!==webPdfUrl(url))throw new Error("The active PDF changed; open it again.");
  await chrome.storage.local.set({[pendingPdfKey]:{tabId,url:actual,time:Date.now()}});
  await finishPendingPdf();
  return {ok:true};
}
async function finishPendingPdf() {
  const pending=(await chrome.storage.local.get(pendingPdfKey))[pendingPdfKey];
  if(!pending)return {ok:true};
  if(Date.now()-pending.time>60000||!webPdfUrl(pending.url)){
    await chrome.storage.local.remove(pendingPdfKey);return {ok:true};
  }
  if(!(await chrome.permissions.contains({origins:[pdfOrigin(pending.url)]})))return {pending:true};
  await chrome.storage.local.remove(pendingPdfKey);
  // Verify the source tab still displays the same document. Never fetch an
  // arbitrary URL supplied by a content script or page.
  const tab=await chrome.tabs.get(pending.tabId).catch(()=>null);
  if(tab&&webPdfUrl(tab.url)===pending.url) await chrome.tabs.create({url:pdfViewerUrl(chrome.runtime.getURL("pdf.html"),pending.url)});
  return {ok:true};
}
const openingPdfTabs=new Set();
async function maybeAutoOpenPdf(tabId, value) {
  const url=webPdfUrl(value);
  if(!url||openingPdfTabs.has(tabId))return;
  const settings=await chrome.storage.local.get(["autoOpenPdf","pausedSites"]);
  if(settings.autoOpenPdf!==true||settings.pausedSites?.includes(pdfOrigin(url)))return;
  if(!(await chrome.permissions.contains({origins:[pdfOrigin(url)]})))return;
  if(openingPdfTabs.has(tabId))return;
  openingPdfTabs.add(tabId);
  try {
    const tab=await chrome.tabs.get(tabId);
    if(webPdfUrl(tab.url)===url)await chrome.tabs.update(tabId,{url:pdfViewerUrl(chrome.runtime.getURL("pdf.html"),url)});
  } finally {openingPdfTabs.delete(tabId);}
}
chrome.tabs.onUpdated.addListener((tabId, info, tab)=>{
  if(info.url||info.status==="complete")maybeAutoOpenPdf(tabId,info.url||tab.url).catch(()=>{});
});

// Dynamic registration handles new navigations. A tab already open when
// global mode is enabled is scanned when the user next activates it.
async function recoverAutomaticPage(tabId){
  return queue(async () => {
    await finishPendingGlobal();
    const settings = await autoSettings();
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    if (!tab) return;
    if(webPdfUrl(tab.url)) {await maybeAutoOpenPdf(tabId,tab.url);return;}
    if (tab.status!=="loading"&&shouldAuto(settings, pageOrigin(tab.url))) await startPage(tabId, "auto", true).catch(() => {});
  });
}
chrome.tabs.onActivated.addListener(({tabId})=>{
  void chrome.tabs.get(tabId).then(syncBasinMapSidePanel).catch(()=>{});
  void recoverAutomaticPage(tabId).catch(()=>{});
});
chrome.tabs.onUpdated.addListener((tabId,info,tab)=>{
  if(info.url||info.status==="loading"||info.status==="complete"){
    syncBasinMapSidePanel({...tab,id:tabId,url:info.url||tab?.url});
  }
  if(info.status==="complete"&&tab.active&&!webPdfUrl(tab.url))void recoverAutomaticPage(tabId).catch(()=>{});
});
chrome.tabs.onRemoved?.addListener(tabId=>{
  hiddenPanelTabs.delete(tabId);
  manuallyOpenedPanelTabs.delete(tabId);
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id) return;
  let task;
  if(message.type==="fth-basinmap-state"){
    task=getBasinMapStateForMessage();
  }else if(message.type==="fth-open-basinmap-tab"){
    if(!isBasinMapSiteUrl(message.url))return;
    task=openBasinMapTab(message.url);
  }else if(message.type==="fth-is-manual-panel-tab"&&!sender.tab){
    task=Promise.resolve({manual:manuallyOpenedPanelTabs.has(message.tabId)});
  }else if(message.type==="fth-localization"){
    const locale=message.locale;
    if(!Object.hasOwn(globalThis.fthI18n.LOCALES,locale))return;
    task=fetch(chrome.runtime.getURL("src/i18n/locales/"+locale+".json")).then(r=>{if(!r.ok)throw Error("Local dictionary unavailable");return r.json();}).then(dictionary=>({dictionary}));
  }else if(message.type==="capture-web-research"&&sender.url?.startsWith(chrome.runtime.getURL("web-export.html"))){
    task=captureWebResearch(chrome,message);
  }else if(message.type==="capture-export-selection"&&!sender.tab){
    task=requestSelection(message.tabId,0,{source:message.source,options:message.options,copy:false});
  }else if(message.type==="match-export-text"){
    if(!Array.isArray(message.blocks)||!message.blocks.every(block=>typeof block==="string")){
      sendResponse({error:"Invalid selection text"});return;
    }
    task=Promise.all([getMatcher(),chrome.storage.local.get(["matchingSettings","taxonFilter","highlightScope"])]).then(async([matcher,settings])=>{
      const result=matcher.scanBlocks(message.blocks,settings.matchingSettings,{},Array.isArray(message.hints)?message.hints:[]);
      const filter=normalizeFilter(settings.taxonFilter);
      // Decorate first: "AKA only" needs the pack references and codes.
      const decorated=await decorateMatches(result,message.blocks);
      return {...decorated,results:decorated.results.map(block=>block.filter(hit=>isVisibleHit(hit,filter,decorated.records)&&inScope(hit,settings.highlightScope,decorated.records)))};
    });
  }else if(message.type==="resolve-ocr-name"&&sender.url?.startsWith(chrome.runtime.getURL("pdf.html"))){
    task=getMatcher().then(matcher=>{
      const name=String(message.name||"").trim();
      const r=matcher.scanBlocks([name],{context:false,quotes:false,pdfMode:"strict"}),h=r.results[0]?.[0];
      if(!h||r.results[0].length!==1||h.start!==0||h.end!==name.length||h.uncertain||r.records[h.ids[0]]?.rank!=="species")throw Error("Enter an unambiguous indexed species name or documented synonym.");
      return decorateMatches({hit:h,records:r.records});
    });
  }else if (message.type === "match-text") {
    if (!Array.isArray(message.blocks) || !message.blocks.every(block => typeof block === "string")) {
      sendResponse({error: "Invalid text batch"});
      return;
    }
    task = getMatcher().then(matcher => matcher.scanBlocks(message.blocks,message.options,message.context || {},Array.isArray(message.hints)?message.hints:[],Array.isArray(message.pdfHyphens)?message.pdfHyphens:[])).then(result=>decorateMatches(result,message.blocks));
  } else if (message.type === "collect-genera") {
    if (!Array.isArray(message.words) || !message.words.every(word => typeof word === "string")) {
      sendResponse({genera: []});
      return;
    }
    task = getMatcher().then(matcher => ({genera: matcher.collectGenera(message.words.slice(0, 4000))}));
  } else if (message.type === "open-col") {
    task = getMatcher().then(async matcher => {
      if (!Number.isInteger(message.id) || message.id < 0) throw new Error("Invalid taxon");
      const record = matcher.getRecord(message.id);
      if (!record) throw new Error("Unknown taxon");
      const result = await resolveColResult(record, chrome.storage.local);
      if (!result.id) return {ok:false, status:result.status};
      const resolved = matcher.setResolvedColId(record.id, result.id);
      await chrome.tabs.create({url: resolved.col});
      return {ok: true, record: resolved, status:result.status};
    });
  } else if (message.type === "filter-groups") {
    if (!["order", "family", "genus", "iucn", "environment"].includes(message.rank)) {
      sendResponse({error: "Invalid taxonomic rank"});
      return;
    }
    task = getMatcher().then(matcher => ({groups: matcher.groupOptions(message.rank)}));
  } else if (message.type==="prepare-pdf-open"&&!sender.tab) {
    task=queue(()=>preparePdfOpen(message));
  } else if(message.type==="finish-pdf-open"&&!sender.tab){
    task=queue(finishPendingPdf);
  } else if(message.type==="cancel-pdf-open"&&!sender.tab){
    task=queue(()=>chrome.storage.local.remove(pendingPdfKey).then(()=>({ok:true})));
  } else if (message.type === "stop-panel-page" && !sender.tab) {
    const id=message.tabId;
    if(!Number.isInteger(id)||id<=0)return;
    panelStops.set(id,(panelStops.get(id)||0)+1);
    task=Promise.resolve(startingPages.get(id)).catch(()=>{}).then(()=>
      chrome.tabs.sendMessage(id,{type:"clear-page"}).catch(()=>{})).then(()=>({ok:true}));
  } else if (message.type === "resume-web-page" && !sender.tab) {
    const epoch=panelStops.get(message.tabId)||0;
    task=resumeAuthorizedWebPage({api:chrome,tabId:message.tabId,expectedUrl:message.expectedUrl,
      previousOrigin:message.previousOrigin,autoSettings,shouldAuto,pageOrigin,startPage,
      cancelled:()=>epoch!==(panelStops.get(message.tabId)||0),
      panelAutoEnabled:()=>sender.url?.split(/[?#]/)[0]===chrome.runtime.getURL("panel.html")?panelAutoScanEnabled(chrome):false,
      followEnabled:async id=>(await chrome.storage.local.get(FOLLOW_SETTING))[FOLLOW_SETTING]===true&&
        await follow.has(id)&&await chrome.permissions.contains({origins:BROAD_ORIGINS})});
  } else if (message.type === "start-page" && !sender.tab) {
    task = startManualPage(message);
  } else if (message.type === "set-auto" && !sender.tab) {
    task = queue(() => setAuto(message));
  } else if (message.type === "prepare-global-auto" && !sender.tab) {
    task = queue(() => prepareGlobalAuto(message));
  } else if (message.type === "cancel-global-auto" && !sender.tab) {
    task = queue(() => chrome.storage.local.remove(pendingKey).then(() => ({ok: true})));
  } else if (message.type === "set-global-auto" && !sender.tab) {
    task = queue(() => setGlobalAuto(message));
  } else if (message.type === "set-paused" && !sender.tab) {
    task = queue(() => setPaused(message));
  } else if (message.type === "page-updated" && sender.tab && sender.frameId === 0) {
    if(typeof message.active==="boolean")void follow.report(sender.tab.id,message.active);
    task = chrome.runtime.sendMessage({type:"page-changed",tabId:sender.tab.id}).catch(()=>{}).then(()=>({ok:true}));
  } else {
    return;
  }
  task.then(sendResponse, error => sendResponse({error: error.message, code: error.code}));
  return true;
});

// Reconcile the optional pack-only alarm independently of page scanning.
installRemoteScheduler(chrome);

// Registered last: the PDF opener above handles web PDFs first.
chrome.tabs.onCreated?.addListener(tab=>void follow.created(tab));
chrome.tabs.onUpdated.addListener((tabId,info,tab)=>void follow.updated(tabId,info,tab));
chrome.tabs.onRemoved?.addListener(tabId=>{panelStops.delete(tabId);void follow.removed(tabId);});
