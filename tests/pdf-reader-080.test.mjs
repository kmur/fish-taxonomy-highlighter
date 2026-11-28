import {nodePdfOptions} from "./pdf-engine-fixture.mjs";
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import {createMatcher} from "../taxonomy.mjs";
import {documentCsv,documentExportFilename} from "../document-export.mjs";
import {createRenderQueue,canvasPixelRatio} from "../pdf-render-queue.mjs";
import {buildResearchPdf} from "../pdf-research-export.mjs";
import {extractText,rectangles} from "../pdf-text.mjs";
import * as pdfjs from "../vendor/pdfjs/pdf.min.mjs";
pdfjs.GlobalWorkerOptions.workerSrc=new URL("../vendor/pdfjs/pdf.worker.min.mjs",import.meta.url).href;
const P=createRequire(import.meta.url)("../vendor/pdf-lib/pdf-lib.min.js");
const source=JSON.parse(readFileSync(new URL("../data/fish.json",import.meta.url)));
const matcher=createMatcher(source);
const sample="Nothobranchius? (walkeri, orthonotus, melanospilus, neumaniu, guenthert, taemopygus, and possibly others, such as sjoestedti and microlepis).";
test("historical genus list pins the original genus, tolerates OCR footnotes, tentative placement",()=>{
  const r=matcher.scanBlocks([sample],{pdfMode:"historical"});
  const species=r.results[0].filter(h=>r.records[h.ids[0]].rank==="species");
  assert.deepEqual(species.map(h=>h.written),["walkeri","orthonotus","melanospilus","microlepis"]);
  assert.equal(r.records[species[0].ids[0]].name,"Fundulopanchax walkeri");
  assert.ok(species.every(h=>!h.uncertain&&h.context_genus==="Nothobranchius"));
  assert.ok(species.at(-1).author_tentative);
  assert.equal(matcher.scanBlocks([sample],{pdfMode:"strict"}).results[0].length,1);
});
test("OCR-assisted context produces review-only alternatives for the four unresolved names",()=>{
  const r=matcher.scanBlocks([sample],{pdfMode:"ocr"});
  const review=r.results[0].filter(h=>h.uncertain);
  assert.deepEqual(review.map(h=>h.written),["neumaniu","guenthert","taemopygus","sjoestedti"]);
  assert.deepEqual(review.map(h=>r.records[h.ids[0]].name),["Nothobranchius neumanni","Nothobranchius guentheri","Nothobranchius taeniopygus","Fundulopanchax sjostedti"]);
});
test("repeated epithets require a preceding named species and do not cross genus boundaries",()=>{
 const r=matcher.scanBlocks(["Profundulus labialis and P. punctatus. The fish is larger than punctatus. Aphyosemion australe. The word punctatus here is unrelated."],{pdfMode:"historical"});
 assert.equal(r.results[0].filter(h=>h.match_method==="repeated-epithet").length,1);
 assert.equal(matcher.scanBlocks(["The punctatus is larger."],{pdfMode:"historical"}).results[0].length,0);
 const heading=matcher.scanBlocks(["APHYOSEMION AUSTRALE"],{pdfMode:"historical"});assert.ok(heading.results[0].some(h=>heading.records[h.ids[0]].name==="Aphyosemion australe"));
});
test("Chrom abbreviation uses scoped CoL and reader-verified combinations",()=>{
 const r=matcher.scanBlocks(["Chrom. volcanum 'Kompina' CO3/14","Chrom. splendopleure"]);
 assert.equal(r.records[r.results[0][0].ids[0]].name,"Aphyosemion volcanum");
 assert.equal(r.results[0][0].alias_status,"reader_verified_combination");
 assert.ok(r.results[1][0].uncertain);
});
test("document CSV uses explicit URLs, pages, original names and optional individual review rows",()=>{
 const r=matcher.scanBlocks([sample],{pdfMode:"ocr"});
 const hits=r.results[0].map(h=>({...h,page:16}));
 const csv=documentCsv(hits,r.records,{title:"Studies.pdf",includeReview:true,mentions:true});
 assert.match(csv,/"Document","PDF pages"/);assert.match(csv,/"FishBase URL","iNaturalist URL","IUCN URL"/);
 assert.match(csv,/"Studies.pdf","16","walkeri","Nothobranchius walkeri","Fundulopanchax walkeri"/);
 assert.match(csv,/https:\/\/www.gbif.org\/taxon\/6JRSY/);
 assert.match(csv,/OCR correction candidate/);
 assert.equal(documentExportFilename("Studies of fish-taxonomy-linked-taxonomy-linked.pdf","csv",{page:16}),"Studies-of-fish-taxonomy-page-16.csv");
});
test("bounded render queue cancels old work, caps active/cache, prioritizes current pages",async()=>{
 const active=new Set(),released=new Set();let peak=0;
 const jobs=new Map();
 const q=createRenderQueue({render:async e=>{active.add(e);peak=Math.max(peak,active.size);let resolve;const p=new Promise(r=>resolve=r);jobs.set(e,resolve);const value=await p;active.delete(e);return value;},release:e=>released.add(e),cancel:e=>jobs.get(e)?.(false),maxConcurrent:2,maxCached:3});
 q.setDesired([1,2,3]);await Promise.resolve();q.setDesired([99,100,101]);
 await new Promise(r=>setTimeout(r,0));assert.ok(released.has(1)&&released.has(2));
 jobs.get(99)(true);jobs.get(100)(true);await new Promise(r=>setTimeout(r,0));jobs.get(101)(true);
 await q.settled();assert.equal(q.stats().cached,3);assert.ok(peak<=2);
 q.reset();assert.equal(q.stats().cached,0);
 assert.ok(canvasPixelRatio(1600,2200,2)**2*1600*2200<=6000001);
});
async function fixture(rotation=0){
 const d=await P.PDFDocument.create(),p=d.addPage([400,600]),font=await d.embedFont(P.StandardFonts.Helvetica);
 p.setCropBox(20,30,350,530);p.setRotation(P.degrees(rotation));
 p.drawText("Aphyosemion australe",{x:50,y:400,size:15,font});
 return d.save();
}
async function scan(bytes){
 const pdf=await pdfjs.getDocument(nodePdfOptions(new Uint8Array(bytes))).promise;
 const entries=[],records={};
 for(let i=1;i<=pdf.numPages;i++){
  const page=await pdf.getPage(i),viewport=page.getViewport({scale:1}),content=await page.getTextContent(),text=extractText(content,viewport);
  const r=matcher.scanBlocks([text.text],{pdfMode:"historical"});Object.assign(records,r.records);
  const matches=r.results[0].map(hit=>({hit:{...hit,page:i},rects:rectangles(text.spans,hit,viewport,content.styles,pdfjs.Util.transform,{font:"",measureText:t=>({width:t.length*7})})}));
  entries.push({number:i,viewport,matches});
 }
 await pdf.loadingTask.destroy();return {entries,records};
}
test("re-export is idempotent for existing CoL annotation rectangles",async()=>{
 const bytes=await fixture(),{entries,records}=await scan(bytes);
 const a=await buildResearchPdf(P,bytes,entries,records);assert.ok(a.added>0);
 const b=await buildResearchPdf(P,a.bytes,entries,records);
 assert.equal(b.added,0);assert.equal(b.skipped,a.added);
 const p=await P.PDFDocument.load(b.bytes);assert.equal(p.getPage(0).node.Annots().size(),a.added);
});
test("research sidebar expands crop without removing source text and exposes all available link providers for rotated pages",async()=>{
 for(const rotate of [0,90,180,270]){
   const bytes=await fixture(rotate),{entries,records}=await scan(bytes);
   const result=await buildResearchPdf(P,bytes,entries,records,{sidebar:true});
   assert.equal(result.panels,1);
   const normalized=await P.PDFDocument.load(result.bytes),box=normalized.getPage(0).getMediaBox();
   assert.ok(box.x>=0&&box.y>=0);
   const pdf=await pdfjs.getDocument(nodePdfOptions(new Uint8Array(result.bytes))).promise;
   const p=await pdf.getPage(1),v=p.getViewport({scale:1});
   assert.ok(Math.abs(v.width-entries[0].viewport.width-255)<.01);assert.equal(v.height,entries[0].viewport.height);
   const raw=(await p.getTextContent()).items.map(i=>i.str).join(" ");
   assert.match(raw,/Aphyosemion australe/);assert.match(raw,/Taxonomy references/);
   const links=(await p.getAnnotations()).map(a=>a.url).filter(Boolean);
   assert.ok(links.some(u=>u.includes("catalogueoflife.org/data/taxon/FL4M")));
   assert.ok(links.some(u=>u.includes("gbif.org/taxon/FL4M")));
   assert.ok(links.some(u=>u.includes("inaturalist.org/taxa/")));
   await pdf.loadingTask.destroy();
 }
});
test("rapid return to a cancelled page queues a fresh render",async()=>{
 const resolvers=new Map();let starts=[];
 const q=createRenderQueue({render:e=>new Promise(r=>{starts.push(e);resolvers.set(e,r);}),release(){},cancel:e=>resolvers.get(e)?.(false),maxConcurrent:1,maxCached:2});
 q.setDesired([1]);await Promise.resolve();q.setDesired([2]);q.setDesired([1]);
 await new Promise(r=>setTimeout(r,0));assert.deepEqual(starts,[1,1]);resolvers.get(1)(true);
 await q.settled();assert.equal(q.stats().cached,1);
});
