import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import {pdfCounts,normalizeExportRange,pdfExportHits,createPdfExportControls,readingPosition} from "../pdf-reading-ui.mjs";
import {createPdfPanelHandler,paintPdfPanel} from "../pdf-panel-bridge.mjs";
import {crowdedPage} from "../taxonomy.mjs";
import {documentCsv} from "../document-export.mjs";
import {buildResearchPdf} from "../pdf-research-export.mjs";
const P=createRequire(import.meta.url)("../vendor/pdf-lib/pdf-lib.min.js");
const JSDOM=process.env.FTH_TEST_DOM_MODULE?(await import(process.env.FTH_TEST_DOM_MODULE)).JSDOM:null;
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const records={a:{name:"Aphyosemion australe",rank:"species",lineage:[]},b:{name:"Epiplatys",rank:"genus",lineage:[]}};
const hits=[{page:1,ids:["a"],written:"Aphyosemion australe"},{page:158,ids:["a"],written:"A. australe"}, {page:158,ids:["b"],written:"Epiplatys"}, {page:158,ids:["a","b"],written:"?",uncertain:true},{page:162,ids:["a"],written:"A. australe"}];
test("document and current page counts exclude unresolved candidates from confirmed totals",()=>{
 assert.deepEqual(pdfCounts(hits,records),{species:1,mentions:3,higher:1,review:1,taxa:2,matchedPages:3,reviewPages:1});
 assert.deepEqual(pdfCounts(hits,records,158),{species:1,mentions:1,higher:1,review:1,taxa:2,matchedPages:1,reviewPages:1});
 assert.equal(pdfCounts(hits,records,2).taxa,0);
});
test("range normalization handles current page, reversed/invalid ranges and all pages",()=>{
 assert.deepEqual(normalizeExportRange("current",158,162,1,162),{start:158,end:158});
 assert.deepEqual(normalizeExportRange("all",158,162,158,158),{start:1,end:162});
 assert.deepEqual(normalizeExportRange("range",158,162,160,20),{start:160,end:160});
 assert.deepEqual(normalizeExportRange("range",158,162,-1,999),{start:1,end:162});
});
test("range CSV and preview share exclusions, distinct species and review semantics",()=>{
 const opts={start:158,end:158,filter:null,review:false,speciesOnly:true};
 const selected=pdfExportHits(hits,records,opts);
 assert.deepEqual(selected,[hits[1]]);
 const csv=documentCsv(selected,records,{title:"Radda.pdf",includeReview:false});
 assert.match(csv,/"158","A. australe"/);assert.doesNotMatch(csv,/"162"/);
 assert.deepEqual(pdfExportHits(hits,records,{...opts,review:true}),[hits[1],hits[3]]);
 assert.deepEqual(pdfExportHits(hits,records,{...opts,speciesOnly:false}),[hits[1],hits[2]]);
});
test("export dialog defaults to current page; presets preserve native settings and update scope/counts", {skip:!JSDOM},()=>{
 const dom=new JSDOM(read("pdf.html")),doc=dom.window.document,$=id=>doc.getElementById(id);
 const ctrl=createPdfExportControls(doc,()=>({hits,records,filter:null}));
 ctrl.open(158,162);
 assert.equal($("export-range-mode").value,"current");
 assert.equal($("export-range-fields").hidden,true);
 assert.equal($("export-start").disabled,true);
 assert.equal(ctrl.read().start,158);assert.equal(ctrl.read().end,158);
 assert.match($("export-preview-counts").textContent,/1 species \(1 mentions\) · 1 higher-rank/);
 const change=(id,value)=>{$(id).value=value;$(id).dispatchEvent(new dom.window.Event("change",{bubbles:true}));};
 change("export-format","research");assert.equal(ctrl.read().sidebar,true);
 assert.equal($("export-preview-overflow").hidden,false);
 assert.equal($("export-review-row").hidden,false);
 change("export-format","csv");assert.equal(ctrl.read().csv,true);assert.equal(ctrl.read().sidebar,false);assert.equal($("export-pdf-options").hidden,true);
 $("export-review").checked=true;$("export-review").dispatchEvent(new dom.window.Event("change",{bubbles:true}));
 assert.match($("export-preview-review").textContent,/1 review mentions included/);
 change("export-range-mode","all");assert.equal(ctrl.read().start,1);assert.equal(ctrl.read().end,162);
 assert.match($("export-preview-counts").textContent,/1 species \(3 mentions\) · 1 higher-rank/);
 change("export-range-mode","range");assert.equal($("export-start").disabled,false);
 change("export-start","160");change("export-end","162");assert.equal(ctrl.read().start,160);assert.equal(ctrl.read().end,162);
 assert.match($("export-preview-counts").textContent,/1 species · 1 mentions/);
 ctrl.open(33,162);assert.equal(ctrl.read().start,33);assert.equal(ctrl.read().end,33);assert.equal($("export-start").disabled,true);
 change("export-format","linked");assert.equal(ctrl.read().sidebar,false);assert.equal(ctrl.read().review,false);
 dom.window.close();
});
test("reading position uses page-relative fractions across zoom and clamps values",()=>{
 assert.deepEqual(readingPosition(158,{top:-200,height:800},{top:0}),{page:158,fraction:.25});
 assert.deepEqual(readingPosition(158,{top:40,height:800},{top:0}),{page:158,fraction:0});
 assert.equal(readingPosition(null,null,null),null);
});
test("additional right pane buttons obey active PDF tab and availability",()=>{
 const calls=[];let state={total:162,canReturnReading:true};
 const fn=createPdfPanelHandler({tabId:1,extensionId:"fth",getState:()=>state,toggleReading:()=>calls.push("reading"),returnReading:()=>calls.push("return")});
 const send=(command,tabId=1)=>{let response;fn({type:"fth-pdf-panel",tabId,command},{id:"fth"},r=>response=r);return response;};
 assert.equal(send("reading-mode",2),undefined);assert.equal(send("reading-mode").ok,true);assert.equal(send("return-reading").ok,true);
 assert.deepEqual(calls,["reading","return"]);
 state={total:0,canReturnReading:false};assert.equal(send("reading-mode").ok,false);assert.equal(send("return-reading").ok,false);
});
test("right panel displays document statistics, scan progress and reading state", {skip:!JSDOM},()=>{
 const dom=new JSDOM(read("panel.html")),doc=dom.window.document,$=id=>doc.getElementById(id);
 paintPdfPanel(doc,{ok:true,total:162,page:158,state:"scanning",progress:80,counts:pdfCounts(hits,records),pageCounts:pdfCounts(hits,records,158),reading:true,canReturnReading:true});
 assert.equal($("pdf-panel-progress").hidden,false);assert.equal($("pdf-panel-progress").value,80);
 assert.equal($("pdf-stat-species").textContent,"1");assert.match($("pdf-stat-current").textContent,/1 species · 1 mentions · 1 higher rank · 1 review/);
 assert.equal($("pdf-panel-reading").textContent,"Exit reading mode");assert.equal($("pdf-panel-return").disabled,false);
 paintPdfPanel(doc,null);assert.equal($("pdf-panel-counts").hidden,true);assert.equal($("pdf-panel-progress").hidden,true);assert.equal($("pdf-panel-reading").disabled,true);
 dom.window.close();
});
test("ordinary body text near badges causes automatic underlines even if matches do not overlap each other",()=>{
 const matched=Array.from({length:8},(_,i)=>({x:100,y:50+i*35,width:70,height:10}));
 const badges=matched.map((rect,index)=>({rect,label:"AKA ↗",index}));
 assert.equal(crowdedPage(badges,matched,1),false);
 const body=matched.flatMap(r=>[r,{x:30,y:r.y-10,width:250,height:9}]);
 assert.equal(crowdedPage(badges.map(b=>({...b,index:-1})),body,1),true);
});
test("toolbar keeps core actions available and secondary settings inside accessible menus",()=>{
 const html=read("pdf.html");
 for(const id of ["pdf-prev","page-number","pdf-next","fit-width","ocr-tools-toggle","toggle-matches","export","pdf-reading-mode","pdf-file-menu","pdf-options","pdf-more","ocr-return","export-format"])assert.ok(html.includes('id="'+id+'"'));
 assert.match(read("pdf.mjs"),/pdfMatchesVisible:show/);assert.match(read("pdf.mjs"),/badgesForced\.add\(entry\.number\)/);
});
test("crowded PDF prose with 1-5 badges switches to underlines when overlapping body text, and stays badges when clear",()=>{
 const sparse=Array.from({length:3},(_,i)=>({rect:{x:100,y:60+i*120,width:70,height:10},label:"BasinMap ↗",index:-1}));
 const bodyClear=[{x:30,y:80,width:240,height:10},{x:30,y:200,width:240,height:10}];
 assert.equal(crowdedPage(sparse,bodyClear,1),false);
 const bodyAbove=[{x:80,y:45,width:180,height:10},{x:80,y:165,width:180,height:10},{x:80,y:285,width:180,height:10}];
 assert.equal(crowdedPage(sparse,bodyAbove,1),true);
});
test("subset PDF export copies only selected pages and prunes unreferenced payloads",async()=>{
 const src=await P.PDFDocument.create();
 const p1=src.addPage([300,400]);
 p1.drawText("Aphyosemion australe",{x:30,y:340,size:12});
 const blobText=Array.from({length:250},(_,i)=>`Line ${i}: Epiplatys fasciolatus Nothobranchius rachovii Fundulopanchax gardneri`).join(" ");
 for(let n=2;n<=10;n++){
  const p=src.addPage([300,400]);
  for(let row=0;row<18;row++)p.drawText(blobText.slice(row*45,row*45+60),{x:20,y:380-row*16,size:9});
 }
 const fullBytes=await src.save();
 const entries=Array.from({length:10},(_,i)=>({number:i+1,viewport:{width:300,height:400,convertToPdfPoint:(x,y)=>[x,400-y]},matches:[]}));
 const subset=await buildResearchPdf(P,fullBytes,entries,records,{start:1,end:1,sidebar:false,highlights:false});
 assert.equal(subset.outputPages,1);
 assert.ok(subset.bytes.length<fullBytes.length*0.4,"subset PDF should prune pages 2-10 payload ("+subset.bytes.length+" vs "+fullBytes.length+")");
});
test("documentCsv appends BasinMap columns only when basinMapDoc is supplied",()=>{
 const bmRecords={a:{id:"a",col_id:"COL123",name:"Aphyosemion australe",accepted_name:"Aphyosemion australe",rank:"species",lineage:[]}};
 const bmHits=[{page:1,ids:["a"],written:"Aphyosemion australe"}];
 const withoutBm=documentCsv(bmHits,bmRecords,{title:"doc.pdf",basinMapDoc:null});
 assert.doesNotMatch(withoutBm,/BasinMap URL/);
 const fakeBmDoc={schema:"basinmap-species-maps/1",maps:[{id:"default",title:"Killifish"}],species:{COL123:["Aphyosemion australe",[[0,12,4]],{}]}};
 const withBm=documentCsv(bmHits,bmRecords,{title:"doc.pdf",basinMapDoc:fakeBmDoc});
 assert.match(withBm,/BasinMap URL/);
 assert.match(withBm,/https:\/\/(?:staging\.)?basinmap\.org\/\?species=COL123/);
});
