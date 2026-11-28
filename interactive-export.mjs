// "Download interactive HTML": a single self-contained file of the captured
// webpage with the user's annotations. Badges keep their colours and links;
// hovering or focusing a badge opens a card like the live page's, built from
// data embedded in the file. No extension is needed to view it. The only
// script is CARD_SCRIPT below; page content is the same sanitized capture
// used for the PDF (no source scripts, forms, events or stylesheets).
const esc=s=>String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"})[c]);
// JSON inside <script type="application/json">: never allow "</script" or
// HTML comment openers to appear literally.
const safeJson=value=>JSON.stringify(value).replace(/</g,"\\u003c").replace(/>/g,"\\u003e").replace(/&/g,"\\u0026").replace(/\u2028/g,"\\u2028").replace(/\u2029/g,"\\u2029");

export function interactiveData(payload,options,linksFor){
  const hits={},taxa=new Map();
  const keyOf=h=>h.uncertain?"review:"+h.written+"|"+h.ids.join(","):String(h.ids[0]);
  for(const [index,hit] of (payload.hits||[]).entries()){
    if(!hit||(hit.uncertain&&!options.review))continue;
    const recordInfo=id=>{
      const r=payload.records?.[id];if(!r)return null;
      return {name:r.name,rank:r.rank,extinct:Boolean(r.extinct),...(r.provider_only?{providerOnly:true}:{}),
        lineage:(r.lineage||[]).filter(l=>["order","family","genus"].includes(l.rank)).map(l=>l.name),
        environment:r.environment_text||"",iucn:r.iucn_category||"",
        links:linksFor(r,hit).filter(l=>/^https:\/\//i.test(l.url||"")).map(l=>({label:l.label,url:l.url,aka:Boolean(l.isAKA),primary:Boolean(l.primary)}))};
    };
    const candidates=hit.ids.map(recordInfo).filter(Boolean);
    if(!candidates.length)continue;
    hits[index]={written:hit.written,uncertain:Boolean(hit.uncertain),form:hit.form||"",inferred:hit.inferred_name||"",
      reason:hit.review_reason||"",method:hit.match_method||"",code:hit.code||"",codeConflict:hit.code_conflict||"",codeOnly:Boolean(hit.code_only),candidates};
    const key=keyOf(hit);
    if(!taxa.has(key))taxa.set(key,{name:hit.uncertain?"Review: "+hit.written:candidates[0].name,rank:candidates[0].rank,first:index,count:0,review:Boolean(hit.uncertain)});
    taxa.get(key).count++;
  }
  return {hits,index:[...taxa.values()].sort((a,b)=>Number(a.review)-Number(b.review)||a.name.localeCompare(b.name))};
}

export const CARD_CSS=`
.fth-index{margin:14px 0;padding:10px 12px;background:#f1f5fa;border-radius:6px;font-size:12px}
.fth-index summary{font-weight:650;cursor:pointer}
.fth-index ol{columns:3 220px;margin:8px 0 0;padding-left:18px}
.fth-index li{break-inside:avoid;margin:0 0 2px}
.fth-index i{font-style:italic}
.fth-card{position:absolute;z-index:2147483647;max-width:340px;min-width:220px;background:#fff;color:#192b42;border:1px solid #9fb4cc;border-radius:8px;box-shadow:0 6px 24px #16324d40;padding:10px 12px;font:12px/1.4 system-ui,sans-serif}
.fth-card[hidden]{display:none}
.fth-card .k{font-size:10px;text-transform:uppercase;letter-spacing:.04em;color:#5b6f86}
.fth-card .n{font-size:15px;font-weight:650;font-style:italic;margin:1px 0 4px}
.fth-card .w{color:#536b83;margin:1px 0}
.fth-card .c{border-top:1px solid #e1e8f0;margin-top:6px;padding-top:6px}
.fth-card .l{display:flex;flex-wrap:wrap;gap:3px 9px;margin-top:5px}
.fth-card .l a{color:#1b58a5}
.fth-card .l a.aka{color:#176338;font-weight:650}
.fth-export-badge[data-hit]{cursor:pointer}
@media (max-width:900px){.fth-cards{grid-template-columns:repeat(2,minmax(0,1fr))!important}}
@media (max-width:480px){.fth-cards{grid-template-columns:minmax(0,1fr)!important}}
@media (max-width:700px){
 #document{margin:0;padding:12px;max-width:none;box-shadow:none}
 .research-grid{display:block}
 .source-body table{display:block;overflow-x:auto;-webkit-overflow-scrolling:touch}
 .fth-card{max-width:calc(100vw - 16px);font-size:13px}
 .fth-card .l a{padding:3px 0}
 .fth-export-badge{padding:2px 6px;font-size:11px}
}
.fth-export-badge:focus-visible{outline:2px solid #d6a02e;outline-offset:1px}
@media print{.fth-card{display:none!important}}
`;

// Runs in the downloaded file. Reads only the embedded JSON and builds the
// card with textContent; links open in a new tab without an opener (on
// touch devices, in the same tab).
export const CARD_SCRIPT=`(()=>{
"use strict";
const data=JSON.parse(document.getElementById("fth-data").textContent);
const card=document.createElement("div");card.className="fth-card";card.hidden=true;card.setAttribute("role","tooltip");card.id="fth-card";document.body.append(card);
const make=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;};
let current=null,timer=0;
function fill(hit){
  card.replaceChildren();
  const first=hit.candidates[0];
  if(hit.uncertain){
    card.append(make("div","k",hit.code?"Code "+hit.code+" · needs review":"Needs review"),make("div","n",hit.written),make("div","w",hit.reason||"Possible taxonomic matches"));
  }else{
    card.append(make("div","k",first.providerOnly?"AKA record":"Accepted "+first.rank),make("div","n",first.name+(first.extinct?" †":"")));
    if(first.providerOnly)card.append(make("div","w","AKA record, not in this Catalogue of Life edition"));
    if(hit.written&&hit.written.replace(/\\s+/g," ")!==first.name)card.append(make("div","w",(hit.codeOnly?"Species code ":"Matched as ")+hit.written));
    if(hit.code&&!hit.codeOnly)card.append(make("div","w","Species code "+hit.code));
    if(hit.codeConflict)card.append(make("div","w","Code "+hit.codeConflict+" belongs to a different species; check the listing."));
    if(hit.reason)card.append(make("div","w",hit.reason));
  }
  for(const c of hit.candidates){
    const box=make("div","c");
    if(hit.uncertain)box.append(make("div","n",c.name));
    if(c.lineage.length)box.append(make("div","w",c.lineage.join(" › ")));
    const facts=[c.environment,c.iucn&&"IUCN "+c.iucn].filter(Boolean).join(" · ");if(facts)box.append(make("div","w",facts));
    const links=make("div","l");
    for(const l of c.links){const a=make("a",l.aka?"aka":"",l.label+" ↗");a.href=l.url;a.target="_blank";a.rel="noopener noreferrer";links.append(a);}
    if(c.links.length)box.append(links);
    card.append(box);
  }
}
function show(el){
  const hit=data.hits[el.dataset.hit];if(!hit)return;
  clearTimeout(timer);if(current!==el){fill(hit);current=el;}
  card.hidden=false;
  const r=el.getBoundingClientRect(),w=card.offsetWidth;
  card.style.left=Math.max(8,Math.min(window.scrollX+r.left,window.scrollX+document.documentElement.clientWidth-w-8))+"px";
  card.style.top=(window.scrollY+r.bottom+6)+"px";
  el.setAttribute("aria-describedby","fth-card");
}
// Once the pointer reaches the card it stays open (pinned): moving around
// it, scrolling or clicking its links does not close it. It closes on a
// click elsewhere, Escape, or hovering another badge.
let pinned=false;
function hideNow(){clearTimeout(timer);card.hidden=true;current=null;pinned=false;tapped=null;}
function hideSoon(){if(pinned)return;clearTimeout(timer);timer=setTimeout(()=>{if(!pinned){card.hidden=true;current=null;}},300);}
const inCard=t=>Boolean(t&&t.closest&&t.closest(".fth-card"));
document.addEventListener("mouseover",e=>{
  if(inCard(e.target)){clearTimeout(timer);if(!card.hidden)pinned=true;return;}
  const b=e.target.closest&&e.target.closest("[data-hit]");
  if(b){if(current!==b)pinned=false;show(b);}else hideSoon();
});
document.addEventListener("focusin",e=>{if(inCard(e.target)){clearTimeout(timer);return;}const b=e.target.closest&&e.target.closest("[data-hit]");if(b)show(b);});
document.addEventListener("focusout",e=>{if(!inCard(e.relatedTarget))hideSoon();});
document.addEventListener("keydown",e=>{if(e.key==="Escape")hideNow();});
// Phones and tablets have no hover: the first tap on a badge opens its card
// (the links inside the card open the references); a tap elsewhere closes it.
// Touch is detected from the tap itself (finger or pen), with the media
// query as a fallback, so hybrid devices and previews behave correctly.
const noHover=window.matchMedia&&window.matchMedia("(hover: none)").matches;
let lastPointer="",tapped=null;
document.addEventListener("pointerdown",e=>{lastPointer=e.pointerType||"";},true);
document.addEventListener("touchstart",()=>{lastPointer="touch";},{capture:true,passive:true});
document.addEventListener("click",e=>{
  const b=e.target.closest&&e.target.closest("[data-hit]");
  const touch=lastPointer==="touch"||lastPointer==="pen"||(noHover&&lastPointer!=="mouse");
  // A tap also fires mouseover/focus, which open the card first; only a
  // previous tap on the same badge lets the link through.
  if(b&&touch&&tapped!==b){e.preventDefault();tapped=b;pinned=true;show(b);return;}
  // Phone viewers (Files, WhatsApp, Quick Look) often ignore links that
  // open a new tab, so on touch the card's links open in the same tab.
  const a=inCard(e.target)&&e.target.closest("a[href]");
  if(a&&touch&&!e.defaultPrevented){e.preventDefault();window.location.assign(a.href);return;}
  if(!b&&!inCard(e.target))hideNow();
});
})();`;

export function buildInteractiveHtml({title,url,capturedAt,headerHtml,bodyHtml,footerHtml="",css,data,lang="en",sourceWidth=0}){
  // Wide pages keep their width on large screens (cards as wide as on the page).
  const width=Math.min(1700,Math.round(Number(sourceWidth)||0));
  const wide=width>1050?`@media screen{#document{max-width:min(${width+48}px,calc(100vw - 40px))}}`:"";
  const index=data.index.length?`<details class="fth-index"><summary>Species on this page (${data.index.length})</summary><ol>${
    data.index.map(t=>`<li><a href="#fth-hit-${t.first}">${t.rank==="species"||t.rank==="genus"?"<i>"+esc(t.name)+"</i>":esc(t.name)}</a> (${t.count})</li>`).join("")}</ol></details>`:"";
  return `<!doctype html>
<html lang="${esc(lang)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="generator" content="Fish Taxonomy Highlighter">
<meta name="description" content="Annotated copy, not the original. Personal use only.">
<meta name="dcterms.source" content="${esc(url)}">
<meta name="dcterms.created" content="${esc(capturedAt)}">
<meta name="fth:source-url" content="${esc(url)}">
<meta name="fth:captured" content="${esc(capturedAt)}">
<title>${esc(title)} — annotated copy</title>
<style>${css}${CARD_CSS}${wide}</style></head>
<body><main id="document" class="${esc(data.layout||"original")}">
${headerHtml}
${index}
${bodyHtml}
${footerHtml}
</main>
<script type="application/json" id="fth-data">${safeJson({hits:data.hits,source:url,capturedAt})}</script>
<script>${CARD_SCRIPT}</script>
</body></html>
`;
}
