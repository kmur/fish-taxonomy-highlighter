import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createMatcher} from "../taxonomy.mjs";
import {createLookupIndex} from "../quick-lookup.mjs";
import {createSummary} from "../summary.mjs";
import {renderOcrLayer,selectedOcrRange,findOcrMatches,applyDocumentCorrections} from "../pdf-ocr.mjs";
const source=JSON.parse(readFileSync(new URL("../data/fish.json",import.meta.url)));
const matcher=createMatcher(source);
const OCR="22. HAPLOCHILUS: SPILAUCHEN.\nPeeilia spilauchena, A. Dum.\nApocheilichthys typus, Bleck.\nPreeilia bensonii, Peters.\nHaplochilus spilauehen, Giinth.\nHiplochilichthys spilauchen, part.";
const JSDOM=process.env.FTH_TEST_DOM_MODULE?(await import(process.env.FTH_TEST_DOM_MODULE)).JSDOM:null;
test("historical punctuation is exact; nearby OCR errors are review-only with source offsets",()=>{
 const r=matcher.scanBlocks([OCR],{pdfMode:"ocr"});
 assert.equal(r.results[0].length,6);
 const [heading,...rest]=r.results[0];assert.equal(heading.match_method,"ocr-punctuation");assert.equal(heading.uncertain,false);
 for(const h of rest){assert.equal(h.uncertain,true);assert.equal(h.match_method,"ocr-candidate");assert.equal(h.written,OCR.slice(h.start,h.end));assert.equal(r.records[h.ids[0]].name,"Aplocheilichthys spilauchen");}
 const web=matcher.scanBlocks([OCR]);assert.ok(web.results[0].every(h=>h.match_method!=="ocr-candidate"&&h.match_method!=="ocr-punctuation"));
});
test("reviewed Chromaphyosemion combinations include abbreviated and subgenus expressions",()=>{
 for(const [query,id] of [["Chromaphyosemion bitaeniatum 'Ijebu Ode'","FL4Z"],["Chrom. bitaeniatum","FL4Z"],["Aphyosemion (Chromaphyosemion) bitaeniatum","FL4Z"],["Chrom. bivittatum","FL59"],["Chrom. loennbergii","FL9D"],["Chrom. poliaki","FLBJ"]]){
  const s=matcher.scanBlocks([query]);assert.equal(s.results[0].length,1,query);const h=s.results[0][0];assert.equal(h.uncertain,false);assert.equal(s.records[h.ids[0]].col_id,id);
 }
 const idx=createLookupIndex(source);assert.equal(idx.search("Chrom. bitaeniatum").rows[0].record.col_id,"FL4Z");
 assert.ok(matcher.scan("Chrom. splendopleure")[0].uncertain);
});
test("OCR search matches literal punctuation and original offsets; document corrections replace overlaps",()=>{
 assert.deepEqual(findOcrMatches("one (fish) and (FISH)","(fish)",2),[{page:2,start:4,end:10},{page:2,start:15,end:21}]);
 const h={start:4,end:10,ids:[100],match_method:"manual-ocr"};
 const result=applyDocumentCorrections([{hit:{start:3,end:5}},{hit:{start:11,end:13}}],[h],()=>[{x:1,y:2}]);
 assert.equal(result.length,2);assert.equal(result[0].hit,h);assert.equal(result[0].rects.length,1);
});
test("OCR visual text uses source offsets and text-only selection", {skip:!JSDOM},()=>{
 const dom=new JSDOM('<div class="pdf-page" data-page="5"><div id="layer"></div></div>'),doc=dom.window.document,layer=doc.getElementById("layer");
 const ex={text:"Haplochilus spilauchen",styles:{f:{fontFamily:"serif",ascent:.8}},spans:[{start:0,end:22,item:{str:"Haplochilus spilauchen",fontName:"f",width:100,transform:[10,0,0,10,20,40]},itemStart:0}]};
 const measure={measureText:t=>({width:t.length*5})};
 renderOcrLayer(doc,layer,ex,{transform:[1,0,0,-1,0,200],scale:1},2,measure,"overlay");
 assert.equal(layer.querySelector("[data-start]").textContent,ex.text);assert.match(layer.querySelector("[data-start]").style.transform,/scaleX/);
 renderOcrLayer(doc,layer,ex,{transform:[1,0,0,-1,0,200],scale:1},2,measure,"text");
 const pre=layer.querySelector("pre"),range=doc.createRange();range.setStart(pre.firstChild,0);range.setEnd(pre.firstChild,11);const sel=dom.window.getSelection();sel.addRange(range);
 assert.deepEqual(selectedOcrRange(sel),{page:5,start:0,end:11});dom.window.close();
});
test("web panel shows flat species cards and links, visible section pinning, and navigation", {skip:!JSDOM},async()=>{
 const dom=new JSDOM('<div id="summary"></div>');globalThis.document=dom.window.document;
 globalThis.chrome={storage:{local:{get:async()=>({}),set:async()=>{},remove:async()=>{}},onChanged:{addListener(){}}},runtime:{sendMessage:async()=>({groups:[]})}};
 const actions=[];
 try{
  const r=matcher.scanBlocks(["Chromaphyosemion bitaeniatum 'Ijebu Ode'","Aphyosemion australe","Aphyosemion australe"]);
  const hits=r.results.flatMap((a,i)=>a.map(h=>({...h,key:"k"+i})));
  const root=document.getElementById("summary");
  const summary=createSummary(root,{webViews:true,focus:(id,key)=>actions.push(key),jump(){},scopeChanged(){},exportWeb(){}});
  summary.render({state:"ready",title:"Auction",sourceKey:"auction",hits,records:r.records});await Promise.resolve();
  const click=t=>[...root.querySelectorAll("button")].find(b=>b.textContent===t).click();
  assert.match(root.textContent,/Aphyosemion bitaeniatum/);assert.match(root.textContent,/As written: Chromaphyosemion bitaeniatum/);
  assert.match(root.textContent,/2 mentions/);assert.ok(root.querySelector('a[href*="iucnredlist.org"]'));
  click("Visible section");summary.setVisible(["k1","k2"]);assert.doesNotMatch(root.textContent,/Aphyosemion bitaeniatum/);
  click("Pin section");summary.setVisible(["k0"]);assert.match(root.textContent,/Aphyosemion australe/);
  click("Unpin");assert.match(root.textContent,/Aphyosemion bitaeniatum/);assert.doesNotMatch(root.textContent,/Aphyosemion australe/);
  click("This webpage");const australe=[...root.querySelectorAll(".species-card")].find(c=>c.textContent.includes("Aphyosemion australe"));
  [...australe.querySelectorAll("button")].find(b=>b.textContent==="Show").click();assert.equal(actions.at(-1),"k1");
  const card=[...root.querySelectorAll(".species-card")].find(c=>c.textContent.includes("Aphyosemion australe"));[...card.querySelectorAll("button")].find(b=>b.textContent==="›").click();assert.equal(actions.at(-1),"k2");
  click("Taxonomy");assert.match(root.textContent,/Taxonomic summary/);
 }finally{delete globalThis.document;delete globalThis.chrome;dom.window.close();}
});
test("web PDF capture sanitizes live content and preserves references without page scripts", {skip:!JSDOM}, async()=>{
 const dom=new JSDOM('<main><article><h2>Chromaphyosemion bitaeniatum</h2><p>Aphyosemion australe <a href="https://example.org/authored">source</a></p><script>bad()</script><form><input value="private"></form><p hidden>Danio rerio</p></article></main>',{url:"https://example.org/lots?token=private&auction=sample",runScripts:"outside-only"});
 const w=dom.window,handlers=[];
 w.chrome={runtime:{id:"test",onMessage:{addListener(fn){handlers.push(fn);}},async sendMessage(req){return matcher.scanBlocks(req.blocks,{}, {},req.hints);}}};
 for(const file of ["reference-links.js","research-export.js","selection-export.js"])w.eval(readFileSync(new URL("../"+file,import.meta.url),"utf8"));
 const answer=await new Promise(resolve=>handlers[0]({type:"research-selection",source:"web-pdf",scope:"page",options:{annotations:true,images:false,providers:["col"]},copy:false},{id:"test"},resolve));
 assert.ok(!answer.error,answer.error);const p=answer.payload;
 assert.match(p.html,/catalogueoflife.org\/data\/taxon\/FL4Z/);assert.match(p.html,/example.org\/authored/);assert.doesNotMatch(p.html,/bad\(\)|private|Danio rerio/);
 assert.match(p.url,/auction=sample/);assert.doesNotMatch(p.url,/token=/);assert.equal(p.hits.length,2);dom.window.close();
});
test("full-color capture preserves safe layout, palette, embedded images and static button labels", {skip:!JSDOM}, async()=>{
 const dom=new JSDOM('<main style="background-color:#202020;color:white"><div style="display:grid;grid-template-columns:1fr 1fr;gap:12px"><article style="background-color:#303030;border:1px solid #555;padding:12px"><h2>Aphyosemion australe</h2><img src="https://example.org/fish.jpg" alt="Fish photo"><button style="background-color:#456a8b;color:white" onclick="bad()">See details</button><form><input value="private"></form></article></div></main>',{url:"https://example.org/lots",runScripts:"outside-only"});
 const w=dom.window,handlers=[],img=w.document.querySelector("img");
 Object.defineProperties(img,{complete:{value:true},naturalWidth:{value:200},naturalHeight:{value:100}});
 w.HTMLCanvasElement.prototype.getContext=()=>({drawImage(){}});
 w.HTMLCanvasElement.prototype.toDataURL=()=>"data:image/png;base64,iVBORw0KGgo=";
 w.chrome={runtime:{id:"test",onMessage:{addListener(fn){handlers.push(fn);}},async sendMessage(req){return matcher.scanBlocks(req.blocks,{}, {},req.hints);}}};
 for(const file of ["reference-links.js","research-export.js","selection-export.js"])w.eval(readFileSync(new URL("../"+file,import.meta.url),"utf8"));
 const answer=await new Promise(resolve=>handlers[0]({type:"research-selection",source:"web-pdf",scope:"page",options:{layout:"original",annotations:true,images:true,providers:["col"]},copy:false},{id:"test"},resolve));
 assert.ok(!answer.error,answer.error);
 const p=answer.payload;assert.equal(p.images,1);assert.equal(p.palette.backgroundColor,"rgb(32, 32, 32)");
 assert.match(p.html,/background-color: rgb\(48, 48, 48\)/);assert.match(p.html,/display: grid/);assert.match(p.html,/data:image\/png;base64/);assert.match(p.html,/See details/);assert.match(p.html,/catalogueoflife.org/);
 assert.doesNotMatch(p.html,/onclick|private|<form|https:\/\/example.org\/fish.jpg/);dom.window.close();
});
