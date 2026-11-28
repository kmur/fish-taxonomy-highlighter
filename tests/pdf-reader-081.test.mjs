import {nodePdfOptions} from "./pdf-engine-fixture.mjs";
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import {createMatcher} from "../taxonomy.mjs";
import {createLookupIndex} from "../quick-lookup.mjs";
import {buildResearchPdf} from "../pdf-research-export.mjs";
import {renderProfile,isNearlyWhite,inspectBlankPage} from "../pdf-render-health.mjs";
import {canvasPixelRatio,createRenderQueue} from "../pdf-render-queue.mjs";
import * as pdfjs from "../vendor/pdfjs/pdf.min.mjs";
pdfjs.GlobalWorkerOptions.workerSrc=new URL("../vendor/pdfjs/pdf.worker.min.mjs",import.meta.url).href;
const P=createRequire(import.meta.url)("../vendor/pdf-lib/pdf-lib.min.js");
const data=JSON.parse(readFileSync(new URL("../data/fish.json",import.meta.url)));
const matcher=createMatcher(data);
const lookup=createLookupIndex(data);

test("full parenthesized subgenus expression resolves at species rank with source offsets",()=>{
 const phrase="Gambusia (Pseudoxiphophorus) bimaculata";
 for(const opts of [{},{pdfMode:"strict"},{pdfMode:"historical"},{pdfMode:"ocr"}]){
  const text="Name: "+phrase+" Regan 1907";
  const r=matcher.scanBlocks([text],opts),hits=r.results[0];
  assert.equal(hits.length,1);const h=hits[0];
  assert.equal(text.slice(h.start,h.end),phrase);
  assert.equal(h.match_method,"parenthesized-subgenus");assert.equal(h.uncertain,false);
  assert.equal(r.records[h.ids[0]].name,"Pseudoxiphophorus bimaculatus");
  assert.equal(r.records[h.ids[0]].col_id,"4PF3B");
  assert.equal(h.alias_status,"reader_verified_combination");
 }
});
test("historical combination, abbreviated and multiline subgenus, outer parentheses and repeated subspecies",()=>{
 for(const text of ["Gambusia bimaculata","G. (Pseudoxiphophorus) bimaculata","Gambusia (\nPseudoxiphophorus)\nbimaculata","(Pseudoxiphophorus bimaculatus)","Pseudoxiphophorus bimaculatus bimaculatus"]){
   const r=matcher.scanBlocks([text]);const h=r.results[0][0];
   assert.equal(r.results[0].length,1,text);
   assert.equal(r.records[h.ids[0]].name,"Pseudoxiphophorus bimaculatus",text);
   assert.equal(h.uncertain,false,text);
 }
});
test("Quick Lookup uses the same scientific-expression rules and keeps uncertain gender endings review-only",()=>{
 for(const text of ["Gambusia (Pseudoxiphophorus) bimaculata","G. (Pseudoxiphophorus) bimaculata","(Pseudoxiphophorus bimaculatus)","Pseudoxiphophorus bimaculatus bimaculatus"]){
  const r=lookup.search(text).rows[0];
  assert.equal(r.record.col_id,"4PF3B");assert.ok(r.tier<=2);
 }
 const t="Gambusia (Pseudoxiphophorus) bimaculatum";
 const r=matcher.scanBlocks([t]);assert.equal(r.results[0].length,1);assert.ok(r.results[0][0].uncertain);assert.match(r.results[0][0].review_reason,/gender-ending/);
 assert.equal(lookup.search(t).rows[0].tier,6);
 const bad="Gambusia (Aphyosemion) australe";
 const s=matcher.scanBlocks([bad]);assert.ok(s.results[0].every(h=>s.records[h.ids[0]].rank!=="species"));
 assert.equal(lookup.search(bad).rows.length,0);
});
test("parenthetical authors, normal genus-epithet lists and quotes settings retain behavior",()=>{
 const a=matcher.scanBlocks(["Poecilia reticulata (Peters, 1859)"]);
 assert.equal(a.results[0].length,1);
 assert.equal(a.results[0][0].written,"Poecilia reticulata");
 const b=matcher.scanBlocks(['"Gambusia (Pseudoxiphophorus) bimaculata"'],{quotes:false});
 assert.equal(b.results[0].length,0);
});
test("Chrome MV3 policy permits the bundled JPEG 2000 WASM decoder without unsafe JS eval or remote scripts",()=>{
 const manifest=JSON.parse(readFileSync(new URL("../manifest.json",import.meta.url)));
 assert.equal(manifest.content_security_policy.extension_pages,"script-src 'self' 'wasm-unsafe-eval'; object-src 'self';");
});
test("large-PDF rendering limits and blank image diagnosis",async()=>{
 assert.equal(renderProfile("auto",150).large,false);
 const large=renderProfile("auto",548);assert.equal(large.large,true);assert.equal(large.maxConcurrent,1);assert.equal(large.maxCached,2);
 assert.equal(renderProfile("off",548).large,false);assert.equal(renderProfile("on",12).large,true);
 const ratio=canvasPixelRatio(428.4*2.5,653.58*2.5,large.deviceRatio,large.maxPixels);
 assert.ok(428.4*653.58*2.5**2*ratio**2<=large.maxPixels);
 assert.ok(isNearlyWhite(Uint8Array.of(255,255,255,255,255,255,255,255)));
 assert.equal(isNearlyWhite(Uint8Array.of(255,255,255,255,50,20,50,255)),false);
 const page={getOperatorList:async()=>({fnArray:[pdfjs.OPS.paintImageXObject,pdfjs.OPS.paintImageXObject,pdfjs.OPS.paintImageXObject],argsArray:[["a"],["b"],["a"]]}),objs:{get(id,cb){cb(id==="a"?{}:null);}}};
 assert.deepEqual(await inspectBlankPage(page,pdfjs.OPS),{imageCount:2,missing:1});
});
test("research export counts total unique referenced taxa, mentions, and review across continuation sheets",async()=>{
 const source=await P.PDFDocument.create();source.addPage([300,350]);
 const bytes=await source.save(),pdf=await pdfjs.getDocument(nodePdfOptions(new Uint8Array(bytes))).promise;
 const pg=await pdf.getPage(1),viewport=pg.getViewport({scale:1});
 await pdf.loadingTask.destroy();
 const names=["Aphyosemion australe","Poecilia reticulata","Pseudoxiphophorus bimaculatus","Danio rerio","Gambusia aff. bimaculata"];
 const scan=matcher.scanBlocks([names.join(", ")+"; Aphyosemion australe"]);
 const matches=scan.results[0].map(hit=>({hit,rects:[]}));
 const output=await buildResearchPdf(P,bytes,[{number:1,viewport,matches}],scan.records,{sidebar:true,review:true});
 assert.ok(output.outputPages>1);
 const out=await pdfjs.getDocument(nodePdfOptions(new Uint8Array(output.bytes))).promise;
 const pages=[];
 for(let i=1;i<=out.numPages;i++){
  const page=await out.getPage(i);
  const text=(await page.getTextContent()).items.map(x=>x.str).join(" ");
  pages.push(text);
  assert.match(text,/4 distinct taxa \| 5 mentions/);
  assert.match(text,/1 review entries \| 1 review mentions/);
  assert.match(text,/References \d+-\d+ of 5/);
  const annotations=await page.getAnnotations();
  if(i===1)assert.ok(annotations.some(a=>Array.isArray(a.dest)));
  else assert.ok(annotations.some(a=>Array.isArray(a.dest)));
 }
 assert.match(pages[0],/More references \(\d+\)/);
 assert.match(pages[1],/Sheet 1 of \d+/);
 await out.loadingTask.destroy();
});
