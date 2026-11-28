import {nodePdfOptions} from "./pdf-engine-fixture.mjs";
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import {createMatcher} from "../taxonomy.mjs";
import {createLookupIndex} from "../quick-lookup.mjs";
import {isPdfReaderUrl,adjacentPdfPages,createPdfPanelHandler,paintPdfPanel} from "../pdf-panel-bridge.mjs";
import {applyPanelView} from "../panel-views.mjs";
import {extractText,rectangles} from "../pdf-text.mjs";
import {pdfMatchRequest,mergePdfMatch} from "../pdf-scan.mjs";
import {buildResearchPdf,pdfExportErrorMessage} from "../pdf-research-export.mjs";
import {renderProfile} from "../pdf-render-health.mjs";
import * as pdfjs from "../vendor/pdfjs/pdf.min.mjs";
const JSDOM=process.env.FTH_TEST_DOM_MODULE?(await import(process.env.FTH_TEST_DOM_MODULE)).JSDOM:null;
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const source=JSON.parse(read("data/fish.json"));
const matcher=createMatcher(source);
const P=createRequire(import.meta.url)("../vendor/pdf-lib/pdf-lib.min.js");
pdfjs.GlobalWorkerOptions.workerSrc=new URL("../vendor/pdfjs/pdf.worker.min.mjs",import.meta.url).href;
test("PDF reader recognition distinguishes actual extension viewer from web PDFs and other pages",()=>{
 const base="chrome-extension://abc/pdf.html";
 for(const url of [base,base+"?url=https%3A%2F%2Fexample.org%2Fradda.pdf",base+"?local=abc#page=158"])assert.ok(isPdfReaderUrl(url,base));
 for(const url of ["https://example.org/pdf.html", "chrome-extension://other/pdf.html","chrome-extension://abc/settings.html","chrome-extension://abc/pdf.html.extra",""])assert.equal(isPdfReaderUrl(url,base),false);
});
test("right pane has real PDF functions; Lookup and Controls remain available and website scan returns on navigation",{skip:!JSDOM},()=>{
 const dom=new JSDOM(read("panel.html")),doc=dom.window.document,$=id=>doc.getElementById(id);
 applyPanelView(doc,"matches",{pdfReader:true});
 assert.equal($("panel-matches").textContent,"PDF tools");assert.equal($("summary").hidden,true);
 assert.equal($("panel-actions").hidden,true);assert.equal($("pdf-panel-tools").hidden,false);
 paintPdfPanel(doc,{ok:true,title:"Radda.pdf",page:158,total:162,state:"ready",canExport:true,canSearch:true,previousMatch:157,nextMatch:159,nextReview:null});
 assert.equal($("pdf-panel-title").textContent,"Radda.pdf");
 assert.match($("pdf-panel-state").textContent,/158 \/ 162 · Scan ready/);
 assert.equal($("pdf-panel-show").disabled,false);assert.equal($("pdf-panel-next").disabled,false);
 assert.equal($("pdf-panel-review").disabled,true);assert.equal($("pdf-panel-download").disabled,false);
 paintPdfPanel(doc,{ok:true,title:"Radda.pdf",page:1,total:162,state:"scanning"});
 assert.equal($("pdf-panel-download").disabled,true);assert.equal($("pdf-panel-search").disabled,true);
 applyPanelView(doc,"lookup",{pdfReader:true});assert.equal($("panel-control-frame").hidden,false);assert.equal($("pdf-panel-tools").hidden,true);
 applyPanelView(doc,"controls",{pdfReader:true});assert.equal($("panel-control-frame").hidden,false);
 applyPanelView(doc,"matches",{pdfReader:false});
 assert.equal($("panel-matches").textContent,"Matches");assert.equal($("summary").hidden,false);
 assert.equal($("panel-actions").hidden,false);assert.equal($("pdf-panel-tools").hidden,true);
 dom.window.close();
});
test("PDF tool bridge only acts in the addressed reader tab, validates state, and never wraps",()=>{
 const hits=[{page:1},{page:30,uncertain:true},{page:158},{page:162},{page:162,uncertain:true},{page:0},{page:163}];
 assert.deepEqual(adjacentPdfPages(hits,158,162),{previousMatch:1,nextMatch:162,nextReview:162});
 assert.deepEqual(adjacentPdfPages(hits,162,162),{previousMatch:158,nextMatch:null,nextReview:null});
 assert.deepEqual(adjacentPdfPages(hits,1,162),{previousMatch:null,nextMatch:158,nextReview:30});
 const calls=[];let state={title:"Radda.pdf",page:158,total:162,state:"ready",canExport:true,canSearch:true,...adjacentPdfPages(hits,158,162)};
 const handler=createPdfPanelHandler({tabId:42,extensionId:"test",getState:()=>state,showMatches:()=>calls.push("matches"),goToPage:p=>calls.push(p),searchOcr:()=>calls.push("ocr"),downloadPdf:()=>calls.push("export")});
 const send=(command,tabId=42,id="test",type="fth-pdf-panel")=>{let response;handler({type,tabId,command},{id},v=>response=v);return response;};
 assert.equal(send("show-matches",43),undefined);assert.equal(send("download-pdf",42,"other"),undefined);assert.equal(send("status",42,"test","unknown"),undefined);
 assert.equal(send("toString"),undefined);assert.deepEqual(calls,[]);
 assert.equal(send("status").title,"Radda.pdf");assert.ok(send("show-matches").ok);assert.ok(send("previous-match").ok);assert.ok(send("next-match").ok);assert.ok(send("next-review").ok);assert.ok(send("search-ocr").ok);assert.ok(send("download-pdf").ok);
 assert.deepEqual(calls,["matches",1,162,162,"ocr","export"]);
 state={...state,canExport:false,canSearch:false,nextMatch:null,nextReview:null};
 assert.equal(send("download-pdf").ok,false);assert.equal(send("search-ocr").ok,false);assert.equal(send("next-match").ok,false);
});
test("real PDF.js 162-page fixture: scan every page, far-page navigation, review isolation and linked subset export",async()=>{
 const original=await P.PDFDocument.create(),font=await original.embedFont(P.StandardFonts.Helvetica);
 const contentByPage={1:"Aphyosemion australe",80:"Roloffia",158:"Nothobranchius rachovii",162:"Fundulopanchax gardneri"};
 for(let n=1;n<=162;n++){
   const p=original.addPage([400,600]);
   if(contentByPage[n])p.drawText(contentByPage[n],{x:48,y:520,size:15,font});
 }
 const bytes=await original.save(),pdf=await pdfjs.getDocument(nodePdfOptions(new Uint8Array(bytes))).promise;
 const hits=[],records={},entries=[];let context={};
 try{
   assert.equal(pdf.numPages,162);assert.ok(renderProfile("auto",pdf.numPages).large);
   for(let number=1;number<=pdf.numPages;number++){
     const page=await pdf.getPage(number),viewport=page.getViewport({scale:1}),text=await page.getTextContent();
     const extracted=extractText(text,viewport),request=pdfMatchRequest(extracted,{pdfMode:"historical"},context);
     const result=matcher.scanBlocks(request.blocks,request.options,request.context);
     const merged=mergePdfMatch(extracted,result);context=merged.context;Object.assign(records,merged.records);
     const matches=merged.hits.map((h,i)=>{
       const hit={...h,page:number,key:number+"-"+i};hits.push(hit);
       return {hit,rects:rectangles(extracted.spans,h,viewport,text.styles,pdfjs.Util.transform,{font:"",measureText:t=>({width:t.length*7})})};
     });
     entries.push({number,viewport,matches});page.cleanup();
   }
   assert.deepEqual([...new Set(hits.filter(h=>!h.uncertain).map(h=>h.page))],[1,158,162]);
   assert.ok(hits.some(h=>h.uncertain&&h.page===80));
   assert.deepEqual(adjacentPdfPages(hits,158,162),{previousMatch:1,nextMatch:162,nextReview:null});
   const result=await buildResearchPdf(P,bytes,entries,records,{start:158,end:158,sidebar:true});
   assert.equal(result.panels,1);assert.ok(result.added>0);
   const out=await pdfjs.getDocument(nodePdfOptions(new Uint8Array(result.bytes))).promise;
   try{
     assert.equal(out.numPages,1);
     const p=await out.getPage(1),txt=(await p.getTextContent()).items.map(i=>i.str).join(" ");
     assert.match(txt,/Nothobranchius rachovii/);assert.match(txt,/Taxonomy references/);
     const urls=(await p.getAnnotations()).map(a=>a.url).filter(Boolean);
     assert.ok(urls.some(x=>x.includes("catalogueoflife.org/data/taxon/")));
     assert.ok(urls.some(x=>x.includes("gbif.org/taxon/")));
   }finally{await out.loadingTask.destroy();}
 }finally{await pdf.loadingTask.destroy();}
});
test("Roloffia limited-record patch preserves all former-genus concepts and ranks Epiplatys last",()=>{
 const rows=createLookupIndex(source).search("Roloffia",{limit:500}).rows;
 const genus=rows.filter(r=>r.tier===2&&r.record.rank==="genus");
 assert.ok(genus.length>1);assert.equal(genus.at(-1).record.name,"Epiplatys");
 assert.equal(genus.at(-1).limitedRecord,true);assert.ok(genus.slice(0,-1).every(r=>!r.limitedRecord));
 assert.ok(genus.every(r=>r.ambiguous));
});
test("actual Split hover card is compact, preserves candidate links, and puts Epiplatys last with one copy action",{skip:!JSDOM},()=>{
 const dom=new JSDOM("<main>Roloffia</main>",{url:"https://example.org",runScripts:"outside-only"}),w=dom.window;
 let shade;const attach=w.HTMLElement.prototype.attachShadow;
 w.HTMLElement.prototype.attachShadow=function(opts){shade=attach.call(this,opts);return shade;};
 if(!w.CSSStyleSheet.prototype.replaceSync)w.CSSStyleSheet.prototype.replaceSync=function(){};
 const r=matcher.scanBlocks(["Roloffia"]),hit=r.results[0][0];assert.equal(hit.form,"former-genus");
 for(const file of ["reference-links.js","preview.js"])w.eval(read(file));
 const preview=w.createFishTaxonomyPreview();
 preview.showFor(w.document.querySelector("main"),hit,r.records,true);
 const rows=[...shade.querySelectorAll(".split-candidate")];
 assert.equal(rows.length,hit.ids.length);
 assert.equal(rows.at(-1).querySelector(".candidate-name").textContent,"Epiplatys");
 assert.equal(rows.at(-1).querySelector(".limited-record").textContent,"Limited record");
 assert.equal(shade.querySelectorAll("button.copy-link").length,1);
 assert.equal(shade.querySelector("button.copy-link").textContent,"Copy all links");
 for(const row of rows)assert.ok([...row.querySelectorAll("a[data-source-key]")].every(a=>["col","gbif","inat"].includes(a.dataset.sourceKey)));
 preview.hide();dom.window.close();
});

test("protected PDF error is actionable and does not suggest ignoring encryption",()=>{
  assert.match(pdfExportErrorMessage(new Error("Input document to PDFDocument.load is encrypted")),/protected.*CSV/);
  assert.match(pdfExportErrorMessage(new Error("Password required")),/protected.*CSV/);
  assert.equal(pdfExportErrorMessage(new Error("Network failure")),"Export failed: Network failure");
});
