import {nodePdfOptions} from "./pdf-engine-fixture.mjs";
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import {createMatcher} from "../taxonomy.mjs";
import {extractText,rectangles,pdfRectFromViewport} from "../pdf-text.mjs";
import {pdfMatchRequest,mergePdfMatch} from "../pdf-scan.mjs";
import * as pdfjs from "../vendor/pdfjs/pdf.min.mjs";
const require=createRequire(import.meta.url);
const {PDFDocument,StandardFonts,degrees}=require("../vendor/pdf-lib/pdf-lib.min.js");
pdfjs.GlobalWorkerOptions.workerSrc=new URL("../vendor/pdfjs/pdf.worker.min.mjs",import.meta.url).href;
const matcher=createMatcher(JSON.parse(readFileSync(new URL("../data/fish.json",import.meta.url))));
const measure={font:"",measureText:s=>({width:[...s].length*5})};
const match=(ex,ctx={})=>{
 const q=pdfMatchRequest(ex,{context:true,quotes:true},ctx);
 return mergePdfMatch(ex,matcher.scanBlocks(q.blocks,q.options,q.context,[],q.pdfHyphens));
};
const names=result=>result.hits.filter(h=>!h.uncertain&&result.records[h.ids[0]]?.rank==="species").map(h=>result.records[h.ids[0]].name);

async function fixture(rotation=0,crop=true){
 const doc=await PDFDocument.create(),page=doc.addPage([660,800]),font=await doc.embedFont(StandardFonts.Helvetica);
 if(crop)page.setCropBox(40,50,580,700);
 if(rotation)page.setRotation(degrees(rotation));
 const draw=(text,x,y,size=10)=>page.drawText(text,{x,y,size,font});
 draw("A full-width academic journal heading across both columns",70,720,15);
 const left=["The Genus Aphyosemion","Aphyosemion aus-","trale, bivittatum and cognatum.","The historical taxa were reviewed.","Aphyosemion spurelli and","Aphyosemion multicolour."];
 const right=['"filamentosum" is a quoted epithet.',"The second column discusses fishes.","Poecilia reticulata and wingei.","Starksia y-","lineata and other species.","A separate scientific discussion."];
 for(let i=0;i<left.length;i++){
   draw(left[i],70,675-i*15);
   draw(right[i],365,675-i*15);
 }
 if(crop)draw("Danio rerio",70,20); // not visible under CropBox
 const pdf=await pdfjs.getDocument(nodePdfOptions(new Uint8Array(await doc.save()))).promise;
 const resultPage=await pdf.getPage(1),viewport=resultPage.getViewport({scale:1});
 const content=await resultPage.getTextContent();
 return {pdf,viewport,content,ex:extractText(content,viewport)};
}
test("two-column journal reading order, headings and independent genus contexts",async()=>{
 const {pdf,ex}=await fixture();
 try{
  assert.equal(ex.layout,"columns");
  assert.ok(ex.blocks.some(b=>b.kind==="left")&&ex.blocks.some(b=>b.kind==="right"));
  const left=ex.blocks.find(b=>b.kind==="left"),right=ex.blocks.find(b=>b.kind==="right");
  assert.ok(left.text.includes("Aphyosemion aus-trale"));
  assert.ok(right.text.includes("Starksia y-lineata"));
  assert.ok(!left.text.includes("Poecilia"));
  assert.ok(!ex.text.includes("Danio rerio"));
  const result=match(ex);
  const confirmed=names(result);
  assert.ok(confirmed.includes("Aphyosemion australe"));
  assert.ok(confirmed.includes("Aphyosemion bivittatum"));
  assert.ok(confirmed.includes("Fundulopanchax walkeri"));
  assert.ok(confirmed.includes("Aphyosemion bitaeniatum"));
  assert.ok(confirmed.includes("Poecilia wingei"));
  assert.ok(confirmed.includes("Starksia y-lineata"));
  assert.ok(!confirmed.includes("Fundulopanchax filamentosus"),"left genus context must not leak into right column");
  const rejoined=result.hits.find(h=>h.rejoined_line_break);
  assert.equal(rejoined.source_written,"Aphyosemion aus-trale");
  assert.equal(ex.text.slice(rejoined.start,rejoined.end),rejoined.source_written);
  assert.equal(result.hits.find(h=>h.written==="Starksia y-lineata")?.rejoined_line_break,undefined);
 }finally{await pdf.loadingTask.destroy();}
});
for(const rotation of [0,90,180,270])test("CropBox and rotation "+rotation+" retain overlay and annotation bounds",async()=>{
 const {pdf,ex,viewport,content}=await fixture(rotation);
 try{
  assert.equal(ex.layout,"columns");
  const hit=match(ex).hits.find(h=>h.rejoined_line_break);
  assert.ok(hit);
  const rects=rectangles(ex.spans,hit,viewport,content.styles,pdfjs.Util.transform,measure);
  assert.ok(rects.length>=2,"both broken lines retain their own rectangles");
  for(const rect of rects){
    assert.ok(rect.x>=0&&rect.y>=0&&rect.x+rect.width<=viewport.width+.001&&rect.y+rect.height<=viewport.height+.001);
    const bounds=pdfRectFromViewport(viewport,rect);
    assert.ok(bounds);
    assert.ok(bounds[0]>=40&&bounds[1]>=50&&bounds[2]<=620&&bounds[3]<=750);
    const corners=[[bounds[0],bounds[1]],[bounds[2],bounds[3]]].map(p=>viewport.convertToViewportPoint(...p));
    assert.ok(Math.abs(Math.min(...corners.map(p=>p[0]))-rect.x)<.01);
    assert.ok(Math.abs(Math.min(...corners.map(p=>p[1]))-rect.y)<.01);
  }
 }finally{await pdf.loadingTask.destroy();}
});
test("single column with font-run splits does not become two columns",()=>{
 const items=[];
 for(let y=720;y>=570;y-=15){
   items.push({str:"A single sentence with",transform:[10,0,0,10,65,y],width:215,height:10},
   {str:" italic text continuing across the line.",transform:[10,0,0,10,280,y],width:250,height:10,hasEOL:true});
 }
 const ex=extractText({items},{width:600,height:800,transform:[1,0,0,-1,0,800],scale:1,rotation:0});
 assert.equal(ex.layout,"single");
});
test("line-break repair is taxonomy-confirmed and offsets point to the printed text",()=>{
 const text="Aphyosemion aus-trale. Starksia y-lineata. an ordinary non-fish phrase.";
 const points=[text.indexOf("aus-")+3,text.indexOf("y-")+1,text.indexOf("non-")+3];
 const r=matcher.scanBlocks([text],{}, {},[],[points]);
 const species=r.results[0].filter(h=>!h.uncertain&&r.records[h.ids[0]].rank==="species");
 assert.equal(species[0].written,"Aphyosemion australe");
 assert.equal(species[0].source_written,"Aphyosemion aus-trale");
 assert.equal(text.slice(species[0].start,species[0].end),species[0].source_written);
 assert.equal(species[1].written,"Starksia y-lineata");
 assert.equal(species[1].rejoined_line_break,undefined);
});
test("two-column PDF systematic index keeps column contexts isolated and continues numbered lists cleanly",async()=>{
 const doc=await PDFDocument.create(),page=doc.addPage([660,800]),font=await doc.embedFont(StandardFonts.Helvetica);
 const draw=(text,x,y,size=10)=>page.drawText(text,{x,y,size,font});
 draw("SYSTEMATIC INDEX.",250,740,13);
 const left=[
  "4. Alestes (con.).         Page",
  "   11. lateralis, Blgr. ... 204",
  "5. Micralestes, Blgr. ..... 223",
  "   5. urotænia, Blgr. ..... 228",
  "10. Phago, Gthr. .......... 246",
  "   1. loricatus, Gthr. .... 247",
 ];
 const right=[
  "10. Phago (con.).          Page",
  "   2. intermedius, Blgr. .. 247",
  "   3. boulengeri, Schilth.  248",
  "11. Neoborus, Blgr. ....... 249",
  "   1. ornatus, Blgr. ...... 250",
  "14. Nannæthiops, Gthr. .... 254",
  "   1. unitæniatus, Gthr. .. 254",
  "16. Distichodus, M. & T. .. 258",
  "   1. affinis, Gthr. ...... 260",
 ];
 for(let i=0;i<left.length;i++)draw(left[i],55,700-i*16);
 for(let i=0;i<right.length;i++)draw(right[i],350,700-i*16);
 const pdf=await pdfjs.getDocument(nodePdfOptions(new Uint8Array(await doc.save()))).promise;
 try{
  const p=await pdf.getPage(1),vp=p.getViewport({scale:1}),content=await p.getTextContent();
  const ex=extractText(content,vp);
  assert.equal(ex.layout,"columns");
  const result=match(ex);
  const confirmed=names(result);
  for(const expected of [
   "Brycinus lateralis",
   "Phenacogrammus urotaenia",
   "Phago loricatus",
   "Phago intermedius",
   "Phago boulengeri",
   "Ichthyborus ornatus",
   "Nannaethiops unitaeniatus",
   "Distichodus affinis",
  ])assert.ok(confirmed.includes(expected),"Missing expected two-column catalogue species: "+expected+" (got: "+confirmed.join(", ")+")");
 }finally{await pdf.loadingTask.destroy();}

 // Cross-column numbered continuation WITHOUT repeating "(con.)" on the right column.
 const doc3=await PDFDocument.create(),p3=doc3.addPage([660,800]),f3=await doc3.embedFont(StandardFonts.Helvetica);
 const d3=(text,x,y)=>p3.drawText(text,{x,y,size:10,font:f3});
 const left3=["4. Alestes, Gill ......... 200","   1. macrolepidotus ..... 201","   2. nurse, Rüpp. ....... 202","   3. brevis, Blgr. ...... 203","10. Phago, Gthr. ......... 246","   1. loricatus, Gthr. ... 247"];
 const right3=["   2. intermedius, Blgr. . 247","   3. boulengeri, Schilth 248","16. Distichodus, M. & T. . 258","   1. affinis, Gthr. ..... 260","   2. altus, Blgr. ....... 261","   3. notospilus, Gthr. .. 262"];
 for(let i=0;i<left3.length;i++)d3(left3[i],55,700-i*16);
 for(let i=0;i<right3.length;i++)d3(right3[i],350,700-i*16);
 const pdf3=await pdfjs.getDocument(nodePdfOptions(new Uint8Array(await doc3.save()))).promise;
 try{
  const p=await pdf3.getPage(1),vp=p.getViewport({scale:1}),content=await p.getTextContent();
  const ex=extractText(content,vp);
  assert.equal(ex.layout,"columns");
  const result=match(ex);
  const confirmed=names(result);
  assert.ok(confirmed.includes("Phago loricatus"));
  assert.ok(confirmed.includes("Phago intermedius"),"Right column 2. intermedius should inherit Phago from left column ending in 1. loricatus");
  assert.ok(confirmed.includes("Phago boulengeri"));
  assert.ok(confirmed.includes("Distichodus affinis"));
 }finally{await pdf3.loadingTask.destroy();}
});
