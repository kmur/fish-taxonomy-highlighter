import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createMatcher} from "../taxonomy.mjs";
import {validateReferencePack,buildPackIndex} from "../pack-schema.mjs";
import {addProviderOnly} from "../aka-only.mjs";
import {referencePresentation} from "../taxon-external-links.mjs";
import {interactiveData,buildInteractiveHtml} from "../interactive-export.mjs";
import {USE_NOTICE,sourcesUsed,fitZoom} from "../export-provenance.mjs";
import {paginate} from "../page-layout.mjs";
const JSDOM=process.env.FTH_TEST_DOM_MODULE?(await import(process.env.FTH_TEST_DOM_MODULE)).JSDOM:null;
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const source=JSON.parse(read("data/fish.json")),matcher=createMatcher(source);
const release={release:source.release,dataset:String(source.dataset)};
const names=text=>{const r=matcher.scanBlocks([text]);return r.results[0].map(h=>h.written+"="+r.records[h.ids[0]].name+(h.uncertain?"?":""));};

test("hobby strain markers (g)/(m) between genus and epithet are skipped",()=>{
  assert.deepEqual(names("Poecilia (g) reticulata Moscow Filigran; Poecilia (m) velifera"),
    ["Poecilia (g) reticulata=Poecilia reticulata","Poecilia (m) velifera=Poecilia velifera"]);
  assert.deepEqual(names("Poecilia (g)"),["Poecilia=Poecilia"]);
  assert.deepEqual(names("Poecilia (g) Reticulata Moscow Filigra"),["Poecilia (g) Reticulata=Poecilia reticulata"]);
});
test("a common name hyphen-joined to a genus is split off",()=>{
  assert.deepEqual(names("Kribensis-Pelvicachromis pulcher"),["Pelvicachromis pulcher=Pelvicachromis pulcher"]);
  assert.deepEqual(names("well-known Aphyosemion australe"),["Aphyosemion australe=Aphyosemion australe"]);
});

const demo=JSON.parse(read("data/reference-pack-demo.json"));
const pack=validateReferencePack({...demo,schema_version:2,pack_id:"aka-kmi-local-review",reference_origin:"https://aka.org",title:"Synthetic AKA unlinked",
  record_count:1,records:[{record_id:"T-OTT",col_id:null,col_name:null,name:"Aphyosemion ottogartneri",url:"https://aka.org/aka-species/t-ott/",historical_names:[],species_codes:[],collection_codes:[]}]},source);
const index=buildPackIndex([pack],release,"aka-kmi-local-review");
const scanAka=blocks=>{const r=matcher.scanBlocks(blocks);addProviderOnly(blocks,r.results,r.records,index);return r;};

test("AKA-only names: exact record names get the AKA badge and card; abbreviations need their genus",()=>{
  const r=scanAka(["Aphyosemion australe and Aphyosemion ottogartneri","later A. ottogartneri","A. ottogartneri alone? no: unrelated block"]);
  const [b0,b1]=r.results;
  const ott=b0.find(h=>h.written==="Aphyosemion ottogartneri");
  assert.ok(ott&&!ott.uncertain,"full name matched");
  const record=r.records[ott.ids[0]];
  assert.equal(record.provider_only,true);assert.equal(record.col_id,null);assert.equal(record.rank,"species");
  assert.ok(record.lineage.some(t=>t.name==="Nothobranchiidae"),"lineage from the genus");
  assert.equal(b0.filter(h=>h.start<ott.end&&h.end>ott.start).length,1,"genus-only hit replaced");
  assert.equal(b1[0].written,"A. ottogartneri","abbreviation after the genus in the previous block");
  const p=referencePresentation(record,"preferred",[ott]);
  assert.equal(p.primary.isAKA,true);assert.equal(p.primary.shortLabel,"AKA");
  assert.ok(!p.links.some(l=>l.sourceKey==="col"),"no CoL link for a record not in CoL");
  assert.equal(index.decorate(record),record,"decoration leaves AKA-only records alone");
  const none=scanAka(["A. ottogartneri on its own"]);
  assert.ok(!none.results[0]?.some(h=>none.records[h.ids[0]]?.provider_only),"bare abbreviation is not guessed");
  const core=scanAka(["Aphyosemion australe"]);
  assert.ok(!core.results[0].some(h=>core.records[h.ids[0]].provider_only),"core species untouched");
});
test("AKA-only card text in preview and interactive export",()=>{
  assert.match(read("preview.js"),/AKA record, not in this Catalogue of Life edition/);
  assert.match(read("interactive-export.mjs"),/AKA record, not in this Catalogue of Life edition/);
});

test("sources list only what the export used; codes credit the Scheel list",()=>{
  const r=scanAka(["Aphyosemion ottogartneri"]);
  const hits=r.results[0];
  const all=sourcesUsed({hits,records:r.records},{providers:["col","gbif","fishbase","inat","iucn","packs"]}).map(s=>s.label);
  assert.match(all[0],/^Catalogue of Life/);
  assert.ok(all.some(l=>/American Killifish Association/.test(l)));
  const colOnly=sourcesUsed({hits,records:r.records},{providers:["col"]}).map(s=>s.label);
  assert.deepEqual(colOnly.length,1);
  const coded=sourcesUsed({hits:[{...hits[0],code:"OTT"}],records:r.records},{providers:["col"]}).map(s=>s.label);
  assert.ok(coded.some(l=>/Jørgen Scheel/.test(l)));
  const core=matcher.scanBlocks(["Aphyosemion australe"]);
  const labels=sourcesUsed({hits:core.results[0],records:core.records},{providers:["col","gbif","fishbase","inat","iucn"]}).map(s=>s.label);
  assert.ok(labels.length>1&&labels.length<=5);
});
test("use notice and provenance on the export page and in exports",()=>{
  assert.equal(USE_NOTICE,"Personal use only. This copy may contain material owned by others, including text and images. Check the source's terms and get permission before sharing or redistributing.");
  const page=read("web-export.html");
  assert.match(page,/<title>Export webpage<\/title>/);assert.ok(page.includes("Personal use only."));
  const web=read("web-export.mjs");
  for(const s of ["Annotated copy, not the original.","Source:","captured","Taxonomic annotations added by Fish Taxonomy Highlighter.","Sources used:"])assert.ok(web.includes(s),s);
  assert.match(read("summary.mjs"),/"Export webpage…"/);
  const en=JSON.parse(read("src/i18n/locales/en.json"));
  for(const k of ["Export webpage…","Export webpage",USE_NOTICE,"Annotated copy, not the original.","AKA record, not in this Catalogue of Life edition"])assert.ok(en[k],k);
  assert.ok(!en["Export webpage as PDF…"]);
});

test("PDF scale: wide pages are scaled down to the A4 text width, never enlarged",()=>{
  assert.equal(fitZoom(600),1);assert.equal(fitZoom(0),1);assert.equal(fitZoom(undefined),1);
  assert.ok(fitZoom(900)<1&&fitZoom(900)>0.7);
  assert.equal(fitZoom(4000),0.65);
});
test("repeated cards up to most of a page move whole instead of being clipped",{skip:!JSDOM},()=>{
  const doc=new JSDOM("<main id=m></main>").window.document,main=doc.getElementById("m");
  const body=doc.createElement("article");
  // Each card is 5 lines (100px) of a 220px page: over 35%, but repeated.
  body.innerHTML=Array.from({length:5},(_,i)=>`<div class="lot card"><h2>Lot ${i}</h2><p>A</p><p>B</p><p>C</p><p>D</p></div>`).join("");
  const measure=sheet=>20*sheet.querySelectorAll(".sheet-body h2,.sheet-body p").length;
  const measureNode=node=>node.nodeType===1?20*node.querySelectorAll("h2,p").length:0;
  const sheets=paginate({doc,main,header:null,body,footer:null,hitsIn:()=>[],refsFor:()=>[],pageHeight:220,measure,measureNode});
  for(const sheet of sheets)for(const lot of sheet.querySelectorAll(".lot"))assert.equal(lot.querySelectorAll("h2,p").length,5,"card kept whole");
  assert.equal(sheets.flatMap(s=>[...s.querySelectorAll(".lot")]).length,5);
});

function interactive(){
  const r=matcher.scanBlocks(["Aphyosemion australe"]);
  const linksFor=()=>[{label:"CoL",url:"https://www.catalogueoflife.org/data/taxon/X",primary:true},{label:"GBIF",url:"https://www.gbif.org/species/1"}];
  const data={...interactiveData({hits:r.results[0],records:r.records},{},linksFor),layout:"research"};
  return buildInteractiveHtml({title:"Lots",url:"https://auction.fish/lots/",capturedAt:"2026-11-26T00:00:00Z",headerHtml:"<header></header>",
    bodyHtml:'<article><p>Aphyosemion australe<a class="fth-export-badge" data-hit="0" id="fth-hit-0" href="https://www.catalogueoflife.org/data/taxon/X">CoL ↗</a></p><p id="other">Other text</p></article>',
    footerHtml:"<footer class='attribution'>Sources used: CoL</footer>",css:"",data});
}
test("interactive HTML: index collapsed, source metadata, footer",()=>{
  const html=interactive();
  assert.match(html,/<details class="fth-index"><summary>/);
  assert.match(html,/<meta name="dcterms.source" content="https:\/\/auction.fish\/lots\/">/);
  assert.match(html,/<meta name="dcterms.created" content="2026-11-26T00:00:00Z">/);
  assert.match(html,/Sources used: CoL/);
});
test("interactive HTML: the card stays open once the pointer is on it, and links open in the same tab on touch",{skip:!JSDOM},async()=>{
  const dom=new JSDOM(interactive(),{runScripts:"dangerously",pretendToBeVisual:true,beforeParse(w){w.matchMedia=()=>({matches:false});}});
  const w=dom.window,doc=w.document,card=doc.getElementById("fth-card");
  doc.getElementById("fth-hit-0").dispatchEvent(new w.MouseEvent("mouseover",{bubbles:true}));
  card.querySelector(".n").dispatchEvent(new w.MouseEvent("mouseover",{bubbles:true}));
  doc.getElementById("other").dispatchEvent(new w.MouseEvent("mouseover",{bubbles:true}));
  await new Promise(r=>setTimeout(r,400));
  assert.equal(card.hidden,false,"pinned while moving off and scrolling");
  doc.getElementById("other").dispatchEvent(new w.MouseEvent("click",{bubbles:true}));
  assert.equal(card.hidden,true,"click elsewhere closes");
  // Touch: tap the badge, then a card link — it is handled in this tab.
  const badge=doc.getElementById("fth-hit-0");
  badge.dispatchEvent(new w.Event("touchstart",{bubbles:true}));
  badge.dispatchEvent(new w.MouseEvent("click",{bubbles:true,cancelable:true}));
  assert.equal(card.hidden,false);
  const link=card.querySelector(".l a:last-child");
  const click=new w.MouseEvent("click",{bubbles:true,cancelable:true});
  dom.virtualConsole.removeAllListeners();
  link.dispatchEvent(click);
  assert.equal(click.defaultPrevented,true,"new-tab default replaced by same-tab navigation");
});
test("headings and table header rows are not left alone at the foot of a sheet",{skip:!JSDOM},()=>{
  const doc=new JSDOM("<main id=m></main>").window.document,main=doc.getElementById("m");
  const body=doc.createElement("article");
  body.innerHTML="<p>a</p><p>b</p><p>c</p><p>d</p><h2>Section 2</h2><table><tbody><tr><th>Name</th></tr><tr><td>1</td></tr><tr><td>2</td></tr></tbody></table>";
  const measure=sheet=>20*sheet.querySelectorAll(".sheet-body p,.sheet-body h2,.sheet-body tr").length;
  const measureNode=node=>node.nodeType===1?20*Math.max(1,node.querySelectorAll("p,h2,tr").length):0;
  const sheets=paginate({doc,main,header:null,body,footer:null,hitsIn:()=>[],refsFor:()=>[],pageHeight:100,measure,measureNode});
  const first=sheets[0].querySelector(".sheet-body");
  assert.equal(first.querySelector("h2"),null,"heading moved on with its table");
  assert.ok(sheets[1].querySelector("h2")&&sheets[1].querySelector("td"),"heading starts the next sheet with rows");
});
test("page records never hold undefined entries for ancestors the scan did not return",()=>{
  const src=read("page.js");
  assert.match(src,/for \(const ancestor of record\.lineage \|\| \[\]\) if \(sourceRecords\[ancestor\.id\]\)/);
  assert.match(src,/filter\(r=>r\?\.pack_references\?\.length\)/);
});

import {createNavigationFollow,FOLLOW_SETTING,FOLLOW_TABS} from "../navigation-follow.mjs";
function followApi({setting=true,granted=true}={}){
  const local={[FOLLOW_SETTING]:setting},session={};
  return {local,session,api:{storage:{local:{get:async k=>({[k]:local[k]}),set:async o=>Object.assign(local,o)},
    session:{get:async k=>({[k]:session[k]}),set:async o=>Object.assign(session,o)}},
    permissions:{contains:async()=>granted}}};
}
test("highlighting follows navigation: same tab, new tabs from links, any site; Off stops it",async()=>{
  const started=[];const {api,session}=followApi();
  const f=createNavigationFollow({api,startPage:async id=>{started.push(id);}});
  await f.report(1,true);
  assert.deepEqual(session[FOLLOW_TABS],{1:true});
  assert.equal(await f.updated(1,{status:"complete"},{url:"https://en.wikipedia.org/wiki/Fish"}),true,"same tab, other site");
  await f.created({id:2,openerTabId:1});
  assert.equal(await f.updated(2,{status:"complete"},{url:"https://www.fishbase.se/x"}),true,"new tab from a link");
  await f.created({id:3});
  assert.equal(await f.updated(3,{status:"complete"},{url:"https://example.org/"}),false,"tabs the user opens are untouched");
  assert.equal(await f.updated(1,{status:"loading"},{url:"https://example.org/"}),false);
  assert.equal(await f.updated(1,{status:"complete"},{url:"chrome://extensions/"}),false);
  await f.report(2,false);
  assert.equal(await f.updated(2,{status:"complete"},{url:"https://example.org/"}),false,"Off in a tab stops following");
  await f.removed(1);
  assert.deepEqual(started,[1,2]);
});
test("following needs the setting and Chrome access to all sites",async()=>{
  for(const opts of [{setting:false},{granted:false}]){
    const {api}=followApi(opts);let n=0;
    const f=createNavigationFollow({api,startPage:async()=>{n++;}});
    await f.report(1,true);await f.created({id:2,openerTabId:1});
    assert.equal(await f.updated(1,{status:"complete"},{url:"https://a.org/"}),false);
    assert.equal(await f.updated(2,{status:"complete"},{url:"https://a.org/"}),false);
    assert.equal(n,0);
  }
  const {api}=followApi();
  const f=createNavigationFollow({api,startPage:async()=>{},skip:async()=>true});
  await f.report(1,true);
  assert.equal(await f.updated(1,{status:"complete"},{url:"https://a.org/"}),false,"auto-highlight sites and PDFs left to their features");
});
test("follow switch in the side panel; page script reports whether highlighting is on",()=>{
  assert.match(read("popup.html"),/data-new-pages="follow"/);
  assert.match(read("quick-switches.mjs"),/permissions\.request\(\{origins:BROAD_ORIGINS\}\)/);
  assert.match(read("page.js"),/active: snapshot\.state !== "idle"/);
});
test("needs-review badges are orange pills the size of CoL/AKA",()=>{
  for(const f of ["page.js","pdf.mjs","web-export.mjs"])assert.match(read(f),/"Review \?"/,f);
  assert.match(read("page.css"),/\.fth-review \{ color: #fff !important; background: #c45a0a/);
  assert.match(read("pdf.css"),/\.pdf-badge\.review \{ background: #c45a0a; color: #fff; \}/);
  assert.match(read("web-export.css"),/\.fth-export-badge\.fth-review\{color:#fff!important;background:#c45a0a/);
  assert.ok(JSON.parse(read("src/i18n/locales/de.json"))["Review ?"]);
});
test("interactive HTML narrows captured card grids on phones; side-panel dropdowns share one style",()=>{
  const css=read("interactive-export.mjs");
  assert.match(css,/@media \(max-width:900px\)\{\.fth-cards\{grid-template-columns:repeat\(2/);
  assert.match(css,/@media \(max-width:480px\)\{\.fth-cards\{grid-template-columns:minmax\(0,1fr\)/);
  assert.match(read("web-export.mjs"),/classList\.add\("fth-cards"\)/);
  assert.match(read("ui.css"),/\.summary-view-controls select,[^{]*\{[^}]*border-radius:6px/);
});

test("interactive HTML keeps a wide page's width on large screens",()=>{
  const data={hits:{},index:[],layout:"original"};
  const html=buildInteractiveHtml({title:"t",url:"https://a.org/",capturedAt:"x",headerHtml:"",bodyHtml:"",css:"",data,sourceWidth:1400});
  assert.match(html,/#document\{max-width:min\(1448px,calc\(100vw - 40px\)\)\}/);
  assert.doesNotMatch(buildInteractiveHtml({title:"t",url:"https://a.org/",capturedAt:"x",headerHtml:"",bodyHtml:"",css:"",data,sourceWidth:900}),/max-width:min/);
});
