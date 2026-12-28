import {mountProvenanceFooter} from "./provenance-footer.mjs";
import {createSummary} from "./summary.mjs";
import {webPdfUrl} from "./pdf-navigation.mjs";
import {createPdfAccessState,openKnownPdfFromClick} from "./pdf-permission-flow.mjs";
import {exportHandoffKey,originPattern} from "./web-capture.mjs";
import {createQuickSwitches} from "./quick-switches.mjs";
import {getPackStore,notifyPackChange} from "./reference-packs.mjs";
import {putLocalPdf} from "./local-handoff.mjs";
import {applyPanelView} from "./panel-views.mjs";
import {paintPdfPanel} from "./pdf-panel-bridge.mjs";
import {panelTabKind,canScanPanelTab,paintPanelActions,createPanelScanFlow} from "./panel-scan-flow.mjs";
import {createWebPanelResume} from "./panel-web-resume.mjs";
import {PANEL_AUTO_SCAN,panelAutoScanEnabled,setPanelAutoScanFromClick} from "./panel-auto-scan.mjs";
import {siteHostForUrl,isSiteAutoEnabled,toggleSiteAutoFromClick} from "./panel-site-allow.mjs";
import {normalizeDisplay} from "./taxonomy.mjs";
import {createPanelTour} from "./tour.mjs";
import {createCommandPalette} from "./command-palette.mjs";
import {
  BASINMAP_ENABLED_KEY,
  BASINMAP_TARGET_KEY,
  isBasinMapFeatureAvailable,
  isBasinMapSiteUrl,
  buildMapsCatalogUrl,
  loadBasinMapState,
} from "./basinmap-bridge.mjs";
const WELCOME_DISMISSED="fthWelcomeDismissed";
const WHATS_NEW_DISMISSED="fthWhatsNewDismissedVersion";
const appVersion=chrome.runtime.getManifest?.().version||"1.2.0";
const isTestPanel=new URLSearchParams(location.search).has("testTabId");
const $=id=>document.getElementById(id);
let activeUrl="",view="matches",controlsKey="",activeWindow,readerMode=false;
let activeTab,tabKind="none",documentGeneration=0,activeLoading=false,manualBasinMapTab=null;
let pdfStatusBusy=false,pdfOpening=false,statusText="";
let panelAutoOn=false,panelAutoBusy=false,autoRevision=0;
let siteAutoOn=false,siteAutoBusy=false,siteRevision=0,welcomeDismissed=true,whatsNewDismissedVersion="",currentPageState="idle";
let display=normalizeDisplay();
const pdfAccess=createPdfAccessState(chrome);
const tour=createPanelTour();
const frame=$("panel-control-frame");
function showStatus(message,error=false){
  statusText=message;
  const node=$("panel-status");
  // A missing user grant is an actionable setup state, not a scanner crash.
  const access=message.startsWith("Scan unavailable.")&&message.includes("Click the extension icon");
  node.textContent=access&&!panelAutoOn?"Turn on Auto-scan while sidebar is open for one-time access, or click the fish icon for this tab.":message;
  node.hidden=!message;node.classList.toggle("error",error&&(!access||panelAutoOn));
}
function paintPanelAuto(){
  const row=$("panel-auto-row"),input=$("switch-panel-auto");
  row.hidden=!canScanPanelTab(tabKind);
  row.dataset.enabled=String(panelAutoOn||siteAutoOn);
  row.dataset.compact=String(currentPageState==="ready");
  input.checked=panelAutoOn;input.disabled=panelAutoBusy;
  const host=siteHostForUrl(activeUrl),siteRow=$("panel-site-row"),siteBtn=$("panel-allow-site");
  if(siteRow&&siteBtn){
    siteRow.hidden=panelAutoOn||tabKind!=="web"||!host;
    $("panel-site-host").textContent=host;
    const key=siteAutoOn?"Auto-scanning this site":"Always scan this site";
    siteBtn.textContent=(globalThis.fthI18n?.t?.(key))??key;
    siteBtn.title=host||"";
    siteBtn.setAttribute("aria-pressed",String(siteAutoOn));
    siteBtn.disabled=siteAutoBusy;
  }
  const welcome=$("panel-welcome");
  const showWelcome=!welcomeDismissed&&view==="matches"&&currentPageState!=="ready"&&!panelAutoOn&&!siteAutoOn&&!readerMode&&canScanPanelTab(tabKind);
  if(welcome)welcome.hidden=!showWelcome;
  const whatsNew=$("panel-whats-new");
  if(whatsNew){
    const wnBm=$("wn-basinmap");
    if(wnBm)wnBm.hidden=!isBasinMapFeatureAvailable();
    const wnSum=whatsNew.querySelector(".whats-new-summary");
    if(wnSum){
      const key=isBasinMapFeatureAvailable()
        ?"BasinMap biogeography, inline map previews, citations, and Quick Actions (Ctrl+K)."
        :"Common-name lookup, literature links, BibTeX/RIS & Darwin Core exports, and Quick Actions (Ctrl+K).";
      wnSum.textContent=(globalThis.fthI18n?.t?.(key))??key;
    }
    whatsNew.hidden=whatsNewDismissedVersion===appVersion||showWelcome||currentPageState==="ready"||view!=="matches"||readerMode||!canScanPanelTab(tabKind);
  }
}
async function readSiteAuto(){
  const rev=++siteRevision,url=activeUrl;
  const enabled=await isSiteAutoEnabled(chrome,url);
  if(rev!==siteRevision||url!==activeUrl)return;
  siteAutoOn=enabled;paintPanelAuto();
}
async function readPanelAuto(){
  const rev=++autoRevision;
  const enabled=await panelAutoScanEnabled(chrome);
  if(rev!==autoRevision)return;
  panelAutoOn=enabled;paintPanelAuto();
}
function paintUnderline(){
  const row=$("switch-underline-row"),input=$("switch-underline");
  if(!row||!input)return;
  row.hidden=!canScanPanelTab(tabKind);
  input.checked=display.linkStyle==="underline";
  input.disabled=!canScanPanelTab(tabKind);
}
function paintCommonNames(){
  const row=$("switch-common-row"),input=$("switch-common-names");
  if(!row||!input)return;
  row.hidden=!canScanPanelTab(tabKind);
  input.checked=commonNamesOn;
  input.disabled=!canScanPanelTab(tabKind);
}
async function setCommonNamesSetting(nextCommon){
  const stored=await chrome.storage.local.get("matchingSettings").catch(()=>({}));
  const prev=stored?.matchingSettings||{};
  commonNamesOn=Boolean(nextCommon);
  paintCommonNames();
  await chrome.storage.local.set({matchingSettings:{quotes:prev.quotes!==false,context:prev.context!==false,commonNames:commonNamesOn}}).catch(()=>{});
}
function paintScanButton(scanned){
  const scanBtn=$("panel-scan");
  if(!scanBtn)return;
  scanBtn.classList.toggle("primary",!scanned);
  scanBtn.classList.toggle("secondary",scanned);
  const key=scanned?"Rescan":"Scan this page";
  scanBtn.textContent=(globalThis.fthI18n?.t?.(key))??key;
}
function paintWhatsNewTitle(){
  const titleEl=$("panel-whats-new-title");
  if(!titleEl)return;
  const tpl=(globalThis.fthI18n?.t?.("What's new in v{version}"))??"What's new in v{version}";
  titleEl.textContent=tpl.replace("{version}",appVersion);
  titleEl.dataset.noI18n="";
}
function dismissWhatsNew(){
  whatsNewDismissedVersion=appVersion;
  paintPanelAuto();
  void chrome.storage.local.set({[WHATS_NEW_DISMISSED]:appVersion}).catch(()=>{});
}
globalThis.fthI18n?.onChange?.(()=>{paintScanButton(currentPageState==="ready");paintWhatsNewTitle();});
$("switch-underline")?.addEventListener("change",()=>{
  display={...display,linkStyle:$("switch-underline").checked?"underline":"badge"};
  void chrome.storage.local.set({displaySettings:display}).catch(()=>{});
});
$("switch-common-names")?.addEventListener("change",()=>{
  void setCommonNamesSetting($("switch-common-names").checked);
});
$("panel-allow-site")?.addEventListener("click",async()=>{
  const want=!siteAutoOn,url=activeUrl,tabId=activeTab;
  siteAutoBusy=true;paintPanelAuto();
  try{
    const enabled=await toggleSiteAutoFromClick(chrome,url,tabId,want);
    if(want&&!enabled)showStatus("Website access was not granted.",true);
    else showStatus("");
    await readSiteAuto();
    resetProbe();webResume.invalidate();
    await refresh();
  }catch(error){showStatus(error?.message||"Website access was not granted.",true);await readSiteAuto();}
  finally{siteAutoBusy=false;paintPanelAuto();}
});
$("panel-welcome-dismiss")?.addEventListener("click",()=>{
  welcomeDismissed=true;paintPanelAuto();
  void chrome.storage.local.set({[WELCOME_DISMISSED]:true}).catch(()=>{});
});
$("panel-welcome-tour")?.addEventListener("click",()=>{
  welcomeDismissed=true;paintPanelAuto();
  void chrome.storage.local.set({[WELCOME_DISMISSED]:true}).catch(()=>{});
  tour.start();
});
$("panel-tour-open")?.addEventListener("click",event=>{
  event.currentTarget?.closest?.("details")?.removeAttribute("open");
  tour.start();
});
$("panel-help-tour")?.addEventListener("click",()=>{
  dismissWhatsNew();
  tour.start();
});
$("panel-whats-new-dismiss")?.addEventListener("click",dismissWhatsNew);
$("wn-basinmap")?.addEventListener("click",()=>{
  dismissWhatsNew();
  showView("matches");
  summary.setBasinMapFilter?.("mapped");
});
$("wn-lookup")?.addEventListener("click",()=>{
  dismissWhatsNew();
  showView("lookup");
});
$("wn-export")?.addEventListener("click",()=>{
  dismissWhatsNew();
  showView("matches");
  summary.openExport?.();
});
$("wn-tour")?.addEventListener("click",()=>{
  dismissWhatsNew();
  tour.start();
});
$("switch-panel-auto").addEventListener("change",async()=>{
  const input=$("switch-panel-auto"),want=input.checked;
  panelAutoBusy=true;input.disabled=true;
  try{
    // Consent must be requested in the original click handler.
    const enabled=await setPanelAutoScanFromClick(chrome,want);
    if(want&&!enabled)showStatus("Website access was not granted.",true);
    else if(enabled)showStatus("");
    await readPanelAuto();
    resetProbe();webResume.invalidate();
    await refresh();
    // If this page has an idle scanner (previously Off), explicitly enabling
    // the mode also starts the current page. Never route an unknown/PDF tab.
    if(enabled&&tabKind==="web"&&!activeLoading&&!webResume.busy&&!scanFlow.busy){
      const id=activeTab,generation=documentGeneration;
      const page=await chrome.tabs.sendMessage(id,{type:"get-page"}).catch(()=>null);
      if(id===activeTab&&generation===documentGeneration&&page?.state==="idle")await scanFlow.scan(id);
    }
  }catch(error){showStatus(error?.message||"Website access was not granted.",true);await readPanelAuto();}
  finally{panelAutoBusy=false;paintPanelAuto();}
});
function syncEmbeddedView(){
  if(view!=="matches")frame.contentWindow?.postMessage({type:"fth-panel-view",view},location.origin);
}
frame.addEventListener("load",syncEmbeddedView);
function refreshControls(){
  if(view==="matches")return;
  const key=String(activeTab)+"|"+activeUrl;
  if(key!==controlsKey){
    controlsKey=key;
    frame.src=chrome.runtime.getURL("popup.html")+"?panel=1&view="+view+"&refresh="+Date.now();
  }else syncEmbeddedView();
}
function showView(next){
  view=applyPanelView(document,next,{pdfReader:readerMode,nativePdf:tabKind==="pdf"});
  paintPanelAuto();
  if(view!=="matches")refreshControls();
  else if(readerMode)void refreshPdfTools();
  else void refresh();
}
for(const key of ["matches","lookup","controls"])$("panel-"+key).addEventListener("click",()=>showView(key));
window.addEventListener("message",event=>{
  if(event.origin===location.origin&&event.source===frame.contentWindow&&event.data?.type==="fth-panel-matches")showView("matches");
});
const webResume=createWebPanelResume({
  request:details=>chrome.runtime.sendMessage({type:"resume-web-page",...details}),
  refresh:()=>refresh(),
  onRecovered:()=>showStatus(""),
});
const scanFlow=createPanelScanFlow({
  current:()=>({id:activeTab,kind:tabKind,generation:documentGeneration,url:activeUrl}),
  queryActive:async()=>{
    const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
    return tab?{...tab,kind:panelTabKind(tab,chrome.runtime.getURL("pdf.html"))}:null;
  },
  request:(id,tab)=>chrome.runtime.sendMessage({type:"start-page",tabId:id,
    ...(tab?.kind==="pdf"?{expectedPdf:webPdfUrl(tab.url)}:{})}),
  onStatus:showStatus,
  onBusy:busy=>paintPanelActions(document,tabKind,busy||pdfOpening),
  onRefresh:refresh,
});
$("panel-scan").addEventListener("click",()=>void scanFlow.scan());
const quick=createQuickSwitches({store:getPackStore(),notify:()=>notifyPackChange(),getTab:()=>activeTab,
  startScan:async id=>{showView("matches");return scanFlow.scan(id);},
  cancelScan:()=>{const resuming=webResume.busy;webResume.forget(activeTab);webResume.invalidate();resetProbe();scanFlow.invalidate();showStatus("");
    if(resuming&&Number.isInteger(activeTab))void chrome.runtime.sendMessage({type:"stop-panel-page",tabId:activeTab}).catch(()=>{});},onStatus:showStatus,onScope:value=>summary.setScope?.(value)});
void quick.loadScope().then(()=>quick.refreshCodes());
$("panel-pdf").addEventListener("click",async()=>{
  const id=activeTab,generation=documentGeneration;
  if(id==null)return;
  if(tabKind==="pdf"){
    if(pdfOpening||scanFlow.busy)return;
    scanFlow.invalidate();pdfOpening=true;
    paintPanelActions(document,tabKind,true);
    showStatus("Opening PDF…");
    try{
      // No await before starting the site-specific permission request.
      await openKnownPdfFromClick(chrome,pdfAccess,id,activeUrl);
      if(activeTab===id&&documentGeneration===generation)showStatus("");
    }catch(error){if(activeTab===id&&documentGeneration===generation)showStatus(error.message,true);}
    finally{pdfOpening=false;paintPanelActions(document,tabKind,scanFlow.busy);}
    return;
  }
  if(tabKind!=="unknown")return;
  // Chrome may disclose the URL between the last panel refresh and this
  // click. If it remains unavailable, open the reader's manual URL form
  // instead of guessing the address or requesting broader permissions.
  try{
    const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
    if(tab?.id!==id||activeTab!==id||documentGeneration!==generation)return;
    const kind=panelTabKind(tab,chrome.runtime.getURL("pdf.html"));
    if(kind==="pdf"){await scanFlow.scan(id);return;}
    if(kind!=="unknown"&&kind!=="web"){await refresh();return;}
    scanFlow.invalidate();
    await chrome.tabs.create({url:chrome.runtime.getURL("pdf.html")+"?open=url"});
  }catch(error){if(activeTab===id&&documentGeneration===generation)showStatus(error.message,true);}
});
let revision = 0;
let probeKey="",probeCount=0,probeTimer;
function resetProbe(){
  clearTimeout(probeTimer);probeTimer=undefined;probeKey="";probeCount=0;
}
function probeMissingPage(tab,result){
  if(result||document.hidden||!canScanPanelTab(tabKind)||!Number.isInteger(tab?.id)){
    resetProbe();return;
  }
  const key=JSON.stringify([tab.id,tab.url||"",documentGeneration]);
  if(key!==probeKey){resetProbe();probeKey=key;}
  if(probeTimer||probeCount>=3)return;
  probeTimer=setTimeout(()=>{
    probeTimer=undefined;
    if(probeKey!==key||document.hidden||activeTab!==tab.id)return;
    probeCount++;webResume.invalidate();void refresh();
  },[400,900,1800][probeCount]);
}
let lastHandoff="";
async function selectionHandoff(){
  if(activeTab==null||!chrome.storage.session)return;
  const id=activeTab,key="fth-selection-lookup:"+id;
  const data=(await chrome.storage.session.get(key))[key];
  if(id!==activeTab||!data||Date.now()-data.at>60000)return;
  const identity=id+"|"+data.at;
  if(identity===lastHandoff)return;
  lastHandoff=identity;controlsKey="";
  showView("lookup");
}
chrome.storage.onChanged.addListener((changes,area)=>{
  if(area==="session"&&changes["fth-selection-lookup:"+activeTab]?.newValue)void selectionHandoff();
  if(area==="local"&&changes.displaySettings){display=normalizeDisplay(changes.displaySettings.newValue);paintUnderline();}
  if(area==="local"&&(changes[PANEL_AUTO_SCAN]||changes.autoSites||changes.pausedSites)){
    void Promise.all([readPanelAuto(),readSiteAuto()]).then(()=>{webResume.invalidate();resetProbe();return refresh();});
  }
});
let lastSignature = "";
const summary = createSummary(document.getElementById("summary"), {
  webViews:true,
  // The top quick switches are permanently visible now; no duplicate row.
  footer:document.querySelector("footer"),
  scopeChanged:()=>refreshViewport(),
  exportWeb:async options=>{
    const tabId=activeTab;if(!Number.isInteger(tabId)||tabId<=0)return;
    // Hand the origin to the export page via session storage (not the URL) so
    // it can request host access on a later click if the activeTab grant lapses.
    const origin=originPattern(activeUrl);
    if(origin&&chrome.storage.session)await chrome.storage.session.set({[exportHandoffKey(tabId)]:{origin,at:Date.now()}}).catch(()=>{});
    await chrome.tabs.create({url:chrome.runtime.getURL("web-export.html")+"?tab="+tabId+"&scope="+(options.scope==="visible"?"visible":"page")});
  },
  focus: (id, key) => send({type: "focus", id, key}),
  jump: key => send({type: "jump", key})
});

async function refreshPdfTools(){
  if(!readerMode||view!=="matches"||document.hidden||pdfStatusBusy||activeTab==null)return;
  const tabId=activeTab,url=activeUrl;pdfStatusBusy=true;
  try{
    const reply=await chrome.runtime.sendMessage({type:"fth-pdf-panel",tabId,command:"status"});
    if(tabId===activeTab&&url===activeUrl&&readerMode)paintPdfPanel(document,reply?.ok?reply:null);
  }catch{if(tabId===activeTab&&url===activeUrl&&readerMode)paintPdfPanel(document,null);}
  finally{pdfStatusBusy=false;}
}
$("pdf-panel-tools").addEventListener("click",async event=>{
  const button=event.target.closest("button[data-command]");
  if(!button||button.disabled||!readerMode||activeTab==null)return;
  const tabId=activeTab,url=activeUrl;
  try{
    const result=await chrome.runtime.sendMessage({type:"fth-pdf-panel",tabId,command:button.dataset.command});
    if(tabId===activeTab&&url===activeUrl&&!result?.ok)showStatus("PDF reader action unavailable.",true);
    else if(tabId===activeTab&&url===activeUrl)showStatus("");
  }catch{if(tabId===activeTab&&url===activeUrl)showStatus("PDF reader action unavailable.",true);}
  finally{void refreshPdfTools();}
});
function send(message) {
  if (activeTab) chrome.tabs.sendMessage(activeTab, message).catch(() => {});
}

async function refresh() {
  const token = ++revision;
  const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
  if (token !== revision) return;
  const url=tab?.url||"";
  const switched=activeTab!==tab?.id;
  const changed=switched||activeUrl!==url;
  // A newly disclosed URL after an activeTab grant is not navigation.
  const navigated=switched||Boolean(activeUrl&&url&&activeUrl!==url&&!activeLoading);
  if(navigated){documentGeneration++;scanFlow.invalidate();webResume.invalidate();}
  activeTab=tab?.id;
  activeWindow=tab?.windowId;
  activeUrl=url;
  if(!isTestPanel&&isBasinMapSiteUrl(url)&&activeTab!=null&&activeTab!==manualBasinMapTab){
    try{
      const check=await chrome.runtime.sendMessage({type:"fth-is-manual-panel-tab",tabId:activeTab});
      if(token!==revision)return;
      if(!check?.manual){window.close();return;}
    }catch{window.close();return;}
  }
  activeLoading=tab?.status==="loading";
  tabKind=panelTabKind(tab,chrome.runtime.getURL("pdf.html"));
  const isReader=tabKind==="reader",isPdf=tabKind==="pdf";
  const readerChanged=readerMode!==isReader;readerMode=isReader;
  if(changed||readerChanged)applyPanelView(document,view,{pdfReader:readerMode,nativePdf:isPdf});
  paintPanelActions(document,tabKind,scanFlow.busy||pdfOpening);
  // Update availability before the async message/signature check. An absent
  // tab URL or content script must never make the toggle disappear on a
  // potentially scannable webpage.
  quick.setAvailable(canScanPanelTab(tabKind));paintPanelAuto();paintUnderline();paintCommonNames();
  if(changed)void readSiteAuto();
  if(changed){if(navigated)showStatus("");lastSignature="";currentPageState="idle";paintPanelAuto();paintScanButton(false);summary.render({state:"idle",hits:[],records:{},sourceKey:(activeUrl||String(activeTab))+"|pending"});refreshControls();}
  if(readerMode){
    resetProbe();
    currentPageState="idle";paintPanelAuto();
    $("panel-crowded").hidden=true;
    if(changed||readerChanged)paintPdfPanel(document,null);
    void refreshPdfTools();void selectionHandoff();return;
  }
  if(isPdf){
    resetProbe();
    currentPageState="idle";paintPanelAuto();
    void pdfAccess.check(activeUrl);
    quick.setHighlight(null);$("panel-crowded").hidden=true;
    // A known native PDF cannot produce webpage matches. Replace the stale
    // scan error with an actionable reader hint, but preserve an actual
    // error from a failed PDF open until the document changes.
    if(changed||$("panel-status").hidden)showStatus("Native PDF · open viewer for links");
    void selectionHandoff();return;
  }
  let result;
  if (activeTab&&!activeLoading&&canScanPanelTab(tabKind)) {
    try { result = await chrome.tabs.sendMessage(activeTab, {type: "get-page"}); } catch {}
  }
  if (token !== revision) return;
  // Refresh a missing scanner once the active webpage finishes loading.
  // Keep this independent of pending manual/PDF permission recovery.
  probeMissingPage(tab,result);
  webResume.observe(tab,result);
  if (!document.hidden&&!scanFlow.busy&&!pdfOpening&&tabKind==="web"&&!result) {
    const generation=documentGeneration,id=activeTab,url=activeUrl;
    void webResume.check(tab,result,generation,()=>id===activeTab&&url===activeUrl&&
      generation===documentGeneration&&!activeLoading&&!document.hidden&&!scanFlow.busy);
  }
  if(result?.state&&result.state!=="idle"&&statusText.startsWith("Scan unavailable."))showStatus("");
  currentPageState=result?.state||"idle";paintPanelAuto();
  paintScanButton(currentPageState==="ready");
  const signature = JSON.stringify([activeTab,tab?.url,result?.title, result?.state, result?.progress,
    result?.error, result?.focus, result?.hits]);
  if (signature === lastSignature){void selectionHandoff();return;}
  lastSignature = signature;
  quick.setHighlight(result);
  // Crowded lists were underlined automatically on this page.
  const crowded=Number(result?.underlinedCount)||0;
  $("panel-crowded").hidden=!crowded;
  if(crowded)$("panel-crowded-text").textContent=(globalThis.fthI18n?.t?.("Underlines used for {n} names in crowded lists.",{n:crowded}))??("Underlines used for "+crowded+" names in crowded lists.");
  summary.render(result ? {...result,sourceKey:(tab?.url||String(activeTab))+"|"+(result?.title||"")} : {state: "idle", hits: [], records: {},sourceKey:(tab?.url||String(activeTab))+"|"+(result?.title||"")}, result?.focus ?? null);
  void refreshViewport();
  void selectionHandoff();
}

chrome.runtime.onMessage.addListener(message => {
  if (message.type === "fth-close-panel-for-basinmap" && !isTestPanel && message.tabId !== manualBasinMapTab) {
    window.close();
    return;
  }
  if (message.type === "page-changed" && message.tabId === activeTab) void refresh();
  if (message.type === "page-access-granted") {
    manualBasinMapTab = message.tabId ?? null;
    if (message.tabId === activeTab) {
      // The toolbar action is a real activeTab gesture, even if the panel was
      // already open. Refresh URL/site controls and resume a pending scan.
      void refresh().then(()=>scanFlow.retry("access",message.tabId));
    }
  }
  if (message.type==="lookup-pdf-updated"&&message.tabId===activeTab&&readerMode)void refreshPdfTools();
});
chrome.tabs.onActivated.addListener(({tabId,windowId})=>{
  if(windowId!==activeWindow&&activeWindow!=null)return;
  if(tabId!==activeTab){documentGeneration++;scanFlow.invalidate();webResume.invalidate();}
  void refresh();
});
chrome.tabs.onUpdated.addListener((id,info)=>{
  if(id!==activeTab)return;
  const newLoad=info.status==="loading"&&!activeLoading;
  const knownUrlChanged=Boolean(info.url&&activeUrl&&info.url!==activeUrl&&!activeLoading);
  if(newLoad||knownUrlChanged){
    documentGeneration++;scanFlow.invalidate();webResume.invalidate();showStatus("");lastSignature="";currentPageState="idle";paintPanelAuto();paintScanButton(false);quick.setHighlight(null);
    summary.render({state:"idle",hits:[],records:{},sourceKey:String(id)+"|loading|"+documentGeneration});
  }
  if(info.status==="loading")activeLoading=true;
  if(info.status==="loading"||info.status==="complete"||info.url)
    void refresh().then(()=>{if(info.status==="complete")return scanFlow.retry("loading",id);});
});
chrome.permissions?.onAdded?.addListener(()=>{webResume.invalidate();void Promise.all([readPanelAuto(),readSiteAuto()]).then(refresh).then(()=>scanFlow.retry("access"));});
chrome.permissions?.onRemoved?.addListener(()=>void Promise.all([readPanelAuto(),readSiteAuto()]).then(refresh));
chrome.tabs.onRemoved?.addListener(id=>webResume.forget(id));
document.addEventListener("visibilitychange",()=>{if(!document.hidden){webResume.invalidate();void refresh();}});
window.addEventListener("focus",()=>{webResume.invalidate();void refresh();});
async function refreshViewport(){
  if(readerMode||!activeTab||!summary.needsViewport()||document.hidden)return;
  const tabId=activeTab,signature=lastSignature;
  try{const result=await chrome.tabs.sendMessage(tabId,{type:"get-viewport"});
    if(tabId===activeTab&&signature===lastSignature)summary.setVisible(result?.keys||[]);
  }catch{}
}
window.addEventListener("pagehide",()=>{resetProbe();summary.dispose?.();},{once:true});
setInterval(refreshViewport,450);
setInterval(refreshPdfTools,900);
const storedStartup=await chrome.storage.local.get([WELCOME_DISMISSED,WHATS_NEW_DISMISSED,"displaySettings"]).catch(()=>({}));
welcomeDismissed=Boolean(storedStartup[WELCOME_DISMISSED]);
whatsNewDismissedVersion=String(storedStartup[WHATS_NEW_DISMISSED]||"");
display=normalizeDisplay(storedStartup.displaySettings);
paintWhatsNewTitle();
let commonNamesOn=false;
paintUnderline();
paintCommonNames();
let bmControlState={available:isBasinMapFeatureAvailable(),enabled:false,target:"staging",siteOrigin:"https://staging.basinmap.org"};
async function refreshBasinMapControlState(){
  const stored=await chrome.storage.local.get("matchingSettings").catch(()=>({}));
  commonNamesOn=stored?.matchingSettings?.commonNames===true;
  paintCommonNames();
  if(!isBasinMapFeatureAvailable()){bmControlState={available:false,enabled:false,target:"production",siteOrigin:"https://basinmap.org"};return;}
  bmControlState=await loadBasinMapState(chrome).catch(()=>bmControlState);
}
chrome.storage.onChanged.addListener((changes,area)=>{
  if(area==="local"&&changes.matchingSettings){
    commonNamesOn=changes.matchingSettings.newValue?.commonNames===true;
    paintCommonNames();
  }
  if(area==="local"&&(changes[BASINMAP_ENABLED_KEY]||changes[BASINMAP_TARGET_KEY]))void refreshBasinMapControlState();
});
await Promise.all([readPanelAuto(),readSiteAuto(),refreshBasinMapControlState()]);
await refresh();

function openBasinMapUrl(url){
  if(!isBasinMapSiteUrl(url))return false;
  void chrome.runtime.sendMessage({type:"fth-open-basinmap-tab",url}).catch(()=>{
    void chrome.tabs.create({url}).catch(()=>{});
  });
  return true;
}
document.addEventListener("click",event=>{
  if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
  const anchor=event.target?.closest?.("a[href]");
  if(!anchor||anchor.hasAttribute("download"))return;
  if(isBasinMapSiteUrl(anchor.href)){
    event.preventDefault();
    openBasinMapUrl(anchor.href);
  }
});

const palette=createCommandPalette({
  getActions:()=>{
    const bmAvailable=isBasinMapFeatureAvailable();
    const bm=summary.getBasinMapInfo?.()||{enabled:false,filter:"all",multiUrl:""};
    const bmOn=bmAvailable&&bmControlState.enabled;
    const bmTarget=bmControlState.target==="production"?"production":"staging";
    const nextBmTarget=bmTarget==="production"?"staging":"production";
    const isDark=document.documentElement.dataset.theme==="dark"||(!document.documentElement.dataset.theme&&globalThis.matchMedia?.("(prefers-color-scheme: dark)")?.matches);
    return [
      {
        id:"scan-page",
        group:"Scan & inspect",
        category:"Matches",
        title:"Scan this page",
        description:"Scan and highlight fish taxonomy names on the active tab",
        keywords:"scan highlight refresh rescan",
        hidden:!canScanPanelTab(tabKind)||readerMode,
        run:()=>{showView("matches");void scanFlow.scan();},
      },
      {
        id:"toggle-common-names",
        group:"Scan & inspect",
        category:"Controls",
        title:commonNamesOn?"Turn common-name highlighting off":"Highlight unambiguous common names",
        description:"Highlight unambiguous English common names on webpages and PDFs",
        keywords:"common names vernacular game fish english highlighting toggle",
        run:()=>setCommonNamesSetting(!commonNamesOn),
      },
      {
        id:"bm-mapped",
        group:"Filter & compare",
        category:"BasinMap",
        title:"Filter to Mapped on BasinMap",
        description:"Show only species with GBIF & HydroBASINS range maps",
        keywords:"basinmap filter mapped range geography river",
        hidden:!bmAvailable||!bm.enabled,
        run:()=>{showView("matches");summary.setBasinMapFilter?.("mapped");},
      },
      {
        id:"bm-invasive",
        group:"Filter & compare",
        category:"BasinMap",
        title:"Filter to Invasive watch only",
        description:"Show species tracked on BasinMap invasive watch lists",
        keywords:"basinmap invasive watch alien introduced",
        hidden:!bmAvailable||!bm.enabled,
        run:()=>{showView("matches");summary.setBasinMapFilter?.("invasive");},
      },
      {
        id:"clear-filters",
        group:"Filter & compare",
        category:"Matches",
        title:"Show all matches (clear filters)",
        description:bmAvailable?"Reset search text, BasinMap filter, and pack filter":"Reset search text and pack filter",
        keywords:"reset clear filter all matches",
        run:()=>{showView("matches");summary.clearFilters?.();},
      },
      {
        id:"bm-map-all",
        group:"Export & cite",
        category:"BasinMap",
        title:"Map covered species on BasinMap ↗",
        description:"Plot displayed covered species together on basinmap.org",
        keywords:"basinmap multi species plot map open",
        hidden:!bmAvailable||!bm.multiUrl,
        run:()=>{if(bm.multiUrl)openBasinMapUrl(bm.multiUrl);},
      },
      {
        id:"open-export",
        group:"Export & cite",
        category:"Export",
        title:bmAvailable?"Open Export & BasinMap localities CSV":"Open Export tools",
        description:bmAvailable?"Open Export drawer for lists, CSV, localities template, and HTML":"Open Export drawer for lists, CSV, BibTeX/RIS, Darwin Core, and HTML",
        keywords:"export csv localities download copy publication",
        hidden:currentPageState!=="ready",
        run:()=>{showView("matches");summary.openExport?.();},
      },
      {
        id:"copy-summary-paragraph",
        group:"Export & cite",
        category:"Export",
        title:"Copy summary paragraph",
        description:"Copy a one-paragraph overview of detected species and CoL citation",
        keywords:"copy summary paragraph report text abstract cite",
        hidden:currentPageState!=="ready",
        run:()=>{void summary.copySummaryParagraph?.().then(ok=>{if(ok)showStatus("Copied");}).catch(()=>{});},
      },
      {
        id:"download-dwc-csv",
        group:"Export & cite",
        category:"Export",
        title:"Download Darwin Core CSV",
        description:"Download standardized taxonID, scientificName, and verbatimIdentification CSV",
        keywords:"darwin core dwc csv download archive gbif export",
        hidden:currentPageState!=="ready",
        run:()=>{summary.downloadDarwinCoreCsv?.();},
      },
      {
        id:"open-local-pdf",
        group:"Lookup & saved",
        category:"PDF",
        title:"Open local PDF…",
        description:"Open a PDF saved on this computer in the offline PDF reader",
        keywords:"pdf local file reader",
        run:()=>$("panel-file")?.click(),
      },
      {
        id:"view-lookup",
        group:"Lookup & saved",
        category:"Lookup",
        title:"Quick Lookup & Saved species",
        description:"Search taxonomy offline, filter habitats, and view ★ saved notes",
        keywords:"lookup search common name saved bookmarks stars",
        run:()=>showView("lookup"),
      },
      {
        id:"view-controls",
        group:"Lookup & saved",
        category:"Controls",
        title:"Open Controls tab",
        description:"Configure link styles, highlight density, packs, and PDF options",
        keywords:"controls settings options packs underline",
        run:()=>showView("controls"),
      },
      {
        id:"bm-toggle",
        group:"BasinMap",
        category:"BasinMap",
        title:bmOn?"Turn BasinMap off":"Turn BasinMap on",
        description:"Toggle BasinMap biogeography links, badges, and map previews",
        keywords:"basinmap toggle enable disable switch",
        hidden:!bmAvailable,
        run:async()=>{await chrome.storage.local.set({[BASINMAP_ENABLED_KEY]:!bmOn}).catch(()=>{});},
      },
      {
        id:"bm-switch-target",
        group:"BasinMap",
        category:"BasinMap",
        title:nextBmTarget==="production"?"Switch BasinMap to production (basinmap.org)":"Switch BasinMap to staging (staging.basinmap.org)",
        description:"Choose whether BasinMap links open staging.basinmap.org or basinmap.org",
        keywords:"basinmap staging production server environment switch",
        hidden:!bmAvailable||!bmOn,
        run:async()=>{await chrome.storage.local.set({[BASINMAP_TARGET_KEY]:nextBmTarget}).catch(()=>{});},
      },
      {
        id:"settings-basinmap",
        group:"BasinMap",
        category:"Settings",
        title:"BasinMap settings & daily sync",
        description:"Configure BasinMap toggle, optional daily sync, or Sync now",
        keywords:"settings basinmap sync",
        hidden:!bmAvailable,
        run:()=>chrome.tabs.create({url:chrome.runtime.getURL("settings.html#basinmap")}),
      },
      {
        id:"bm-catalog",
        group:"BasinMap",
        category:"BasinMap",
        title:"All BasinMap maps & DOIs ↗",
        description:"Browse available freshwater fish maps and dataset citations",
        keywords:"basinmap dois catalog maps datasets",
        hidden:!bmAvailable,
        run:()=>openBasinMapUrl(buildMapsCatalogUrl(bmTarget)),
      },
      {
        id:"bm-alerts",
        group:"BasinMap",
        category:"BasinMap",
        title:"BasinMap new-record alerts ↗",
        description:"Open the BasinMap Atom feed for new distribution records",
        keywords:"basinmap alerts atom feed updates",
        hidden:!bmAvailable,
        run:()=>chrome.tabs.create({url:"https://data.basinmap.org/releases/alerts.atom"}),
      },
      {
        id:"toggle-theme",
        group:"Appearance & help",
        category:"View",
        title:isDark?"Switch to light theme":"Switch to dark theme",
        description:"Toggle Side Panel light/dark appearance",
        keywords:"dark light theme appearance color mode",
        run:async()=>{
          const next=isDark?"light":"dark";
          document.documentElement.dataset.theme=next;
          await chrome.storage.local.set({uiTheme:next}).catch(()=>{});
        },
      },
      {
        id:"start-tour",
        group:"Appearance & help",
        category:"Help",
        title:"Start Quick tour",
        description:"Step through main tools and shortcuts in the Side Panel",
        keywords:"tour guide help onboarding",
        run:()=>{dismissWhatsNew();tour.start();},
      },
      {
        id:"open-help",
        group:"Appearance & help",
        category:"Help",
        title:"Open Help & documentation",
        description:"Read detailed feature guides, shortcuts, and privacy info",
        keywords:"help documentation guide shortcuts privacy",
        run:()=>chrome.tabs.create({url:chrome.runtime.getURL("settings.html#help")}),
      },
    ];
  },
});
$("panel-cmd-open")?.addEventListener("click",()=>{dismissWhatsNew();palette.toggle();});
$("panel-cmd-menu")?.addEventListener("click",event=>{
  event.currentTarget?.closest?.("details")?.removeAttribute("open");
  dismissWhatsNew();
  palette.open();
});
document.addEventListener("keydown",event=>{
  if((event.metaKey||event.ctrlKey)&&!event.altKey&&String(event.key).toLowerCase()==="k"){
    event.preventDefault();
    dismissWhatsNew();
    palette.toggle();
  }
});

const provenance=mountProvenanceFooter(document.querySelector("footer"));
window.addEventListener("pagehide",()=>provenance?.dispose(),{once:true});

// Open local PDF: choose a file here and read it in the PDF reader tab.
$("panel-local-pdf").addEventListener("click",()=>$("panel-file").click());
$("panel-file").addEventListener("change",async()=>{
  const file=$("panel-file").files?.[0];$("panel-file").value="";
  if(!file)return;
  $("panel-local-pdf").disabled=true;
  try{
    const id=await putLocalPdf({name:file.name,bytes:new Uint8Array(await file.arrayBuffer())});
    await chrome.tabs.create({url:chrome.runtime.getURL("pdf.html?local="+id)});
  }catch(error){const status=$("panel-status");status.textContent=error?.message||"Could not open the file.";status.hidden=false;}
  finally{$("panel-local-pdf").disabled=false;}
});

$("panel-show-badges").addEventListener("click",()=>{if(activeTab)chrome.tabs.sendMessage(activeTab,{type:"show-badges"}).then(()=>refresh()).catch(()=>{});});
