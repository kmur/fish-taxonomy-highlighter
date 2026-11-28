import {researchExport} from "./export-ui.mjs";
import {referencePresentation} from "./taxon-external-links.mjs";
import {matchExplanation} from "./document-export.mjs";
import {parseTabId,createCaptureController,exportHandoffKey} from "./web-capture.mjs";
import {codePrefix} from "./code-matcher.mjs";
import {paginate} from "./page-layout.mjs";
import {interactiveData,buildInteractiveHtml} from "./interactive-export.mjs";
import {documentExportFilename} from "./document-export.mjs";
import {USE_NOTICE,sourcesUsed,fitZoom} from "./export-provenance.mjs";
const $=id=>document.getElementById(id);
const params=new URLSearchParams(location.search),tabId=parseTabId(params.get("tab"));
if(["page","visible","selection"].includes(params.get("scope")))$("scope").value=params.get("scope");
const el=(tag,text,cls)=>{const node=document.createElement(tag);if(text!=null)node.textContent=text;if(cls)node.className=cls;return node;};
function link(label,url){const a=el("a",label);if(/^https?:\/\//i.test(url||""))a.href=url;return a;}
function groups(hits,records,review){
 const result=new Map();
 for(const h of hits){if(h.uncertain&&!review)continue;const record=records[h.ids[0]];if(!record)continue;
  const key=h.uncertain?"review:"+h.written+"|"+h.ids.join(","):h.ids[0];
  if(!result.has(key))result.set(key,{record,hit:h,hits:[]});result.get(key).hits.push(h);
 }return [...result.values()].sort((a,b)=>Number(a.hit.uncertain)-Number(b.hit.uncertain)||Number(b.record.rank==="species")-Number(a.record.rank==="species"));
}
function refCard(group,records,providers){
 const {record,hit,hits}=group,card=el("div",null,"reference");
 const name=el("strong",hit.uncertain?"REVIEW: "+hit.written:record.name+" ("+hits.length+")");if(!hit.uncertain)name.dataset.noI18n="";card.append(name);
 if(hit.uncertain){card.append(el("small","Possible: "+hit.ids.map(id=>records[id]?.name).filter(Boolean).join(" / ")),el("small",hit.review_reason||"Requires review"));return card;}
 const traits=[record.rank,record.environment_text,record.iucn_category&&"IUCN "+record.iucn_category].filter(Boolean);
 card.append(el("small",traits.join(" · ")));
 const written=[...new Set(hits.map(h=>h.written))].filter(s=>s!==record.name);
 if(written.length)card.append(el("small","As written: "+written.join(" / ")));
 card.append(el("small",[...new Set(hits.map(h=>matchExplanation(h,record)))].join("; ")));
 const refs=el("div",null,"refs");
 for(const r of referencePresentation(record,"preferred",hits).links)if(providers.includes(r.sourceKey)||r.isPack&&providers.includes("packs")){
  const a=link(r.label+(r.ref?.shared_col?" · "+r.ref.name:"")+" ↗",r.url);
  if(r.isAKA)a.classList.add("aka-reference");if(r.primary)a.classList.add("primary-reference");
  refs.append(a);
 }
 card.append(refs);return card;
}
// Inline linked names already point at the preferred destination chosen in
// the content script. Mark AKA primary destinations so they keep the green
// provider styling in the preview and printed PDF.
function markProviderLinks(body,payload){
 const aka=new Set();
 for(const record of Object.values(payload.records||{})){
  try{for(const r of referencePresentation(record,"preferred",[]).links)if(r.isAKA&&r.url)aka.add(r.url);}catch{}
 }
 if(!aka.size)return;
 for(const a of body.querySelectorAll("a[href]"))if(aka.has(a.getAttribute("href")))a.classList.add("aka-link");
}
// Badges: the capture leaves <hit index> after each matched
// name chosen by the live page's density rules. Build each badge here from
// the confirmed match and the selected providers; drop anything else.
const BADGE_TOKEN=/(\d{1,7})/g,BADGE_STRAY=/[]/g;
const SHORT={col:"CoL",gbif:"GBIF",fishbase:"FishBase",inat:"iNat",iucn:"IUCN"};
function exportBadge(hit,payload,options){
 const record=hit&&payload.records?.[hit.ids?.[0]];if(!record)return null;
 const subtle=payload.display?.linkStyle==="subtle";
 if(hit.uncertain){
  if(!options.review)return null;
  const span=el("span",hit.form==="former-genus"?"Split":hit.ambiguous_code?"Needs review":subtle?"?":(hit.code&&!hit.code_only?hit.code+" · ":"")+"Review ?","fth-export-badge fth-review"+(subtle&&!hit.ambiguous_code?" fth-subtle":""));
  span.title=hit.form==="former-genus"?"Former genus "+hit.written+" · possible current genera: "+hit.ids.map(id=>payload.records[id]?.name).filter(Boolean).join(", "):"Needs review: "+hit.written;
  return span;
 }
 const kind=record.rank!=="species"?"fth-higher":hit.form==="accepted"?"fth-species":"fth-alternative";
 let pres;try{pres=referencePresentation(record,"preferred",[hit]);}catch{pres={links:[]};}
 const allowed=r=>options.providers.includes(r.sourceKey)||r.isPack&&options.providers.includes("packs");
 const target=pres.primary&&allowed(pres.primary)?pres.primary:(pres.links||[]).find(r=>r.sourceKey==="col"&&allowed(r))||(pres.links||[]).find(allowed);
 if(!target||!/^https:\/\//i.test(target.url||"")){
  const span=el("span",subtle?"✓":"✓ matched","fth-export-badge "+kind);span.title=record.name;return span;
 }
 const label=target.shortLabel||SHORT[target.sourceKey]||target.label||"CoL";
 const a=el("a",subtle?"↗":codePrefix(hit)+label+" ↗","fth-export-badge "+kind);a.href=target.url;
 if(hit.code_conflict)a.classList.add("fth-code-conflict");
 a.title=(record.accepted_name||record.name)+" · "+(target.label||label);a.dataset.noI18n="";
 if(target.isAKA)a.classList.add("fth-aka-primary");else if(target.isPack)a.classList.add("fth-pack-primary");
 if(subtle)a.classList.add("fth-subtle");
 return a;
}
function renderBadges(body,payload,options){
 const walker=document.createTreeWalker(body,4/*SHOW_TEXT*/),nodes=[];
 for(let n=walker.nextNode();n;n=walker.nextNode())if(BADGE_STRAY.test(n.nodeValue))nodes.push(n);
 BADGE_STRAY.lastIndex=0;
 for(const node of nodes){
  const text=node.nodeValue,parts=document.createDocumentFragment();let last=0;
  for(const m of text.matchAll(BADGE_TOKEN)){
   parts.append(text.slice(last,m.index).replace(BADGE_STRAY,""));last=m.index+m[0].length;
   const underline=payload.display?.linkStyle==="underline";
   const index=Number(m[1]),badge=options.badges===false||underline?null:exportBadge(payload.hits?.[index],payload,options);
   // Every match keeps a marker so each printed page can list its references.
   const marker=badge||el("span",null,"hit-marker");marker.dataset.hit=String(index);parts.append(marker);
  }
  parts.append(text.slice(last).replace(BADGE_STRAY,""));node.replaceWith(parts);
 }
 // Underline style: the linked name itself carries the match (dotted
 // underline in the badge colour; the interactive card opens from it).
 if(payload.display?.linkStyle==="underline"&&options.badges!==false){
  for(const marker of body.querySelectorAll("span.hit-marker[data-hit]")){
   let prev=marker.previousSibling;
   while(prev&&prev.nodeType===3&&!prev.nodeValue.trim())prev=prev.previousSibling;
   const hit=payload.hits?.[Number(marker.dataset.hit)],record=hit&&payload.records?.[hit.ids?.[0]];
   if(!hit||!record||(hit.uncertain&&!options.review))continue;
   const kind=hit.uncertain?"review":record.rank!=="species"?"higher":(()=>{try{return referencePresentation(record,"preferred",[hit]).primary?.isAKA?"aka":"species";}catch{return "species";}})();
   if(!hit.ambiguous_code&&prev?.nodeType===1&&prev.tagName==="A"&&!prev.dataset.hit){prev.dataset.hit=marker.dataset.hit;prev.classList.add("fth-underlined","fth-u-"+kind);marker.remove();}
   // A name that is not a link (review candidates): keep a badge for it.
   else{const badge=exportBadge(hit,payload,options);if(badge){badge.dataset.hit=marker.dataset.hit;marker.replaceWith(badge);}}
  }
 }
}
// After layout: shrink tables wider than the column, then flag a squeezed
// article column or a very long PDF. No-ops without layout (tests).
const A4_CONTENT_PX=1030;
function assessLayout(main,body){
 const notes=[];
 // Font step by column count: consistent across tables and independent of
 // the screen preview width (print width differs). Long words still wrap.
 for(const table of body.querySelectorAll("table")){
  const first=table.querySelector("tr");
  const columns=first?[...first.children].reduce((n,c)=>n+(Number(c.getAttribute("colspan"))||1),0):0;
  table.classList.remove("wide-table","very-wide-table");
  if(columns>=10)table.classList.add("very-wide-table");else if(columns>=7)table.classList.add("wide-table");
 }
 const textWidth=body.getBoundingClientRect().width;
 if(textWidth&&textWidth<360)notes.push("The webpage layout leaves a narrow text column. Try Clean research layout for a more readable PDF.");
 const pages=Math.ceil(main.scrollHeight/A4_CONTENT_PX);
 if(main.scrollHeight&&pages>100)notes.push("This PDF will be about "+pages+" pages. Choose Visible section or Selected text for a shorter document.");
 return notes;
}
async function imagesSettled(root,timeout=20000){
 const pending=[...root.querySelectorAll("img")].filter(img=>!img.complete);
 if(!pending.length)return;
 $("status").textContent="Loading webpage images…";
 await Promise.race([Promise.all(pending.map(img=>new Promise(r=>{img.addEventListener("load",r,{once:true});img.addEventListener("error",r,{once:true});}))),new Promise(r=>setTimeout(r,timeout))]);
}
function compactRef({record,hit},records,providers){
 const line=el("div",null,"page-ref");
 if(hit.uncertain){
  line.append(el("strong","REVIEW: "+hit.written),el("span"," — possible: "+hit.ids.map(id=>records[id]?.name).filter(Boolean).join(" / ")));return line;
 }
 const name=el("strong",record.name);name.dataset.noI18n="";line.append(name);
 const traits=[record.rank!=="species"?record.rank:"",record.iucn_category&&"IUCN "+record.iucn_category].filter(Boolean);
 if(traits.length)line.append(el("span"," · "+traits.join(" · "),"page-ref-traits"));
 if(hit.code)line.append(el("span"," · code "+hit.code,"page-ref-traits"));
 const written=hit.written&&hit.written!==record.name&&!hit.code_only?hit.written:"";
 if(written)line.append(el("span"," · as written: "+written,"page-ref-traits"));
 const links=el("span",null,"page-ref-links");
 for(const r of referencePresentation(record,"preferred",[hit]).links)if(providers.includes(r.sourceKey)||r.isPack&&providers.includes("packs")){
  const a=link(r.label+" ↗",r.url);if(r.isAKA)a.classList.add("aka-reference");if(r.primary)a.classList.add("primary-reference");links.append(" ",a);
 }
 line.append(links);return line;
}
function buildHeader(payload){
 const title=el("header",null,"source"),name=el("h1",payload.title||"Webpage capture");if(payload.title)name.dataset.noI18n="";title.append(name,link(payload.url,payload.url),el("p","Captured "+(globalThis.fthI18n?.date(payload.capturedAt)??new Date(payload.capturedAt).toLocaleString())+" · "+({page:"Entire loaded webpage",visible:"Visible section",selection:"Selected text"}[payload.scope]||payload.scope)+" · "+payload.images+" images included"+(payload.omittedImages?" · "+payload.omittedImages+" images unavailable/omitted":"")));
 title.append(provenance(payload),useNotice());
 return title;
}
function useNotice(){return el("p",USE_NOTICE,"fth-use-notice");}
function provenance(payload){
 const p=el("p",null,"fth-provenance");
 const when=globalThis.fthI18n?.date(payload.capturedAt)??new Date(payload.capturedAt).toLocaleString();
 const source=link(payload.title||payload.url||"",payload.url);if(payload.title)source.dataset.noI18n="";
 p.append(el("strong","Annotated copy, not the original.")," ",el("span","Source:")," ",source,", ",el("span","captured")," ",when,". ",el("span","Taxonomic annotations added by Fish Taxonomy Highlighter."));
 return p;
}
function buildFooter(payload,options){
 const footer=el("footer",null,"attribution");
 footer.append(el("strong","Sources used:")," ");
 sourcesUsed(payload,options).forEach((s,i)=>{if(i)footer.append(" · ");const node=s.url?link(s.label,s.url):el("span",s.label);node.dataset.noI18n="";if(!s.url)delete node.dataset.noI18n;footer.append(node);});
 footer.append(el("p",USE_NOTICE,"fth-use-notice"));
 return footer;
}
function buildBody(payload,options){
 const body=el("article",null,"source-body");
 const parsed=new DOMParser().parseFromString(payload.html,"text/html");
 body.append(researchExport.sanitize(parsed.body,document,payload.url,{imageEncoder:node=>node.getAttribute("src"),captureStyle:options.layout==="original"?node=>node.style:null,remoteImages:options.images!==false}));
 markProviderLinks(body,payload);
 // Card grids captured with the page's column count; the interactive HTML
 // narrows them on phones.
 for(const node of body.querySelectorAll("[style*='grid-template-columns']"))
  if(/^repeat\(\d+, minmax\(0(px)?, 1fr\)\)$/.test(node.style.gridTemplateColumns))node.classList.add("fth-cards");
 renderBadges(body,payload,options);
 if(options.layout==="original"){
  for(const [key,val] of Object.entries(payload.palette||{}))if(["color","backgroundColor"].includes(key)&&typeof val==="string"&&/^[a-z0-9 #.,%()/+-]{1,100}$/i.test(val)&&!/url|var|expression/i.test(val))body.style[key]=val;
 }
 return body;
}
// Last preview, for the interactive HTML download.
let lastRender=null;
async function render(payload,options){
 const main=$("document");main.replaceChildren();main.className=options.layout;document.title=(payload.title||"Webpage")+" — annotated copy";
 lastRender={payload,options};
 const title=buildHeader(payload);
 main.append(title);
 const refs=groups(payload.hits,payload.records,options.review),confirmed=refs.filter(g=>!g.hit.uncertain);
 const count=confirmed.reduce((sum,g)=>sum+g.hits.length,0),reviews=refs.length-confirmed.length;
 const totals=confirmed.length+" distinct taxa · "+count+" mentions · "+reviews+" review entries";
 const layout=el("div",null,options.sidebar?"research-grid":"no-sidebar");
 const body=buildBody(payload,options);
 if(options.layout==="original"){const zoom=fitZoom(payload.sourceWidth);if(zoom<1)body.style.zoom=String(zoom);}
 if(options.sidebar){
  const panel=el("aside",null,"reference-panel");panel.append(el("h2","Taxonomy references"),el("p",totals,"totals"));
  if(refs.length>8){panel.append(el("p","References 1–8 of "+refs.length,"range"));const more=el("a","More references ("+(refs.length-8)+") →");more.href="#continuation-1";panel.append(more);}
  refs.slice(0,8).forEach(g=>panel.append(refCard(g,payload.records,options.providers)));
  layout.append(panel);
 }
 layout.append(body);main.append(layout);
 if(options.sidebar&&refs.length>8)for(let i=8,sheet=1;i<refs.length;i+=12,sheet++){
  const section=el("section",null,"continuation");section.id="continuation-"+sheet;
  section.append(el("h2","Taxonomy references · continuation "+sheet),el("p",totals),el("p","References "+(i+1)+"–"+Math.min(i+12,refs.length)+" of "+refs.length));
  refs.slice(i,i+12).forEach(g=>section.append(refCard(g,payload.records,options.providers)));main.append(section);
 }
 const footer=buildFooter(payload,options);main.append(footer);
 await imagesSettled(main);
 const notes=assessLayout(main,body);
 // References beside their page: lay the capture out as A4 sheets, each
 // listing the taxa that appear on it. Needs real layout (skipped in tests).
 if(options.sidebar&&body.getBoundingClientRect().height>0){
  const keyOf=h=>h.uncertain?"review:"+h.written+"|"+h.ids.join(","):String(h.ids[0]);
  const hitsIn=node=>{
   if(node.nodeType!==1)return [];
   const marks=node.matches("[data-hit]")?[node]:[...node.querySelectorAll("[data-hit]")];
   return marks.map(m=>payload.hits?.[Number(m.dataset.hit)]).filter(h=>h&&payload.records?.[h.ids[0]]&&(!h.uncertain||options.review))
    .map(h=>({key:keyOf(h),hit:h,record:payload.records[h.ids[0]]}));
  };
  const refsFor=(entries,sheetNumber)=>{
   const out=[el("h2","Taxonomy references on this page")];
   if(sheetNumber===1)out.push(el("p",totals,"totals"));
   for(const e of entries)out.push(compactRef(e,payload.records,options.providers));
   return out;
  };
  main.classList.add("paged");
  const pages=paginate({main,header:title,body,footer,hitsIn,refsFor});
  for(const [i,sheet] of pages.entries())sheet.dataset.page=String(i+1);
  const count=pages.length;
  if(count>100)notes.push("This PDF will be about "+count+" pages. Choose Visible section or Selected text for a shorter document.");
  return notes.filter(n=>!/^This PDF will be about/.test(n)||n.includes(" "+count+" "));
 }
 return notes;
}
function readOptions(){
 return {scope:$("scope").value,options:{layout:$("layout").value,names:$("names").value,sidebar:$("sidebar").checked,annotations:$("annotations").checked,badges:$("badges").checked,images:$("images").checked,review:$("review").checked,providers:[...document.querySelectorAll("[name=providers]:checked")].map(x=>x.value)}};
}
async function handoffOrigin(){
 if(tabId==null||!chrome.storage?.session)return null;
 try{const key=exportHandoffKey(tabId),data=(await chrome.storage.session.get(key))[key];return typeof data?.origin==="string"?data.origin:null;}catch{return null;}
}
const controller=createCaptureController({api:chrome,tabId,origin:await handoffOrigin(),readOptions,render,
 setStatus:(text,notes=[])=>{const status=$("status");status.replaceChildren(text);for(const note of notes)status.append(" ",el("span",note,"status-note"));},
 setBusy:busy=>{$("capture").disabled=busy;},
 setPrintable:ok=>{$("print").disabled=!ok;$("html").disabled=!ok;}});
$("options").addEventListener("submit",e=>{e.preventDefault();void controller.capture({gesture:true});});
// After a first preview, re-capture automatically when any option changes.
let changeTimer;
$("options").addEventListener("change",()=>{
 if(!controller.ready)return;
 clearTimeout(changeTimer);changeTimer=setTimeout(()=>void controller.capture(),250);
});
// The side panel opens this page for a tab it just scanned: preview at once.
void controller.capture();
$("print").addEventListener("click",()=>window.print());
// Interactive HTML: the same capture, unpaged, always with badges so every
// match can open its card; references embedded as data.
async function interactiveHtml(){
 const {payload,options}=lastRender;
 const opts={...options,badges:true};
 const body=buildBody(payload,opts);
 for(const b of body.querySelectorAll("[data-hit]")){
  b.id="fth-hit-"+b.dataset.hit;
  if(b.tagName!=="A")b.tabIndex=0;
 }
 const linksFor=(record,hit)=>{try{return referencePresentation(record,"preferred",[hit]).links.filter(r=>opts.providers.includes(r.sourceKey)||r.isPack&&opts.providers.includes("packs"));}catch{return [];}};
 const data={...interactiveData(payload,opts,linksFor),layout:opts.layout};
 let css="";try{css=await (await fetch("web-export.css")).text();}catch{}
 return buildInteractiveHtml({title:payload.title||"Webpage",url:payload.url,capturedAt:payload.capturedAt,
  headerHtml:buildHeader(payload).outerHTML,bodyHtml:body.outerHTML,footerHtml:buildFooter(payload,opts).outerHTML,css,data,lang:document.documentElement.lang||"en",sourceWidth:opts.layout==="original"?payload.sourceWidth:0});
}
$("html").addEventListener("click",async()=>{
 if(!lastRender)return;
 $("html").disabled=true;
 try{
  const html=await interactiveHtml();
  const url=URL.createObjectURL(new Blob([html],{type:"text/html;charset=utf-8"}));
  const a=document.createElement("a");a.href=url;a.download=documentExportFilename(lastRender.payload.title||"webpage","html",{kind:"annotated"});
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
 }catch(error){$("status").textContent=error?.message||"Interactive HTML unavailable.";}
 finally{$("html").disabled=false;}
});
