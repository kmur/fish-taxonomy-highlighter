import {mountProvenanceFooter} from "./provenance-footer.mjs";
import {renderOcrLayer,selectedOcrRange,findOcrMatches,applyDocumentCorrections,ocrRects} from "./pdf-ocr.mjs";
import {createPackClient} from "./reference-packs.mjs";
import {emptyPackIndex} from "./pack-schema.mjs";
import {referencePresentation} from "./taxon-external-links.mjs";
import {buildResearchPdf,pdfExportErrorMessage} from "./pdf-research-export.mjs";
import {documentCsv,documentExportFilename} from "./document-export.mjs";
import {renderProfile,sampleWhite,inspectBlankPage} from "./pdf-render-health.mjs";
import {createRenderQueue,canvasPixelRatio} from "./pdf-render-queue.mjs";
import {createPdfLookupHandler} from "./lookup-context.mjs";
import {createPdfPanelHandler,adjacentPdfPages} from "./pdf-panel-bridge.mjs";
import {pdfCounts,pdfExportHits,createPdfExportControls,readingPosition} from "./pdf-reading-ui.mjs";
import {normalizeMatching} from "./matching-options.mjs";
import {pdfOrigin} from "./pdf-navigation.mjs";
import {createPdfAccessState} from "./pdf-permission-flow.mjs";
import * as pdfjs from "./vendor/pdfjs/pdf.min.mjs";
import {localPdfOptions} from "./pdf-engine.mjs";
import {createSummary} from "./summary.mjs";
import {inGroup, CITATION, isVisibleHit as filterVisible, isEmphasized, normalizeDisplay, badgePolicy, inScope, normalizeScope, crowdedPage} from "./taxonomy.mjs";
import {wireColLink} from "./col-links.mjs";
import {pdfMatchRequest,mergePdfMatch} from "./pdf-scan.mjs";
import {createQuickSwitches} from "./quick-switches.mjs";
import {getPackStore,notifyPackChange} from "./reference-packs.mjs";
import {extractText, rectangles,pdfRectFromViewport} from "./pdf-text.mjs";
import {takeLocalPdf} from "./local-handoff.mjs";
import {extractPageMarginLines,buildPageNumberMap,extractIndexCandidates,resolveIndexLinks,extractBodyHeadings,crossReferenceIndexAndBody} from "./pdf-index-links.mjs";

pdfjs.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL("vendor/pdfjs/pdf.worker.min.mjs");
let documentDisposal = Promise.resolve();
const $ = id => document.getElementById(id);
const measure = document.createElement("canvas").getContext("2d");
const preview = globalThis.createFishTaxonomyPreview();
let token = 0, documentSource, documentLoadingTask, pages = [], bytes, observer, focus = null, scale = 1;
let renderVersion = 0, openRequest = 0, fit = true, totalPages = 0, exporting = false;
let filter = null, display = normalizeDisplay();
const badgesForced=new Set();
let readingMode=false,readingModeRestore=null,ocrReturn=null;
let pdfMode="historical", matching=normalizeMatching(), matchRevision=0, needsRescan=false, rescanning=false, printing=false;
let pdfReady=false,largeMode="auto",profile=renderProfile();
let renderFrame,visibleEntries=new Set(),outlinePages=[],pageMap=null;
let pdfPackIndex=emptyPackIndex();
let data = {state: "idle", hits: [], records: {}};
let ocrView="scan",ocrSearchSerial=0,ocrFindResults=[],ocrFindIndex=-1,ocrSearchRange=null,ocrTextBytes=0;
let savedSelection=null,correctionTarget=null,checkedCorrection=null;
const corrections=new Map(),correctionRecords={},userHighlights=new Map();
const summary = createSummary($("summary"), {focus: setFocus, jump: jumpTo, filter: setFilter, pageViews: true, exportPdf:showExportDialog, footer:document.querySelector(".pdf-sidebar footer")});
document.addEventListener("fth-resolved-col", updateToolbar);
function exportLanguageNote(){const i=globalThis.fthI18n;$("export-language-note").hidden=!["zh_CN","zh_TW","ru"].includes(i?.locale);}
globalThis.fthI18n?.onChange(()=>{exportLanguageNote();for(const e of pages)e.ocrLayer.dataset.emptyLabel=globalThis.fthI18n.t("Embedded OCR unavailable or loading…");});exportLanguageNote();
// Route popup lookup actions only to this specific PDF tab, not to every
// extension viewer. Extension pages use runtime messaging, not content scripts.
const lookupTabId=(await chrome.tabs.getCurrent().catch(()=>null))?.id;
chrome.runtime.onMessage.addListener(createPdfLookupHandler({
  tabId:lookupTabId,extensionId:chrome.runtime.id,getSnapshot:()=>({...data,focus}),
  getFilter:()=>filter,focus:setFocus
}));
chrome.runtime.onMessage.addListener(createPdfPanelHandler({
  tabId:lookupTabId,extensionId:chrome.runtime.id,
  getState:()=>{
    const page=currentPage()?.number||1;
    const hits=visibleHits();
    return {title:data.title||"",page,total:totalPages,state:data.state,progress:data.progress||0,
      canExport:!$("export").disabled,canSearch:pdfReady,reading:readingMode,canReturnReading:!!ocrReturn,
      counts:totalPages?pdfCounts(hits,data.records):null,pageCounts:pdfCounts(hits,data.records,page),
      ...adjacentPdfPages(hits,page,totalPages)};
  },
  showMatches:()=>toggleMatches(true),
  goToPage:number=>{$("page-number").value=number;goToPage();},
  searchOcr:()=>showOcrTools(true,true),
  downloadPdf:showExportDialog,toggleReading:()=>setReadingMode(!readingMode),returnReading:returnToReading
}));


function showStatus(message, error = false) {
  $("pdf-status").hidden = !message;
  $("pdf-status").textContent = message;
  $("pdf-status").classList.toggle("error", error);
}

function make(tag, className) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  return element;
}

// Taxon filter plus the side panel's Highlight scope (All fish / AKA only).
let scope="all";
const isVisibleHit=(hit,f,records)=>filterVisible(hit,f,records)&&inScope(hit,scope,records);
function visibleHits() {
  return data.hits.filter(hit => isVisibleHit(hit, filter, data.records));
}

function updateToolbar() {
  const count = new Set(visibleHits().filter(hit => !hit.uncertain).map(hit => hit.ids[0])).size;
  $("toggle-matches").textContent = "Matches (" + count + ")";
  const activePage=currentPage(),renderState=activePage?.renderError?"Page render failed":activePage?.renderWarning?"Page appears blank":activePage?.renderedVersion===renderVersion&&activePage?.canvas.width?"Page rendered":"Rendering page";
  $("pdf-reload-page").disabled=!activePage;
  $("document-state").textContent=totalPages ? totalPages+" pages · "+(data.state==="scanning"?"Scanning "+(data.progress||0)+"/"+totalPages:data.state==="error"?"Scan failed":rescanning?"Updating matches":"Scan ready")+" · "+renderState+(profile.large?" · Large PDF":"") : "PDF viewer";
  $("document-state").title=$("document-state").textContent;
  $("print").disabled=!pdfReady||printing;
  $("export").disabled = exporting || data.state !== "ready" || rescanning ;
  $("export").title = "Download a linked PDF or a research PDF with page references.";
}

function updateSummary() {
  summary.render(data, focus);
  updateToolbar();
  if(lookupTabId!=null)chrome.runtime.sendMessage({type:"lookup-pdf-updated",tabId:lookupTabId}).catch(()=>{});
}

function resolvePdfPrimary(hit, record) {
  if (!record) return {effectiveUncertain: Boolean(hit.uncertain), primary: null, primaryUrl: ""};
  const decorated = pdfPackIndex.decorate(record);
  if (!hit.uncertain) {
    const primary = referencePresentation(decorated, "preferred", [hit]).primary || null;
    return {effectiveUncertain: false, primary, primaryUrl: primary?.url || record.col || ""};
  }
  if (hit.ids.length === 1 && record.provisional && !hit.review_reason && hit.form !== "former-genus") {
    const primary = referencePresentation(decorated, "preferred", [hit]).primary || null;
    if (primary?.sourceKey === "basinmap" && primary.url) {
      return {effectiveUncertain: false, primary, primaryUrl: primary.url};
    }
  }
  return {effectiveUncertain: true, primary: null, primaryUrl: ""};
}

function colorFor(hit) {
  if (isEmphasized(hit, filter, focus, data.records)) return "focus";
  const record = data.records[hit.ids[0]];
  if (resolvePdfPrimary(hit, record).effectiveUncertain) return "review";
  return record.rank !== "species" ? "higher" :
    hit.form === "accepted" ? "species" : "alternative";
}

function updateOverlays(entry) {
  entry.element.dataset.ocrView=ocrView;
  entry.overlay.replaceChildren();
  for(const {rects,kind} of entry.ocrMarks||[])for(const rect of rects){
    const mark=make("span","pdf-mark "+kind);Object.assign(mark.style,{left:rect.x*scale+"px",top:rect.y*scale+"px",width:rect.width*scale+"px",height:rect.height*scale+"px"});entry.overlay.append(mark);
  }
  const matches = entry.matches.filter(match => isVisibleHit(match.hit, filter, data.records));
  const badgeKeys = badgePolicy(matches.map(match => match.hit), data.records, display);
  const placed = [];
  const linked = new Set(matches.filter(match => !match.hit.uncertain).map(match => match.hit.ids[0])).size;
  entry.count.textContent = "CoL linked · " + linked;
  entry.count.hidden = !matches.length;
  // Underline style, chosen or automatic for a crowded page (badges would
  // cover neighbouring names), unless "Show badges" was chosen this session.
  const candidates = matches.filter(m => badgeKeys.has(m.hit.key) && m.rects.length);
  const labelFor = m => {
    const {hit} = m;
    if (hit.form === "former-genus") return "Split";
    if (hit.ambiguous_code) return "Needs review";
    const rec = data.records[hit.ids[0]];
    const {effectiveUncertain, primary, primaryUrl} = resolvePdfPrimary(hit, rec);
    if (effectiveUncertain) return (hit.code && !hit.code_only ? hit.code + " · " : "") + "Review ?";
    return primaryUrl ? (primary?.shortLabel || "CoL") + " ↗" : "CoL ?";
  };
  const crowded = display.linkStyle === "badge" && display.autoUnderline && !badgesForced.has(entry.number) &&
    crowdedPage(candidates.map(m => ({rect: m.rects.at(-1), label: labelFor(m), index:entry.textRects?.length?-1:matches.indexOf(m)})),
      entry.textRects?.length?entry.textRects:matches.map(m => m.rects.at(-1) || {x:0,y:0,width:0,height:0}), scale);
  const underline = display.linkStyle === "underline" || crowded;
  entry.element.classList.toggle("pdf-underlined", underline);
  if (crowded) {
    const note = make("button", "pdf-crowded-note");
    note.type = "button";note.textContent = globalThis.fthI18n?.t?.("Underlines used on this page — Show badges") ?? "Underlines used on this page — Show badges";
    note.addEventListener("click", () => {badgesForced.add(entry.number);updateOverlays(entry);});
    entry.count.after?.(note);
    entry.crowdedNote?.remove(); entry.crowdedNote = note;
  } else {entry.crowdedNote?.remove(); entry.crowdedNote = null;}

  for (const {hit, rects} of matches) {
    const record = data.records[hit.ids[0]]=pdfPackIndex.decorate(data.records[hit.ids[0]]);
    const color = colorFor(hit);
    if (color === "focus" || ocrView==="review"&&hit.uncertain) {
      for (const rect of rects) {
        const mark = make("span", "pdf-mark "+(color==="focus"?"focus":"ocr-review-mark"));
        Object.assign(mark.style, {left: rect.x * scale + "px", top: rect.y * scale + "px",
          width: rect.width * scale + "px", height: rect.height * scale + "px"});
        mark.dataset.key = hit.key;
        entry.overlay.append(mark);
      }
    }
    if (underline && !hit.ambiguous_code) {
      // Dotted underline under every mention; hover or click opens the card.
      for (const rect of rects) {
        const aka = (color === "species" || color === "alternative") && !hit.uncertain &&
          referencePresentation(record, "preferred", [hit]).primary?.isAKA;
        const line = make("span", "pdf-underline " + (aka ? "aka" : color));
        Object.assign(line.style, {left: rect.x * scale + "px", top: rect.y * scale + "px",
          width: rect.width * scale + "px", height: rect.height * scale + "px"});
        line.dataset.key = hit.key;
        line.setAttribute("role", "button");line.tabIndex = 0;
        line.setAttribute("aria-label", (hit.uncertain ? "Review " : "") + hit.written);
        preview.attach(line, hit, data.records);
        line.addEventListener("click", () => line.dispatchEvent(new PointerEvent("pointerenter")));
        entry.overlay.append(line);
      }
      continue;
    }
    if (!badgeKeys.has(hit.key) || !rects.length) continue;
    const rect = rects.at(-1);
    const {effectiveUncertain, primary, primaryUrl} = resolvePdfPrimary(hit, record);
    const badge = make(effectiveUncertain ? "span" : primaryUrl ? "a" : "button", "pdf-badge " + color +
      (display.linkStyle === "subtle" && !hit.ambiguous_code ? " subtle" : ""));
    // Species codes: "BER · AKA ↗" beside a name, "RAC? · CoL ↗" for a mismatch,
    // "ELO ?" for several species; a standalone code (CHR) shows its link only.
    const codeText = display.linkStyle === "subtle" || hit.code_only ? "" : hit.code ? hit.code + " · " : hit.code_conflict ? hit.code_conflict + "? · " : "";
    const review = hit.ambiguous_code ? "Needs review" : display.linkStyle === "subtle" ? "?" : (hit.code && !hit.code_only ? hit.code + " · " : "") + "Review ?";
    const label = hit.form === "former-genus" ? "Split" : effectiveUncertain ? review :
      primaryUrl ? (display.linkStyle === "subtle" ? "↗" : codeText+(primary?.shortLabel||"CoL")+" ↗") : codeText+"CoL ?";
    badge.textContent = label;
    badge.dataset.key = hit.key;
    if (!effectiveUncertain) {
      wireColLink(badge, record,undefined,[hit]);
    } else badge.setAttribute("aria-label", "Review " + hit.written);
    const width = label.length > 1 ? Math.max(37, Math.round(label.length * 6.2 + 6)) : 16;
    const pageWidth = entry.viewport.width * scale;
    let x = Math.max(2, Math.min(pageWidth - width - 2, (rect.x + rect.width) * scale - width));
    let y = Math.max(2, rect.y * scale - 14);
    // Keep adjacent badges distinct in dense text while respecting page edges.
    for (let attempts = 0; attempts < 5 && placed.some(other =>
      x < other.x + other.width + 2 && x + width + 2 > other.x && Math.abs(other.y - y) < 14); attempts++) {
      if (x + width * 2 + 2 < pageWidth) x += width + 2;
      else y = Math.max(2, y - 14);
    }
    placed.push({x, y, width});
    Object.assign(badge.style, {left: x + "px", top: y + "px"});
    preview.attach(badge, hit, data.records);
    entry.overlay.append(badge);
  }
  for (const link of entry.indexLinks || []) {
    if (!link.rects?.length) continue;
    const tip = "Go to p. " + link.printedPage + (link.targetPage !== link.printedPage ? " (PDF p. " + link.targetPage + ")" : "");
    for (const rect of link.rects) {
      const btn = make("button", "pdf-index-link");
      btn.type = "button";
      btn.title = tip;
      btn.setAttribute("aria-label", tip);
      Object.assign(btn.style, {
        left: rect.x * scale + "px",
        top: rect.y * scale + "px",
        width: Math.max(12, rect.width * scale) + "px",
        height: Math.max(10, rect.height * scale) + "px",
      });
      btn.addEventListener("click", () => jumpFromIndex(entry.number, link.targetPage));
      entry.overlay.append(btn);
    }
  }
}

function rememberOcrText(entry,text){
  if(entry.rawText!==undefined)return;
  if(ocrTextBytes+text.length<=12_000_000){entry.rawText=text;ocrTextBytes+=text.length;}
}
async function ocrDataFor(entry){
  if(entry.ocrData)return entry.ocrData;
  if(entry.textData)return entry.textData;
  if(entry.ocrLoading)return entry.ocrLoading;
  const request=entry.page.getTextContent().then(content=>({...extractText(content,entry.viewport),styles:content.styles}));
  entry.ocrLoading=request;
  try{return await request;}finally{if(entry.ocrLoading===request)entry.ocrLoading=null;}
}
async function ensureOcrLayer(entry){
  const active=token,epoch=entry.ocrEpoch,signature=renderVersion+"|"+ocrView;
  if(entry.ocrSignature===signature)return;
  try{
    const ex=await ocrDataFor(entry);
    if(active!==token||epoch!==entry.ocrEpoch||!entry.element.isConnected||!entry.canvas.width&&currentPage()!==entry)return;
    const sig=renderVersion+"|"+ocrView;if(entry.ocrSignature===sig)return;
    entry.ocrData=ex;rememberOcrText(entry,ex.text);
    renderOcrLayer(document,entry.ocrLayer,ex,entry.viewport,scale,measure,ocrView);entry.ocrSignature=sig;
    updateOcrMarks(entry);
  }catch{/* A missing embedded text layer does not prevent scan rendering. */}
}
function updateOcrMarks(entry){
 const list=[];
 if(entry.ocrData){
  if(ocrSearchRange?.page===entry.number)list.push({kind:"ocr-search-mark",rects:ocrRects(entry.ocrData,ocrSearchRange,entry.viewport,measure)});
  for(const range of userHighlights.get(entry.number)||[])list.push({kind:"ocr-user-mark",rects:ocrRects(entry.ocrData,range,entry.viewport,measure)});
 }
 entry.ocrMarks=list;updateOverlays(entry);
 entry.ocrTextRanges=[];
 if(ocrView==="text"&&entry.ocrLayer.querySelector("pre")&&globalThis.CSS?.highlights&&globalThis.Highlight){
  const node=entry.ocrLayer.querySelector("pre").firstChild;
  if(node){
   const ranges=[];
   for(const r of [...(userHighlights.get(entry.number)||[]),...(ocrSearchRange?.page===entry.number?[ocrSearchRange]:[])]){
    if(r.end>node.length)continue;const range=document.createRange();range.setStart(node,r.start);range.setEnd(node,r.end);ranges.push(range);
   }
   entry.ocrTextRanges=ranges;
  }
 }
 refreshOcrHighlights();
}
function refreshOcrHighlights(){if(globalThis.CSS?.highlights&&globalThis.Highlight)CSS.highlights.set("fth-ocr-session",new Highlight(...pages.flatMap(e=>e.ocrTextRanges||[])));}
function clearOcrLayer(entry){entry.ocrEpoch=(entry.ocrEpoch||0)+1;entry.ocrLayer?.replaceChildren();entry.ocrData=null;entry.ocrSignature="";entry.ocrMarks=[];entry.ocrTextRanges=[];refreshOcrHighlights();}
function changeOcrView(mode){
 ocrView=["scan","overlay","text","review"].includes(mode)?mode:"scan";
 for(const entry of pages){
  entry.element.dataset.ocrView=ocrView;
  if(entry.ocrData){entry.ocrSignature="";void ensureOcrLayer(entry);}
  else if(entry.canvas.width)void ensureOcrLayer(entry);
  updateOverlays(entry);
 }
 if(currentPage())void ensureOcrLayer(currentPage());
 if(ocrView==="review"&&pdfMode!=="ocr")void chrome.storage.local.set({pdfMatchMode:"ocr"});
}
function rememberSelection(){
 const selection=window.getSelection(),r=selectedOcrRange(selection);
 if(r)savedSelection={...r,token};
 else if(selection&&!selection.isCollapsed)savedSelection=null;
}
document.addEventListener("selectionchange",rememberSelection);
$("pdf-scroll").addEventListener("pointerdown",()=>{savedSelection=null;});
function selectedRange(){return selectedOcrRange(window.getSelection())||(savedSelection?.token===token?savedSelection:null);}
async function rangeText(range){
 const entry=pages[range.page-1];if(!entry)throw Error("Page unavailable");
 const ex=await ocrDataFor(entry);return ex.text.slice(range.start,range.end);
}
document.addEventListener("copy",event=>{
 const selected=selectedOcrRange(window.getSelection());if(!selected)return;
 const entry=pages[selected.page-1],text=entry?.ocrData?.text??entry?.rawText;
 if(typeof text==="string"&&event.clipboardData){event.preventDefault();event.clipboardData.setData("text/plain",text.slice(selected.start,selected.end));}
});
async function copyOcr(linked){
 try{
  let range=selectedRange();const entry=range?pages[range.page-1]:currentPage();if(!entry)throw Error("Open a readable PDF first.");
  const ex=await ocrDataFor(entry);
  range=range||{page:entry.number,start:0,end:ex.text.length};
  const value=ex.text.slice(range.start,range.end);
  if(!value.trim())throw Error("No embedded text in this selection.");
  if(linked&&typeof ClipboardItem!=="undefined"&&navigator.clipboard.write){
   const wrapper=document.createElement("div");let cursor=range.start;
   for(const h of entry.matches.map(m=>m.hit).filter(h=>!h.uncertain&&h.start>=range.start&&h.end<=range.end&&isVisibleHit(h,filter,data.records)).sort((a,b)=>a.start-b.start)){
    if(h.start<cursor)continue;wrapper.append(document.createTextNode(ex.text.slice(cursor,h.start)));
    const record=data.records[h.ids[0]],a=document.createElement("a");a.textContent=ex.text.slice(h.start,h.end);
    const primaryUrl=resolvePdfPrimary(h,record).primaryUrl;if(primaryUrl)a.href=primaryUrl;wrapper.append(a);cursor=h.end;
   }
   wrapper.append(document.createTextNode(ex.text.slice(cursor,range.end)));wrapper.style.whiteSpace="pre-wrap";
   await navigator.clipboard.write([new ClipboardItem({"text/plain":new Blob([value],{type:"text/plain"}),"text/html":new Blob([wrapper.outerHTML],{type:"text/html"})})]);
  }else await navigator.clipboard.writeText(value);
  $("ocr-status").textContent="Copied "+value.length+" characters of "+(linked?"linked ":"")+"embedded text.";
 }catch(error){$("ocr-status").textContent=error.message;}
}
$("ocr-view").addEventListener("change",()=>changeOcrView($("ocr-view").value));
function showOcrTools(show,focusSearch=false){
  $("ocr-tools").hidden=!show;$("ocr-tools-toggle").setAttribute("aria-expanded",String(show));
  if(show&&focusSearch)$("ocr-search").focus();
}
$("ocr-tools-toggle").addEventListener("click",()=>showOcrTools($("ocr-tools").hidden,$("ocr-tools").hidden));
$("ocr-tools-close").addEventListener("click",()=>showOcrTools(false));
function captureReadingPosition(){
  const entry=currentPage(),scroll=$("pdf-scroll");
  return entry?readingPosition(entry.number,entry.element.getBoundingClientRect(),scroll.getBoundingClientRect()):null;
}
function showReturnJump(sourcePage){
  const btn=$("pdf-return-jump");if(!btn)return;
  if(!sourcePage||!ocrReturn){btn.hidden=true;btn.textContent="";return;}
  btn.textContent="← Back to p. "+sourcePage;btn.hidden=false;
}
function jumpFromIndex(sourcePage,targetPage){
  ocrReturn=captureReadingPosition();
  $("ocr-return").disabled=!ocrReturn;
  showReturnJump(sourcePage);
  $("page-number").value=targetPage;goToPage();
}
function returnToReading(){
  const position=ocrReturn;if(!position)return;
  ocrReturn=null;$("ocr-return").disabled=true;showReturnJump(null);
  // Cancel an unfinished search so it cannot jump after we return.
  ocrSearchSerial++;
  const entry=pages[position.page-1];if(!entry)return;
  $("page-number").value=entry.number;
  summary.setPage(entry.number);entry.element.scrollIntoView({block:"start",behavior:"instant"});
  const scroll=$("pdf-scroll");scroll.scrollTop+=entry.element.getBoundingClientRect().top-scroll.getBoundingClientRect().top+position.fraction*entry.element.getBoundingClientRect().height;
  void ensureRendered(entry);updateToolbar();
}
$("ocr-return").addEventListener("click",returnToReading);
$("pdf-return-jump")?.addEventListener("click",returnToReading);
$("ocr-copy").addEventListener("click",()=>void copyOcr(false));$("ocr-copy-linked").addEventListener("click",()=>void copyOcr(true));
$("ocr-highlight").addEventListener("click",()=>{
 const r=selectedRange();if(!r){$("ocr-status").textContent="Select text on a single PDF page first.";return;}
 if(!userHighlights.has(r.page))userHighlights.set(r.page,[]);userHighlights.get(r.page).push(r);
 const e=pages[r.page-1];if(e)updateOcrMarks(e);$("ocr-status").textContent="Passage highlighted for this reading session.";
});
$("ocr-clear").addEventListener("click",()=>{userHighlights.clear();ocrSearchRange=null;for(const e of pages)if(e.ocrMarks?.length||e.ocrData)updateOcrMarks(e);$("ocr-status").textContent="Session highlights cleared.";});
async function showFindResult(index){
 if(!ocrFindResults.length)return;
 const active=token,revision=ocrSearchSerial;const previous=ocrSearchRange;ocrFindIndex=(index+ocrFindResults.length)%ocrFindResults.length;ocrSearchRange=ocrFindResults[ocrFindIndex];
 $("ocr-find-status").textContent=(ocrFindIndex+1)+" / "+ocrFindResults.length+" · page "+ocrSearchRange.page;
 if(previous&&pages[previous.page-1])updateOcrMarks(pages[previous.page-1]);
 const entry=pages[ocrSearchRange.page-1];if(!entry)return;
 $("page-number").value=entry.number;summary.setPage(entry.number);entry.element.scrollIntoView({block:"start",behavior:"instant"});
 await ensureRendered(entry);await ensureOcrLayer(entry);if(active!==token||revision!==ocrSearchSerial||ocrSearchRange?.page!==entry.number||!entry.ocrData)return;
 updateOcrMarks(entry);
 const rect=ocrRects(entry.ocrData,ocrSearchRange,entry.viewport,measure)[0];
 if(rect&&ocrView!=="text")$("pdf-scroll").scrollTop+=entry.element.getBoundingClientRect().top-$("pdf-scroll").getBoundingClientRect().top+rect.y*scale-80;
 if(ocrView==="text"){
  const pre=entry.ocrLayer.querySelector("pre"),text=pre?.firstChild;
  if(text){const range=document.createRange();range.setStart(text,ocrSearchRange.start);range.setEnd(text,ocrSearchRange.end);window.getSelection().removeAllRanges();window.getSelection().addRange(range);}
 }
}
$("ocr-search-form").addEventListener("submit",async event=>{
 event.preventDefault();const q=$("ocr-search").value.trim(),rev=++ocrSearchSerial,active=token;ocrFindResults=[];ocrFindIndex=-1;
 const previous=ocrSearchRange;ocrSearchRange=null;if(previous&&pages[previous.page-1])updateOcrMarks(pages[previous.page-1]);
 if(!q||!pdfReady){$("ocr-find-status").textContent=!q?"Enter a search term.":"Wait for the document scan to finish.";return;}
 if(!ocrReturn){ocrReturn=captureReadingPosition();$("ocr-return").disabled=!ocrReturn;}
 $("ocr-find-status").textContent="Searching…";
 try{
  for(const entry of pages){
   if(active!==token||rev!==ocrSearchSerial)return;
   const text=entry.rawText??(await ocrDataFor(entry)).text;rememberOcrText(entry,text);
   ocrFindResults.push(...findOcrMatches(text,q,entry.number,20000-ocrFindResults.length));
   if(ocrFindResults.length>=20000)break;
   if(entry.number%20===0)await new Promise(r=>setTimeout(r,0));
  }
  if(active!==token||rev!==ocrSearchSerial)return;
  if(ocrFindResults.length)await showFindResult(0);else $("ocr-find-status").textContent="No text matches.";
 }catch(e){$("ocr-find-status").textContent=e.message;}
});
$("ocr-prev").addEventListener("click",()=>void showFindResult(ocrFindIndex-1));$("ocr-next").addEventListener("click",()=>void showFindResult(ocrFindIndex+1));
$("ocr-correct").addEventListener("click",async()=>{
 const range=selectedRange();if(!pdfReady||rescanning||!range||range.end-range.start>150){$("ocr-status").textContent="After scanning, select one scientific name (up to 150 characters) on a single page.";return;}
 correctionTarget={...range,token,original:await rangeText(range)};checkedCorrection=null;
 $("ocr-original").textContent="As read: "+correctionTarget.original;$("ocr-correction-name").value=correctionTarget.original.trim();
 $("ocr-confirm").disabled=true;$("ocr-correction-status").textContent="Enter an exact accepted species name or indexed synonym.";
 $("ocr-correction-dialog").showModal();
});
$("ocr-correction-form").addEventListener("submit",async event=>{
 event.preventDefault();checkedCorrection=null;$("ocr-confirm").disabled=true;
 try{
  const name=$("ocr-correction-name").value.trim(),r=await chrome.runtime.sendMessage({type:"resolve-ocr-name",name});
  if(r?.error||!r?.hit)throw Error(r?.error||"Indexed name not found.");
  if(!$("ocr-correction-dialog").open||$("ocr-correction-name").value.trim()!==name||correctionTarget?.token!==token)return;
  checkedCorrection={...r,name};$("ocr-correction-status").textContent="Resolves to "+r.records[r.hit.ids[0]].name+". Confirm this one occurrence.";
  $("ocr-confirm").disabled=false;
 }catch(error){$("ocr-correction-status").textContent=error.message;}
});
$("ocr-correction-name").addEventListener("input",()=>{checkedCorrection=null;$("ocr-confirm").disabled=true;});
$("ocr-confirm").addEventListener("click",async()=>{
 const target=correctionTarget,checked=checkedCorrection;if(!target||!checked||target.token!==token||rescanning)return;
 const entry=pages[target.page-1],ex=await ocrDataFor(entry);
 if(target.token!==token||ex.text.slice(target.start,target.end)!==target.original)return;
 const hit={...checked.hit,start:target.start,end:target.end,written:target.original,inferred_name:checked.name,
  page:target.page,key:target.page+"-"+target.start,form:"alternative",match_method:"manual-ocr",uncertain:false};
 const list=(corrections.get(entry.number)||[]).filter(h=>h.end<=hit.start||h.start>=hit.end);list.push(hit);corrections.set(entry.number,list);
 Object.assign(correctionRecords,checked.records);Object.assign(data.records,checked.records);
 entry.matches=applyDocumentCorrections(entry.matches,[hit],h=>ocrRects(ex,h,entry.viewport,measure));
 data.hits=pages.flatMap(e=>e.matches.map(m=>m.hit));updateOverlays(entry);updateSummary();
 $("ocr-correction-dialog").close();$("ocr-status").textContent="Corrected this occurrence in the current document. The PDF and global taxonomy are unchanged.";
});
$("ocr-cancel").addEventListener("click",()=>{$("ocr-correction-dialog").close();checkedCorrection=null;correctionTarget=null;});

function setFilter(next) {
  filter = next;
  focus = null;
  preview.hide();
  for (const entry of pages) updateOverlays(entry);
  updateToolbar();
}

function releaseCanvas(entry) {
  if(entry.rendering)return;
  entry.canvas.width=0;entry.canvas.height=0;entry.renderedVersion=-1;
  clearOcrLayer(entry);
  entry.page.cleanup?.();
  if(!entry.renderError)setRenderNotice(entry,"Waiting for this page…");
}
function setRenderNotice(entry,text,retry=false){
  entry.renderNotice.hidden=!text;entry.renderNotice.replaceChildren(document.createTextNode(text));
  entry.renderNotice.classList.toggle("render-warning",!!entry.renderWarning&&!entry.renderError);
  if(retry){
    const button=make("button");button.textContent="Retry page";
    button.addEventListener("click",()=>reloadPage(entry));
    entry.renderNotice.append(button);
  }
}
async function renderEntry(entry){
  const active=token,version=renderVersion;
  if(!pages.includes(entry)||entry.renderError)return false;
  if(entry.renderedVersion===version&&entry.canvas.width&&!entry.renderError){if(!printing)void ensureOcrLayer(entry);return true;}
  const viewport=entry.page.getViewport({scale});
  let ratio=canvasPixelRatio(viewport.width,viewport.height,Math.min(profile.deviceRatio,window.devicePixelRatio||1),profile.maxPixels);
  setRenderNotice(entry,"Rendering page "+entry.number+"…");
  entry.renderError=false;entry.renderWarning=false;
  updateToolbar();
  for(let attempt=0;attempt<2;attempt++){
    try{
      entry.canvas.width=Math.max(1,Math.floor(viewport.width*ratio));
      entry.canvas.height=Math.max(1,Math.floor(viewport.height*ratio));
      entry.canvas.style.width=viewport.width+"px";entry.canvas.style.height=viewport.height+"px";
      const ctx=entry.canvas.getContext("2d",{alpha:false});
      if(!ctx)throw new Error("Canvas is unavailable");
      const render=entry.page.render({canvasContext:ctx,viewport,
        transform:ratio===1?undefined:[ratio,0,0,ratio,0,0]});
      entry.rendering=render;
      await render.promise;
      if(active!==token||version!==renderVersion)return false;
      if(ctx.isContextLost?.())throw new Error("Page canvas lost its rendering context");
      if(sampleWhite(entry.canvas,()=>document.createElement("canvas"))){
        const health=await inspectBlankPage(entry.page,pdfjs.OPS);
        if(active!==token||version!==renderVersion)return false;
        if(health.missing)throw new Error("PDF image decoding failed ("+health.missing+" image layers missing; reload this page or open Original PDF)");
        if(health.imageCount)entry.renderWarning=true;
      }
      entry.renderedVersion=version;
      setRenderNotice(entry,entry.renderWarning?"This scanned page appears blank. ": "",entry.renderWarning);
      if(currentPage()===entry)updateToolbar();
      if(!printing)void ensureOcrLayer(entry);
      return true;
    }catch(error){
      entry.renderedVersion=-1;
      if(error.name==="RenderingCancelledException"||active!==token||version!==renderVersion)return false;
      entry.canvas.width=0;entry.canvas.height=0;ratio/=2;
      entry.page.cleanup?.();
      if(attempt===1){entry.renderError=true;setRenderNotice(entry,"Page could not be rendered: "+(error.message||"unknown error")+". ",true);if(currentPage()===entry)updateToolbar();}
    }finally{entry.rendering=null;}
  }
  return false;
}
const renderQueue=createRenderQueue({render:renderEntry,release:releaseCanvas,cancel:entry=>entry.rendering?.cancel(),maxConcurrent:2,maxCached:3});
function ensureRendered(entry){
  renderQueue.setDesired([entry,pages[entry.number-2],pages[entry.number]].filter(Boolean).slice(0,profile.maxCached));
  return renderQueue.request(entry,0);
}
function reloadPage(entry=currentPage()){
  if(!entry||printing)return;
  entry.renderError=false;entry.renderWarning=false;
  // Cancel previous work before repainting; retry the same retained PDF page.
  renderVersion++;renderQueue.reset();
  entry.renderedVersion=-1;setRenderNotice(entry,"Reloading page…");
  void ensureRendered(entry);
}
function configureRenderProfile(){
  profile=renderProfile(largeMode,totalPages);
  renderQueue.configure(profile);
}
function scheduleVisible(){
  if(renderFrame!==undefined)return;
  renderFrame=requestAnimationFrame(()=>{
    renderFrame=undefined;
    if(printing)return;
    const anchor=currentPage();if(!anchor)return;
    // The current page and adjacent pages are enough for smooth reading.
    // A scroll/jump supersedes older offscreen requests.
    const ordered=[anchor,...[...visibleEntries].filter(e=>e!==anchor).sort((a,b)=>Math.abs(a.number-anchor.number)-Math.abs(b.number-anchor.number)),
      pages[anchor.number-2],pages[anchor.number]].filter(Boolean);
    const desired=[...new Set(ordered)].slice(0,profile.maxCached);renderQueue.setDesired(desired);
    for(const entry of pages)if(entry.ocrData&&!desired.includes(entry)&&!entry.rendering)clearOcrLayer(entry);
    if(ocrView==="text"&&anchor.renderError)void ensureOcrLayer(anchor);
  });
}

function sizeEntry(entry) {
  entry.element.style.width = entry.viewport.width * scale + "px";
  entry.label.style.width = entry.viewport.width * scale + "px";
  entry.element.style.height = entry.viewport.height * scale + "px";
  updateOverlays(entry);
}

function addPage(page, number) {
  const viewport = page.getViewport({scale: 1});
  const element = make("div", "pdf-page");
  const canvas = make("canvas");
  canvas.width = 0;
  canvas.height = 0;
  const overlay = make("div", "pdf-overlay");
  const label = make("div", "pdf-number");
  const pageText = make("span");
  pageText.textContent = "Page " + number;
  const count = make("span", "page-count");
  count.hidden = true;
  label.append(pageText, count);
  const renderNotice=make("div","render-notice");renderNotice.textContent="Waiting for this page…";
  const ocrLayer=make("div","pdf-ocr-layer");ocrLayer.dataset.emptyLabel=globalThis.fthI18n?.t("Embedded OCR unavailable or loading…")??"Embedded OCR unavailable or loading…";ocrLayer.dataset.mode=ocrView;
  element.append(canvas, ocrLayer, overlay, renderNotice);
  $("pages").append(label, element);
  const entry = {page, number, element, canvas, overlay, label, count, viewport, renderNotice,ocrLayer,ocrEpoch:0,ocrMarks:[],matches: [], renderedVersion: -1};
  if (number === 1 && fit) {
    scale = fitScale(viewport.width);
    updateZoomLabel();
  }
  element.dataset.page = number;
  sizeEntry(entry);
  pages.push(entry);
  observer.observe(element);
  if(number===1)scheduleVisible();
  return entry;
}

function setupObserver() {
  observer?.disconnect();visibleEntries.clear();
  observer = new IntersectionObserver(events => {
    for(const event of events){
      const entry=pages[Number(event.target.dataset.page)-1];
      if(!entry||entry.element!==event.target)continue;
      if(event.isIntersecting)visibleEntries.add(entry);else visibleEntries.delete(entry);
    }
    scheduleVisible();
  }, {root: $("pdf-scroll"), rootMargin:"300px"});
}

function setFocus(id, key) {
  focus = id;
  preview.hide();
  for (const entry of pages) updateOverlays(entry);
  if (id !== null) jumpTo(key || visibleHits().find(hit => inGroup(hit, id, data.records))?.key);
}

function jumpTo(key) {
  if (!key) return;
  const hit = data.hits.find(candidate => candidate.key === key);
  const entry = hit && pages[hit.page - 1];
  if (!entry) return;
  const mark = [...entry.overlay.children].find(element => element.dataset.key === key);
  const behavior=Math.abs((currentPage()?.number||1)-entry.number)>2?"instant":"smooth";
  if (mark) mark.scrollIntoView({block: "center", inline: "nearest", behavior});
  else entry.element.scrollIntoView({block: "center", behavior});
  ensureRendered(entry);
}

async function openPdf(sourceBytes, filename) {
  const active = ++token;
  matchRevision++;
  pdfReady=false;needsRescan=false;rescanning=false;
  globalThis.CSS?.highlights?.delete("fth-ocr-session");corrections.clear();for(const k of Object.keys(correctionRecords))delete correctionRecords[k];userHighlights.clear();ocrFindResults=[];ocrFindIndex=-1;ocrSearchRange=null;savedSelection=null;ocrTextBytes=0;ocrSearchSerial++;
  ocrReturn=null;$("ocr-return").disabled=true;showReturnJump(null);$("ocr-search").value="";badgesForced.clear();
  $("ocr-find-status").textContent="";$("ocr-status").textContent="Select text directly on the PDF. No fresh OCR is performed.";
  observer?.disconnect();
  renderQueue.reset();visibleEntries.clear();
  const previousTask = documentLoadingTask;
  documentLoadingTask = null;
  documentSource = null;
  // Cancel parsing as well as rendering, even when the previous PDF was
  // still negotiating its worker. Await disposal before opening the next.
  if (previousTask) {
    documentDisposal = Promise.all([documentDisposal, previousTask.destroy().catch(() => {})]);
  }
  const previousDisposal = documentDisposal;
  focus = null;
  preview.hide();
  pages = [];
  totalPages = 0;configureRenderProfile();
  $("page-number").value = 1;
  $("page-number").disabled = true;
  $("page-total").textContent = "/ 0";
  bytes = sourceBytes;
  $("original").disabled = false;
  $("document-name").dataset.noI18n="";
  $("document-name").textContent = filename;
  $("document-name").title = filename;
  $("pages").replaceChildren();
  $("pdf-scroll").scrollTop=0;outlinePages=[];pageMap=null;$("pdf-bookmarks").hidden=true;$("pdf-bookmark-list").replaceChildren();
  $("pdf-empty").hidden = true;
  showPdfLoading("Opening PDF…", filename);
  $("export").disabled = true;
  data = {state: "scanning", hits: [], records: {}, title: filename};
  document.title = filename + " · Fish Taxonomy";
  summary.resetPage();
  updateSummary();
  showStatus("Opening PDF…");
  setupObserver();

  try {
    await previousDisposal;
    if (active !== token) return;
    const loading = documentLoadingTask = pdfjs.getDocument(localPdfOptions(bytes.slice()));
    const pdf = await loading.promise;
    if (active !== token) return; // Replacement already disposes this loading task.
    documentSource = pdf;
    totalPages = pdf.numPages;configureRenderProfile();
    const pageLabels = await pdf.getPageLabels().catch(() => null);
    if (active !== token) return;
    pageMap = buildPageNumberMap(pageLabels, [], totalPages);
    void loadOutline(pdf,active);
    $("page-total").textContent = "/ " + totalPages;
    $("page-number").max = totalPages;
    $("page-number").disabled = false;
    let textCharacters = 0;
    let context={};
    const scanOptions={...matching,pdfMode,sequence:true};
    const startedRevision=matchRevision;
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number);
      if (active !== token) return;
      const entry = addPage(page, number);
      if(number===1){await ensureRendered(entry);if(active!==token)return;hidePdfLoading(false);}
      const content = await page.getTextContent();
      if (active !== token) return;
      const extracted=extractText(content,entry.viewport);
      const {text,spans}=extracted;
      entry.textData=totalPages<=150?{...extracted,styles:content.styles}:null;
      entry.marginLines=extractPageMarginLines(extracted);
      rememberOcrText(entry,text);
      textCharacters += text.trim().length;
      if (text.trim()) {
        const response = await chrome.runtime.sendMessage(pdfMatchRequest(extracted,scanOptions,context));
        if (active !== token) return;
        if (!response?.results || response.error) throw new Error(response?.error || "Name matching unavailable");
        const merged=mergePdfMatch(extracted,response);
        context=merged.context;
        Object.assign(data.records, merged.records);
        for (const original of merged.hits) {
          const hit = {...original, page: number, key: number + "-" + original.start};
          const rects = rectangles(spans, hit, entry.viewport, content.styles,
            pdfjs.Util.transform, measure);
          data.hits.push(hit);
          entry.matches.push({hit, rects});
        }
        if(entry.matches.length)entry.textRects=rectangles(spans.slice(0,1200),{start:0,end:text.length},entry.viewport,content.styles,pdfjs.Util.transform,measure);
        const idxInfo=extractIndexCandidates(extracted,number);
        if(idxInfo.isIndexPage){
          entry.isIndexPage=true;
          entry.indexBlocks=extracted.blocks.map(b=>({text:b.text,offset:b.offset,kind:b.kind}));
          entry.indexCandidates=idxInfo.candidates.map(c=>({
            ...c,
            pageRefs:(c.pageRefs||[{printedPage:c.printedPage,numStart:c.numStart,numEnd:c.numEnd}]).map(r=>({
              ...r,
              rects:rectangles(spans,{start:r.numStart,end:r.numEnd},entry.viewport,content.styles,pdfjs.Util.transform,measure),
            })),
            epRects:c.isLinkOnly?[]:rectangles(spans,{start:c.epStart,end:c.epEnd},entry.viewport,content.styles,pdfjs.Util.transform,measure),
          }));
          if(pageMap?.confident)entry.indexLinks=resolveIndexLinks(entry.indexCandidates,pageMap,number,totalPages);
        }
        entry.bodyHeadings=extractBodyHeadings(extracted,number,entry.matches,data.records).map(h=>({
          ...h,
          rects:rectangles(spans,{start:h.start,end:h.end},entry.viewport,content.styles,pdfjs.Util.transform,measure),
        }));
        updateOverlays(entry);
      }
      if(!entry.rendering&&!entry.canvas.width)page.cleanup?.();
      data.progress = number;
      data.total = pdf.numPages;
      if (number === 1 || number % 5 === 0 || number === pdf.numPages) updateSummary();
      showStatus("Scanning page " + number + " of " + pdf.numPages + "…");
      scheduleVisible();
      await new Promise(resolve => setTimeout(resolve, 0));
    }
    if (active !== token) return;
    if (!pageMap?.confident) {
      pageMap = buildPageNumberMap(null, pages.map(e => ({page: e.number, ...(e.marginLines || {})})), totalPages);
      if (pageMap.confident) {
        for (const entry of pages) {
          if (entry.isIndexPage && entry.indexCandidates?.length) {
            entry.indexLinks = resolveIndexLinks(entry.indexCandidates, pageMap, entry.number, totalPages);
            updateOverlays(entry);
          }
        }
      }
    }
    if (!needsRescan && startedRevision === matchRevision) {
      await applyCrossReferencesTo(data, active, startedRevision);
      if (active !== token) return;
    }
    hidePdfLoading(false);
    data.state = "ready";
    pdfReady=true;
    data.note = textCharacters ? "" : "This PDF has no readable text layer. Use an OCR-processed copy.";
    updateSummary();
    showStatus(textCharacters ? "" : data.note);
    updateToolbar();
    if(needsRescan||startedRevision!==matchRevision) void rescanPdf();
  } catch (error) {
    if (active !== token) return;
    if (!documentSource) {
      const failedTask = documentLoadingTask;
      documentLoadingTask = null;
      if (failedTask) documentDisposal = Promise.all([documentDisposal, failedTask.destroy().catch(() => {})]);
    }
    data.state = "error";
    data.error = error.message;
    hidePdfLoading(true);
    updateSummary();
    showStatus("Unable to open or scan the PDF: " + error.message, true);
  }
}

async function applyCrossReferencesTo(state,activeToken,checkRevision=null){
  if(!pageMap?.confident||!matching.context||pdfMode==="strict")return;
  const indexPages=[],bodyPages=[];
  for(const entry of pages){
    if(entry.isIndexPage&&entry.indexCandidates?.length){
      indexPages.push({page:entry.number,blocks:entry.indexBlocks||[],candidates:entry.indexCandidates,matches:entry.matches});
    }
    const speciesHits=entry.matches.map(m=>m.hit).filter(h=>h.ids?.some(id=>state.records[id]?.rank==="species")).map(h=>{
      const parts=String(h.inferred_name||h.written||"").trim().split(/\s+/);
      return {ids:h.ids,writtenGenus:parts[0]||"",writtenEpithet:parts[1]||""};
    });
    const headings=(entry.bodyHeadings||[]).map(h=>{
      const overlapping=entry.matches.map(m=>m.hit).filter(m=>m.start<h.end&&m.end>h.start&&m.ids?.some(id=>state.records[id]?.rank==="species"));
      const hitIds=[...new Set(overlapping.flatMap(m=>m.ids).filter(id=>state.records[id]?.rank==="species"))];
      return {...h,hitIds,resolved:overlapping.some(m=>!m.uncertain)};
    });
    if(headings.length||speciesHits.length)bodyPages.push({page:entry.number,headings,speciesHits});
  }
  if(!indexPages.length||!bodyPages.length)return;
  const xref=await crossReferenceIndexAndBody({
    indexPages,bodyPages,pageMap,records:state.records,
    resolveOcrHeadings:async queries=>{
      if(!queries.length)return {results:[],records:{}};
      const res=await chrome.runtime.sendMessage({
        type:"match-text",blocks:queries,
        options:{...matching,pdfMode:"ocr",context:true,quotes:false},context:{},
      });
      if(res?.error)throw new Error(res.error);
      return res;
    },
  });
  if(activeToken!==token||(checkRevision!==null&&checkRevision!==matchRevision))return;
  Object.assign(state.records,xref.extraRecords||{});
  const touched=new Set();
  for(const [pageNo,hitsList] of [...xref.indexHitsByPage.entries(),...xref.bodyHitsByPage.entries()]){
    const entry=pages[pageNo-1];if(!entry)continue;
    const existing=entry.matches.map(m=>m.hit),manual=corrections.get(pageNo)||[];
    for(const xh of hitsList){
      if(existing.some(h=>h.start<xh.end&&h.end>xh.start)||manual.some(h=>h.start<xh.end&&h.end>xh.start))continue;
      if(!xh.rects?.length)continue;
      const {rects,...hit}=xh;
      entry.matches.push({hit,rects});state.hits.push(hit);touched.add(entry);
    }
    if(touched.has(entry))entry.matches.sort((a,b)=>a.hit.start-b.hit.start);
  }
  if(touched.size){
    state.hits.sort((a,b)=>a.page-b.page||a.start-b.start);
    for(const entry of touched)updateOverlays(entry);
  }
}

async function rescanPdf() {
  if(!pdfReady||!pages.length||rescanning){needsRescan=true;return;}
  const active=token,revision=matchRevision, options={...matching,pdfMode,sequence:true};
  rescanning=true;needsRescan=false;updateToolbar();
  const next={...data,hits:[],records:{}};
  let context={};
  const matches=[];
  try {
    for(const entry of pages) {
      if(active!==token||revision!==matchRevision)return;
      let extracted=entry.textData;
      if(!extracted){
        const content=await entry.page.getTextContent();if(active!==token||revision!==matchRevision)return;
        extracted={...extractText(content,entry.viewport),styles:content.styles};
      }
      const {text,spans,styles}=extracted;
      let list=[];
      if(text.trim()){
        const result=await chrome.runtime.sendMessage(pdfMatchRequest(extracted,options,context));
        if(active!==token||revision!==matchRevision)return;
        if(result?.error||!result?.results)throw new Error(result?.error||"Name matching unavailable");
        const merged=mergePdfMatch(extracted,result);
        context=merged.context;
        Object.assign(next.records,merged.records);
        for(const original of merged.hits){
          const hit={...original,page:entry.number,key:entry.number+"-"+original.start};
          const rects=rectangles(spans,hit,entry.viewport,styles,pdfjs.Util.transform,measure);
          list.push({hit,rects});
        }
      }
      if(!entry.rendering&&!entry.canvas.width)entry.page.cleanup?.();
      list=applyDocumentCorrections(list,corrections.get(entry.number),h=>ocrRects(extracted,h,entry.viewport,measure));
      next.hits.push(...list.map(m=>m.hit));
      if(list.length&&!entry.textRects)entry.textRects=rectangles(extracted.spans.slice(0,1200),{start:0,end:extracted.text.length},entry.viewport,extracted.styles,pdfjs.Util.transform,measure);
      matches.push(list);
      showStatus("Updating matches · "+entry.number+" / "+totalPages);
      await new Promise(resolve=>setTimeout(resolve,0));
    }
    if(active!==token||revision!==matchRevision)return;
    focus=null;preview.hide();Object.assign(next.records,correctionRecords);data=next;
    pages.forEach((entry,i)=>{entry.matches=matches[i];updateOverlays(entry);});
    await applyCrossReferencesTo(data,active,revision);
    if(active!==token||revision!==matchRevision)return;
    updateSummary();showStatus("");
  }catch(error){if(active===token)showStatus("Unable to update matches: "+error.message,true);}
  finally{
    if(active===token){
      rescanning=false;updateToolbar();
      if(needsRescan||revision!==matchRevision)void rescanPdf();
    }
  }
}

function formatMb(size) {
  return (size / 1048576).toFixed(1) + " MB";
}
function showPdfLoading(title, detail, progress = null) {
  const tr = key => globalThis.fthI18n?.t?.(key) ?? key;
  $("pdf-empty").hidden = true;
  $("pdf-loading").hidden = false;
  $("pdf-loading-title").textContent = tr(title);
  const info = $("pdf-loading-detail");
  if (detail && (detail === "Preparing document…" || detail === "Reading local PDF…")) {
    delete info.dataset.noI18n;
    info.textContent = tr(detail);
  } else {
    info.dataset.noI18n = "";
    info.textContent = detail || "";
  }
  const bar = $("pdf-loading-progress");
  if (progress && progress.total > 0) {
    bar.max = progress.total;
    bar.value = Math.min(progress.loaded, progress.total);
  } else {
    bar.removeAttribute("value");
    bar.removeAttribute("max");
  }
}
function hidePdfLoading(restoreEmptyIfNone = false) {
  $("pdf-loading").hidden = true;
  if (restoreEmptyIfNone && !pages.length) $("pdf-empty").hidden = false;
}

async function loadLocal(file) {
  if (!file) return;
  const request = ++openRequest;
  showStatus("Reading " + file.name + "…");
  showPdfLoading("Opening PDF…", file.name);
  try {
    const contents = new Uint8Array(await file.arrayBuffer());
    if (request === openRequest) await openPdf(contents, file.name);
  } catch (error) {
    if (request === openRequest) {
      hidePdfLoading(true);
      showStatus(error.message, true);
    }
  }
}

const pdfAccess=createPdfAccessState(chrome);
async function loadWebPdf(raw, requestAccess=false) {
  const request=++openRequest;
  try {
    const url=new URL(raw), pattern=pdfOrigin(url.href);
    if(!pattern)throw new Error("Use an HTTP or HTTPS PDF URL without embedded credentials.");
    // Only a deliberate submit may request optional site access. Automatic
    // launches merely check permissions already granted in the popup.
    const allowed=await (requestAccess?pdfAccess.requestOnClick(url.href):pdfAccess.check(url.href));
    if(!allowed){
      $("web-form").hidden=false;
      showStatus(requestAccess?"Site access was declined. Open a local copy instead.":"Choose Open to grant access to this PDF site.",requestAccess);
      return;
    }
    const filename=decodeURIComponent(url.pathname.split("/").pop()||"document.pdf");
    showStatus("Downloading PDF…");
    showPdfLoading("Downloading PDF…",filename);
    const response=await fetch(url.href,{credentials:"omit",redirect:"error"});
    if(!response.ok)throw new Error("HTTP "+response.status);
    let contents;
    if(response.body?.getReader){
      const total=Number(response.headers.get("content-length"))||0;
      const reader=response.body.getReader();
      const chunks=[];
      let loaded=0;
      while(true){
        const {done,value}=await reader.read();
        if(request!==openRequest){await reader.cancel().catch(()=>{});return;}
        if(done)break;
        chunks.push(value);
        loaded+=value.byteLength;
        const sizeLabel=total>0?formatMb(loaded)+" / "+formatMb(total):formatMb(loaded);
        showPdfLoading("Downloading PDF…",filename+" · "+sizeLabel,total>0?{loaded,total}:null);
      }
      contents=new Uint8Array(loaded);
      let offset=0;
      for(const chunk of chunks){contents.set(chunk,offset);offset+=chunk.byteLength;}
    }else{
      contents=new Uint8Array(await response.arrayBuffer());
    }
    if(request!==openRequest)return;
    $("web-form").hidden=true;
    await openPdf(contents,filename);
  }catch(error){
    if(request!==openRequest)return;
    hidePdfLoading(true);
    pdfAccess.invalidate();
    $("web-form").hidden=false;
    showStatus("Unable to open the URL: "+error.message+". You can download the PDF and open the local copy.",true);
  }
}
function openUrl(event){event.preventDefault();void loadWebPdf($("url").value,true);}

function fitScale(width) {
  const viewport = $("pdf-scroll");
  const style = getComputedStyle(viewport);
  const padding = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
  return Math.max(.25, Math.min(2.5, Math.floor((viewport.clientWidth - padding - 4) / width * 100) / 100));
}

function updateZoomLabel() {
  $("zoom-label").textContent = Math.round(scale * 100) + "%";
  $("fit-width").setAttribute("aria-pressed", String(fit));
}

function currentPage() {
  if (!pages.length) return null;
  const viewport = $("pdf-scroll").getBoundingClientRect();
  const point = viewport.top + viewport.height * .25;
  let low = 0, high = pages.length - 1;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (pages[middle].element.getBoundingClientRect().bottom < point) low = middle + 1;
    else high = middle;
  }
  return pages[low];
}

function zoomTo(next) {
  next = Math.max(.25, Math.min(2.5, Math.round(next * 100) / 100));
  if (next === scale) {updateZoomLabel(); return;}
  const anchor = currentPage();
  const scroll = $("pdf-scroll");
  const offset = anchor ? anchor.element.getBoundingClientRect().top - scroll.getBoundingClientRect().top : 0;
  scale = next;
  updateZoomLabel();
  preview.hide();
  renderVersion++;
  renderQueue.reset();
  for (const entry of pages) {
    entry.renderError=false;entry.renderWarning=false;
    if (entry.rendering) entry.rendering.cancel();
    else { entry.canvas.width = 0; entry.canvas.height = 0; }
    sizeEntry(entry);
  }
  if (anchor) scroll.scrollTop += anchor.element.getBoundingClientRect().top - scroll.getBoundingClientRect().top - offset;
  setupObserver();
  for (const entry of pages) observer.observe(entry.element);
  scheduleVisible();
}

function zoom(delta) {
  fit = false;
  zoomTo(scale + delta);
}

function fitWidth() {
  fit = true;
  if (pages.length) zoomTo(fitScale(pages[0].viewport.width));
  else updateZoomLabel();
}

function toggleMatches(show,remember=true) {
  if(show&&readingMode&&remember)setReadingMode(false);
  $("pdf-sidebar").hidden = !show;
  if(remember)void chrome.storage.local.set({pdfMatchesVisible:show}).catch(()=>{});
  $("toggle-matches").setAttribute("aria-pressed", String(show));
  if (fit) requestAnimationFrame(fitWidth);
}

function setReadingMode(on){
  if(on===readingMode)return;
  if(on){
    readingModeRestore={matches:!$("pdf-sidebar").hidden,ocr:!$("ocr-tools").hidden};
    readingMode=true;toggleMatches(false,false);showOcrTools(false);
  }else{
    readingMode=false;
    toggleMatches(readingModeRestore?.matches??true,false);showOcrTools(!!readingModeRestore?.ocr);
    readingModeRestore=null;
  }
  document.body.classList.toggle("pdf-reading-mode",on);
  $("pdf-reading-mode").setAttribute("aria-pressed",String(on));
  $("pdf-reading-mode").textContent=on?"Exit reading mode":"Reading mode";
}
$("pdf-reading-mode").addEventListener("click",()=>setReadingMode(!readingMode));
async function loadOutline(pdf,active){
  try{
    const tree=await pdf.getOutline();if(active!==token||!tree?.length)return;
    const list=$("pdf-bookmark-list");list.replaceChildren();
    for(const item of (function flatten(nodes,depth=0){return nodes.flatMap(n=>[{...n,depth},...flatten(n.items||[],depth+1)]);})(tree)){
      if(!item.dest)continue;
      const index=outlinePages.length;outlinePages.push(item.dest);
      const opt=make("option");opt.value=String(index);opt.textContent="  ".repeat(Math.min(4,item.depth))+item.title;list.append(opt);
    }
    $("pdf-bookmarks").hidden=!outlinePages.length;
  }catch{}
}
$("pdf-bookmark-list").addEventListener("change",async()=>{
  const active=token;try{
    let dest=outlinePages[Number($("pdf-bookmark-list").value)];
    if(typeof dest==="string")dest=await documentSource.getDestination(dest);
    if(!Array.isArray(dest))return;
    const number=typeof dest[0]==="number"?dest[0]+1:(await documentSource.getPageIndex(dest[0]))+1;
    if(active!==token)return;$("page-number").value=number;goToPage();
  }catch{}
});
$("pdf-prev").addEventListener("click",()=>{$("page-number").value=Math.max(1,Number($("page-number").value)-1);goToPage();});
$("pdf-next").addEventListener("click",()=>{$("page-number").value=Math.min(totalPages||1,Number($("page-number").value)+1);goToPage();});
$("pdf-panel-side").addEventListener("change",()=>chrome.storage.local.set({pdfPanelSide:$("pdf-panel-side").value}));
function setPanelSide(side){const right=side==="right";$("pdf-sidebar").classList.toggle("right",right);$("pdf-panel-side").value=right?"right":"left";}
function goToPage() {
  const requested = Math.max(1, Math.min(totalPages || 1, Number($("page-number").value) || 1));
  $("page-number").value = requested;
  const page = pages[requested - 1];
  if (page) {const behavior=Math.abs((currentPage()?.number||1)-page.number)>2?"instant":"smooth";summary.setPage(page.number);page.element.scrollIntoView({block: "start", behavior});void ensureRendered(page);updateToolbar();}
}

let scrollFrame;
$("pdf-scroll").addEventListener("scroll", () => {
  if (scrollFrame !== undefined) return;
  scrollFrame = requestAnimationFrame(() => {
    scrollFrame = undefined;
    const page = currentPage();
    if (page && document.activeElement !== $("page-number")) $("page-number").value = page.number;
    if(page)summary.setPage(page.number);
    updateToolbar();scheduleVisible();
  });
});

let resizeFrame;
new ResizeObserver(() => {
  if (!fit || resizeFrame !== undefined) return;
  resizeFrame = requestAnimationFrame(() => { resizeFrame = undefined; if (fit) fitWidth(); });
}).observe($("pdf-scroll"));

function openOriginal() {
  if (!bytes) return;
  const url = URL.createObjectURL(new Blob([bytes], {type: "application/pdf"}));
  window.open(url, "_blank", "noopener,noreferrer");
  setTimeout(() => URL.revokeObjectURL(url), 120000);
}

async function printPdf(){
  if(!pdfReady||printing)return;
  const pixels=pages.reduce((sum,entry)=>sum+entry.viewport.width*entry.viewport.height*scale*scale*Math.min(2,window.devicePixelRatio||1)**2,0);
  if(pages.length>100||pixels>100000000){openOriginal();showStatus("Large document opened in Chrome's original PDF viewer for printing.");return;}
  printing=true;renderQueue.reset();observer?.disconnect();updateToolbar();
  const active=token;
  showStatus("Preparing pages for printing…");
  try{
    await renderQueue.settled();
    for(const entry of pages){
      if(active!==token)return;
      entry.renderError=false;
      entry.element.style.setProperty("--print-ratio",entry.viewport.width+" / "+entry.viewport.height);
      await renderEntry(entry);
      if(!entry.canvas.width||entry.renderedVersion!==renderVersion)throw new Error("Page not rendered");
    }
    if(active===token){document.body.classList.add("printing");window.print();}
  }catch(error){showStatus("Print unavailable; opening the original PDF.",true);openOriginal();}
  finally{
    document.body.classList.remove("printing");
    printing=false;updateToolbar();if(active===token){for(const e of pages)releaseCanvas(e);setupObserver();pages.forEach(e=>observer.observe(e.element));scheduleVisible();showStatus("");}
  }
}

const exportControls=createPdfExportControls(document,()=>({hits:data.hits,records:data.records,filter}));
function showExportDialog(){
  if($("export").disabled)return;
  const select=$("export-primary-provider"),chosen=select.value;
  select.replaceChildren(new Option("Use my preferred reference","preferred"),new Option("Catalogue of Life","col"));
  for(const p of pdfPackIndex.packs){const opt=new Option(p.title,"pack:"+p.pack_id);opt.dataset.noI18n="";select.append(opt);}
  if([...select.options].some(o=>o.value===chosen))select.value=chosen;
  $("export-pack-option").hidden=!pdfPackIndex.packs.length;
  globalThis.fthI18n?.apply(select);
  if(!$("pdf-export-dialog").open){exportControls.open(currentPage()?.number||1,totalPages);$("pdf-export-dialog").showModal();}
}
async function exportPdf(event) {
  event.preventDefault();
  if($("export").disabled)return;
  const active=token,filename=data.title;
  const opts=exportControls.read();
  if(opts.csv){
    const records=Object.fromEntries(Object.entries(data.records).map(([id,r])=>[id,pdfPackIndex.decorate(r)]));
    const hits=pdfExportHits(data.hits,records,opts);
    const csv=documentCsv(hits,records,{title:filename,mentions:opts.mentions,includeReview:opts.review,packIndex:pdfPackIndex,basinMapDoc:summary.getBasinMapDoc?.()||null});
    const url=URL.createObjectURL(new Blob(["\ufeff",csv],{type:"text/csv;charset=utf-8"})),anchor=make("a");
    anchor.href=url;anchor.download=documentExportFilename(filename,"csv",{page:opts.start===opts.end?opts.start:undefined});
    anchor.click();setTimeout(()=>URL.revokeObjectURL(url),15000);
    $("pdf-export-dialog").close();showStatus("CSV downloaded.");return;
  }
  $("pdf-export-dialog").close();exporting=true;updateToolbar();showStatus("Preparing PDF…");
  try{
    const result=await buildResearchPdf(PDFLib,bytes,pages,Object.fromEntries(Object.entries(data.records).map(([id,r])=>[id,pdfPackIndex.decorate(r)])),opts,
      (done,total)=>{if(active===token)showStatus("Preparing PDF · "+done+" / "+total);},()=>active!==token);
    if(active!==token)return;
    const blob=new Blob([result.bytes],{type:"application/pdf"}),url=URL.createObjectURL(blob),anchor=make("a");
    anchor.href=url;anchor.download=documentExportFilename(filename,"pdf",{kind:opts.sidebar?"taxonomy-research":"taxonomy-linked"});
    anchor.click();setTimeout(()=>URL.revokeObjectURL(url),15000);
    showStatus("Downloaded "+result.outputPages+" pages · "+result.added+" new reference links"+(result.skipped?" · "+result.skipped+" existing links preserved":""));
  }catch(error){if(active===token)showStatus(pdfExportErrorMessage(error),true);}
  finally{exporting=false;if(active===token)updateToolbar();}
}
$("pdf-export-form").addEventListener("submit",exportPdf);
$("export-cancel").addEventListener("click",()=>$("pdf-export-dialog").close());
globalThis.fthI18n?.onChange(()=>{if($("pdf-export-dialog").open)exportControls.paint();});
$("local").addEventListener("click", () => $("file").click());
$("empty-open").addEventListener("click", () => $("file").click());
$("file").addEventListener("change", event => {
  loadLocal(event.target.files[0]);
  event.target.value = "";
});
$("web-toggle").addEventListener("click", () => {
  $("web-form").hidden = !$("web-form").hidden;
  if (!$("web-form").hidden) $("url").focus();
});
$("url-close").addEventListener("click", () => $("web-form").hidden = true);
$("web-form").addEventListener("submit", openUrl);
$("url").addEventListener("change",()=>void pdfAccess.check($("url").value));
$("zoom-out").addEventListener("click", () => zoom(-.25));
$("zoom-in").addEventListener("click", () => zoom(.25));
$("fit-width").addEventListener("click", fitWidth);
$("page-number").addEventListener("change", goToPage);
$("page-number").addEventListener("keydown", event => { if (event.key === "Enter") { goToPage(); event.target.blur(); } });
$("toggle-matches").addEventListener("click", () => toggleMatches($("pdf-sidebar").hidden));
$("close-matches").addEventListener("click", () => toggleMatches(false));
$("original").addEventListener("click", openOriginal);
$("original").title = "Open the original PDF in Chrome to view or print";
$("export").addEventListener("click", showExportDialog);
const menus=[...document.querySelectorAll(".pdf-header .pdf-options")];
for(const menu of menus)menu.addEventListener("toggle",()=>{if(menu.open)for(const other of menus)if(other!==menu)other.open=false;});
document.addEventListener("pointerdown",event=>{for(const menu of menus)if(menu.open&&!menu.contains(event.target))menu.open=false;});
document.addEventListener("keydown",event=>{if(event.key==="Escape")for(const menu of menus)menu.open=false;});
for(const id of ["local","web-toggle","original","print","pdf-reload-page"])$(id).addEventListener("click",()=>{for(const menu of menus)menu.open=false;});
$("print").addEventListener("click",printPdf);
$("pdf-scroll").addEventListener("dragover", event => {
  if (event.dataTransfer.types.includes("Files")) { event.preventDefault(); $("pdf-scroll").classList.add("dragging"); }
});
$("pdf-scroll").addEventListener("dragleave", () => $("pdf-scroll").classList.remove("dragging"));
$("pdf-scroll").addEventListener("drop", event => {
  if (!event.dataTransfer.files.length) return;
  event.preventDefault();
  $("pdf-scroll").classList.remove("dragging");
  loadLocal(event.dataTransfer.files[0]);
});
function syncOptions(){
  $("pdf-large-mode").value=largeMode;
  $("pdf-match-mode").value=pdfMode;
  $("match-quotes").checked=matching.quotes;
  $("match-context").checked=matching.context;
  if($("match-common-names"))$("match-common-names").checked=matching.commonNames;
  $("pdf-higher").value=display.higher;
  $("pdf-density").value=display.density;
  $("pdf-link-style").value=display.linkStyle;
  $("pdf-auto-underline").checked=display.autoUnderline;
  $("switch-underline").checked=display.linkStyle==="underline";
}
$("pdf-auto-underline").addEventListener("change",()=>chrome.storage.local.set({displaySettings:{...display,autoUnderline:$("pdf-auto-underline").checked}}));
$("switch-underline").addEventListener("change",()=>{badgesForced.clear();chrome.storage.local.set({displaySettings:{...display,linkStyle:$("switch-underline").checked?"underline":"badge"}});});
for(const [id,key] of [["match-quotes","quotes"],["match-context","context"],["match-common-names","commonNames"]]){
  $(id)?.addEventListener("change",()=>chrome.storage.local.set({matchingSettings:{...matching,[key]:$(id).checked}}));
}
for(const [id,key] of [["pdf-higher","higher"],["pdf-density","density"],["pdf-link-style","linkStyle"]]){
  $(id).addEventListener("change",()=>chrome.storage.local.set({displaySettings:{...display,[key]:$(id).value}}));
}
$("pdf-reload-page").addEventListener("click",()=>reloadPage());
$("pdf-large-mode").addEventListener("change",()=>chrome.storage.local.set({pdfLargeMode:$("pdf-large-mode").value}));
$("pdf-match-mode").addEventListener("change",()=>chrome.storage.local.set({pdfMatchMode:$("pdf-match-mode").value}));
chrome.storage.onChanged.addListener((changes,area)=>{
  if(area!=="local")return;
  if(changes.displaySettings){
    display=normalizeDisplay(changes.displaySettings.newValue);badgesForced.clear();syncOptions();preview.hide();for(const entry of pages)updateOverlays(entry);
  }
  if(changes.pdfPanelSide)setPanelSide(changes.pdfPanelSide.newValue);
  if(changes.pdfLargeMode){largeMode=["on","off"].includes(changes.pdfLargeMode.newValue)?changes.pdfLargeMode.newValue:"auto";configureRenderProfile();syncOptions();if(pages.length)reloadPage();}
  if(changes.pdfMatchMode){pdfMode=["strict","historical","ocr"].includes(changes.pdfMatchMode.newValue)?changes.pdfMatchMode.newValue:"historical";matchRevision++;needsRescan=true;syncOptions();if(pdfReady)void rescanPdf();}
  if(changes.matchingSettings){
    matching=normalizeMatching(changes.matchingSettings.newValue);matchRevision++;needsRescan=true;syncOptions();
    if(pdfReady)void rescanPdf();
  }
  // Species codes are a pack option: re-match so codes appear or disappear.
  if(changes.highlightScope){scope=normalizeScope(changes.highlightScope.newValue);preview.hide();for(const entry of pages)updateOverlays(entry);updateSummary();}
  if(changes.referencePackRevision){matchRevision++;needsRescan=true;if(pdfReady)void rescanPdf();}
});
try{
  const stored=await chrome.storage.local.get(["displaySettings","matchingSettings","pdfMatchMode","pdfPanelSide","pdfLargeMode","highlightScope","pdfMatchesVisible"]);
  scope=normalizeScope(stored.highlightScope);toggleMatches(stored.pdfMatchesVisible!==false,false);
  display=normalizeDisplay(stored.displaySettings);matching=normalizeMatching(stored.matchingSettings);pdfMode=["strict","historical","ocr"].includes(stored.pdfMatchMode)?stored.pdfMatchMode:"historical";setPanelSide(stored.pdfPanelSide);largeMode=["on","off"].includes(stored.pdfLargeMode)?stored.pdfLargeMode:"auto";configureRenderProfile();
}catch{}
const codeSwitch=createQuickSwitches({store:getPackStore(),notify:()=>notifyPackChange(),getTab:()=>null,startScan:async()=>{},onStatus:(m,e)=>showStatus(m,e)});
void codeSwitch.refreshCodes();
const pdfPackClient=createPackClient();
void pdfPackClient.start(next=>{
  pdfPackIndex=next;
  for(const [id,record] of Object.entries(data.records))data.records[id]=next.decorate(record);
  preview.hide();for(const entry of pages)updateOverlays(entry);
  updateSummary();
});
window.addEventListener("pagehide",()=>pdfPackClient.dispose(),{once:true});
syncOptions();updateSummary();
const parameters=new URLSearchParams(location.search);
const incoming=parameters.get("url");
if(incoming){$("url").value=incoming;void loadWebPdf(incoming,false);}
else if(parameters.get("local")){
  // A file chosen with Open local PDF in the side panel.
  showPdfLoading("Opening PDF…","Reading local PDF…");
  void takeLocalPdf(parameters.get("local")).then(file=>{
    history.replaceState(null,"",location.pathname);
    if(file){const request=++openRequest;showStatus("Reading "+file.name+"…");showPdfLoading("Opening PDF…",file.name);return openPdf(file.bytes instanceof Uint8Array?file.bytes:new Uint8Array(file.bytes),file.name).catch(error=>{if(request===openRequest){hidePdfLoading(true);showStatus(error.message,true);}});}
    hidePdfLoading(true);
    showStatus("That file is no longer available. Choose Open local PDF.",true);
  }).catch(error=>{hidePdfLoading(true);showStatus(error.message,true);});
}
else if(parameters.get("open")==="url"){$("web-form").hidden=false;$("url").focus();}

document.addEventListener("fth-basinmap-updated",()=>{if(data.hits.length){preview.hide();for(const entry of pages)updateOverlays(entry);}});
const provenance=mountProvenanceFooter(document.querySelector("footer"));
window.addEventListener("pagehide",()=>provenance?.dispose(),{once:true});
