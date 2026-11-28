import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createMatcher} from "../taxonomy.mjs";
import {createSummary} from "../summary.mjs";
import {applyPanelView,applyEmbeddedPanelView} from "../panel-views.mjs";
import {emptyPackIndex} from "../pack-schema.mjs";
import {renderTaxonExternalLinks} from "../taxon-external-links.mjs";
const JSDOM=process.env.FTH_TEST_DOM_MODULE?(await import(process.env.FTH_TEST_DOM_MODULE)).JSDOM:null;
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const matcher=createMatcher(JSON.parse(read("data/fish.json")));

test("side panel has three permanent tabs; swapping does not replace the iframe or match DOM",{skip:!JSDOM},()=>{
 const dom=new JSDOM(read("panel.html")),doc=dom.window.document;
 const $=id=>doc.getElementById(id),frame=$("panel-control-frame"),main=$("summary");
 frame.src="https://example.org/";main.textContent="Preserved matches";
 for(const view of ["lookup","controls","matches"]){
   assert.equal(applyPanelView(doc,view),view);
   assert.equal($("panel-"+view).getAttribute("aria-pressed"),"true");
   assert.equal([...doc.querySelectorAll(".panel-views button[aria-pressed=true]")].length,1);
   assert.equal(main.hidden,view!=="matches");
   assert.equal($("panel-actions").hidden,view!=="matches");
   assert.equal(frame.hidden,view==="matches");
   assert.equal($("panel-control-frame"),frame);
   assert.equal(main.textContent,"Preserved matches");
 }
 dom.window.close();
});
test("embedded Lookup and Controls preserve the search field; popup stays independent",{skip:!JSDOM},()=>{
 const dom=new JSDOM(read("popup.html")),doc=dom.window.document;
 const input=doc.getElementById("lookup-input");input.value="ELO";
 for(const view of ["lookup","controls","lookup"]){
   assert.equal(applyEmbeddedPanelView(doc,view),view);assert.equal(doc.body.dataset.panelView,view);
   assert.equal(doc.getElementById("lookup-input"),input);assert.equal(input.value,"ELO");
 }
 assert.match(read("ui.css"),/data-panel-view="lookup"\] main > :not\(#quick-lookup\)/);
 assert.match(read("ui.css"),/data-panel-view="controls"\] #quick-lookup/);
 assert.match(read("panel.mjs"),/if\(key!==controlsKey\)/);
 dom.window.close();
});
test("web and PDF summary: counts and filters precede compact cards; all exports live in one drawer",{skip:!JSDOM},async()=>{
 const dom=new JSDOM('<main id="summary"></main>'),doc=dom.window.document;
 globalThis.document=doc;globalThis.chrome={storage:{local:{get:async()=>({}),set:async()=>{},remove:async()=>{}},onChanged:{addListener(){}}},runtime:{sendMessage:async()=>({groups:[]})}};
 const r=matcher.scanBlocks(["Chromaphyosemion bitaeniatum","Aphyosemion australe","Aphyosemion australe"]);
 const hits=r.results.flatMap((a,i)=>a.map((h,j)=>({...h,key:"k"+i+"-"+j,page:1})));
 const root=doc.getElementById("summary"),packClient={start:async cb=>cb(emptyPackIndex()),dispose(){}};
 try{
   for(const mode of ["webViews","pageViews"]){
     const captures=[],focus=[],summary=createSummary(root,{[mode]:true,packClient,
       focus:(id,key)=>focus.push(key),jump(){},exportWeb:options=>captures.push(options),exportPdf:()=>captures.push("pdf")});
     const data={state:"ready",title:"Online document",sourceKey:"source",hits,records:r.records,total:1};
     summary.render(data);
     const metrics=root.querySelector(".metrics-strip"),results=root.querySelector(".match-results"),drawer=root.querySelector(".summary-export-dock");
     assert.ok(metrics.compareDocumentPosition(results)&4);
     assert.ok(results.compareDocumentPosition(drawer)&4);
     assert.equal(results.closest(".summary-scroll"),root.querySelector(".summary-scroll"));
     assert.equal(drawer.parentElement,root,"Export dock has a separate layout box outside the scroller");
     assert.equal(drawer.closest(".summary-scroll"),null);
     assert.equal(drawer.open,false);
     assert.equal(drawer.querySelector("summary").textContent,"Export…");
     for(const label of [mode==="webViews"?"Export webpage…":"Download PDF","Download CSV","Copy export","Copy publication list"]){
       const btn=[...drawer.querySelectorAll("button")].find(b=>b.textContent===label);assert.ok(btn,label);
     }
     assert.equal(root.querySelectorAll(".export-tools").length,1);
     const card=[...results.querySelectorAll(".species-card")].find(c=>c.querySelector(".species-name").textContent==="Aphyosemion australe");
     assert.match(card.textContent,/Nothobranchiidae/);
     assert.equal(card.querySelector(".conservation-pill").textContent,"LC");
     assert.match(card.querySelector(".conservation-pill").title,/Least Concern/);
     assert.ok(card.querySelector('a[href*="iucnredlist.org"]'));
     assert.equal(card.querySelector(".card-detail-body").hidden,true);
     card.querySelector(".card-details-toggle").click();assert.equal(card.querySelector(".card-detail-body").hidden,false);
     const show=[...card.querySelectorAll("button")].find(b=>b.textContent==="Show");show.click();assert.equal(focus.at(-1),"k1-0");
     const rerendered=[...root.querySelectorAll(".species-card")].find(c=>c.querySelector(".species-name").textContent==="Aphyosemion australe");
     assert.equal(rerendered.querySelector(".card-detail-body").hidden,false,"Details stay open after navigation");
     const capture=[...drawer.querySelectorAll("button")].find(b=>b.textContent===(mode==="webViews"?"Export webpage…":"Download PDF"));
     const scrollArea=root.querySelector(".summary-scroll");scrollArea.scrollTop=150;
     drawer.open=true;assert.equal(scrollArea.scrollTop,150);
     capture.click();assert.equal(captures.length,1);
     summary.render({...data,sourceKey:"new-source"});assert.equal(drawer.open,false,"new source closes old export drawer");
     summary.dispose();
   }
 }finally{delete globalThis.document;delete globalThis.chrome;dom.window.close();}
});
test("AKA candidate link accessibility names the actual provider record",{skip:!JSDOM},()=>{
 const dom=new JSDOM("<div></div>"),root=dom.window.document.querySelector("div");
 const r=matcher.scanBlocks(["Nothobranchius sylvaticus"]),record=r.records[r.results[0][0].ids[0]];
 const ref={pack_id:"aka-kmi-local-review",record_id:"KMI:demo",col_id:record.col_id,col_name:record.name,name:"Nothobranchius elongatus",url:"https://aka.org/aka-species/example/",title:"Synthetic",version:"1",reference_origin:"https://aka.org",shared_col:true,historical_names:[]};
 renderTaxonExternalLinks(root,{...record,name:ref.name,accepted_name:record.name,review_candidate:true,pack_references:[ref],preferred_provider:"col"});
 const aka=root.querySelector('a[href*="aka.org"]');assert.ok(aka);
 assert.match(aka.getAttribute("aria-label"),/View Nothobranchius elongatus on AKA KMI/);
 assert.equal(root.querySelector(".shared-records"),null);
 dom.window.close();
});
