import {mountProvenanceFooter} from "./provenance-footer.mjs";
import {createSummary} from "./summary.mjs";
import {webPdfUrl,pdfOrigin} from "./pdf-navigation.mjs";
import {exportHandoffKey,originPattern} from "./web-capture.mjs";
import {createQuickSwitches} from "./quick-switches.mjs";
import {getPackStore,notifyPackChange} from "./reference-packs.mjs";
import {putLocalPdf} from "./local-handoff.mjs";
import {applyPanelView} from "./panel-views.mjs";
import {isPdfReaderUrl,paintPdfPanel} from "./pdf-panel-bridge.mjs";
const $=id=>document.getElementById(id);
let activeUrl="",view="matches",controlsKey="",activeWindow,readerMode=false;
let pdfStatusBusy=false;
const frame=$("panel-control-frame");
function showStatus(message,error=false){
  const node=$("panel-status");node.textContent=message;node.hidden=!message;node.classList.toggle("error",error);
}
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
  view=applyPanelView(document,next,{pdfReader:readerMode});
  if(view!=="matches")refreshControls();
  else if(readerMode)void refreshPdfTools();
  else void refresh();
}
for(const key of ["matches","lookup","controls"])$("panel-"+key).addEventListener("click",()=>showView(key));
window.addEventListener("message",event=>{
  if(event.origin===location.origin&&event.source===frame.contentWindow&&event.data?.type==="fth-panel-matches")showView("matches");
});
$("panel-scan").addEventListener("click",async()=>{
  const id=activeTab;
  if(id==null)return;
  showView("matches");showStatus("Scanning…");
  $("panel-scan").disabled=true;
  try{
    const result=await chrome.runtime.sendMessage({type:"start-page",tabId:id});
    if(result?.error)throw Error(result.error);
    if(activeTab===id){showStatus("");await refresh();}
  }catch{
    if(id===activeTab)showStatus("Scan unavailable. Click the extension icon on this tab or enable site access in Controls.",true);
  }finally{if(id===activeTab)$("panel-scan").disabled=false;}
});
const quick=createQuickSwitches({store:getPackStore(),notify:()=>notifyPackChange(),getTab:()=>activeTab,
  startScan:async id=>{showView("matches");const r=await chrome.runtime.sendMessage({type:"start-page",tabId:id});if(r?.error)throw Error(r.error);await refresh();},
  onStatus:showStatus,onScope:value=>summary.setScope?.(value)});
void quick.loadScope().then(()=>quick.refreshCodes());
$("panel-pdf").addEventListener("click",async()=>{
  const id=activeTab,url=webPdfUrl(activeUrl);
  if(id==null||!url)return;
  $("panel-pdf").disabled=true;
  try{
    const preparation=chrome.runtime.sendMessage({type:"prepare-pdf-open",tabId:id,url});
    const permission=chrome.permissions.request({origins:[pdfOrigin(url)]});
    const prepared=await preparation;
    if(prepared?.error)throw Error(prepared.error);
    if(!await permission){
      await chrome.runtime.sendMessage({type:"cancel-pdf-open"});
      throw Error("Site access declined; open a local copy instead.");
    }
    const result=await chrome.runtime.sendMessage({type:"finish-pdf-open"});
    if(result?.error)throw Error(result.error);
  }catch(error){showStatus(error.message,true);}
  finally{$("panel-pdf").disabled=false;}
});
let activeTab;
let revision = 0;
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
  const changed=activeTab!==tab?.id||activeUrl!==(tab?.url||"");
  activeTab = tab?.id;
  activeWindow = tab?.windowId;
  activeUrl=tab?.url||"";
  const isReader=isPdfReaderUrl(activeUrl,chrome.runtime.getURL("pdf.html"));
  const readerChanged=readerMode!==isReader;readerMode=isReader;
  if(changed||readerChanged)applyPanelView(document,view,{pdfReader:readerMode});
  const isPdf=Boolean(webPdfUrl(activeUrl));
  $("panel-scan").hidden=isPdf||readerMode;
  // Unavailable URL can mean this new tab has not received activeTab access.
  $("panel-scan").disabled=Boolean(activeUrl)&&(!/^https?:/i.test(activeUrl)||isPdf);
  $("panel-pdf").hidden=!isPdf;
  if(changed){showStatus("");lastSignature="";summary.render({state:"idle",hits:[],records:{},sourceKey:(activeUrl||String(activeTab))+"|pending"});refreshControls();}
  if(readerMode){
    quick.setAvailable(false);$("panel-crowded").hidden=true;
    if(changed||readerChanged)paintPdfPanel(document,null);
    void refreshPdfTools();void selectionHandoff();return;
  }
  let result;
  if (activeTab) {
    try { result = await chrome.tabs.sendMessage(activeTab, {type: "get-page"}); } catch {}
  }
  if (token !== revision) return;
  const signature = JSON.stringify([activeTab,tab?.url,result?.title, result?.state, result?.progress,
    result?.error, result?.focus, result?.hits]);
  if (signature === lastSignature){void selectionHandoff();return;}
  lastSignature = signature;
  quick.setHighlight(result);
  // Crowded lists were underlined automatically on this page.
  const crowded=Number(result?.underlinedCount)||0;
  $("panel-crowded").hidden=!crowded;
  if(crowded)$("panel-crowded-text").textContent=(globalThis.fthI18n?.t?.("Underlines used for {n} names in crowded lists.",{n:crowded}))??("Underlines used for "+crowded+" names in crowded lists.");quick.setAvailable(Boolean(activeTab)&&/^https?:/i.test(activeUrl)&&!isPdf);
  summary.render(result ? {...result,sourceKey:(tab?.url||String(activeTab))+"|"+(result?.title||"")} : {state: "idle", hits: [], records: {},sourceKey:(tab?.url||String(activeTab))+"|"+(result?.title||"")}, result?.focus ?? null);
  void refreshViewport();
  void selectionHandoff();
}

chrome.runtime.onMessage.addListener(message => {
  if (message.type === "page-changed" && message.tabId === activeTab) refresh();
  if (message.type==="lookup-pdf-updated"&&message.tabId===activeTab&&readerMode)void refreshPdfTools();
});
chrome.tabs.onActivated.addListener(refresh);
chrome.tabs.onUpdated.addListener((id, info) => {
  if (id === activeTab && (info.status === "loading" || info.status === "complete")) refresh();
});
async function refreshViewport(){
  if(readerMode||!activeTab||!summary.needsViewport()||document.hidden)return;
  const tabId=activeTab,signature=lastSignature;
  try{const result=await chrome.tabs.sendMessage(tabId,{type:"get-viewport"});
    if(tabId===activeTab&&signature===lastSignature)summary.setVisible(result?.keys||[]);
  }catch{}
}
window.addEventListener("pagehide",()=>summary.dispose?.(),{once:true});
setInterval(refreshViewport,450);
setInterval(refreshPdfTools,900);
await refresh();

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
