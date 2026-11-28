import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createMatcher} from "../taxonomy.mjs";
const JSDOM=process.env.FTH_TEST_DOM_MODULE?(await import(process.env.FTH_TEST_DOM_MODULE)).JSDOM:null;
const matcher=createMatcher(JSON.parse(readFileSync(new URL("../data/fish.json",import.meta.url))));
const file=name=>readFileSync(new URL("../"+name,import.meta.url),"utf8");

async function capture(html,options={},{url="https://en.wikipedia.org/wiki/Fish",setup}={}){
  const dom=new JSDOM(html,{url,runScripts:"outside-only"});
  const w=dom.window,handlers=[];
  setup?.(w);
  w.chrome={runtime:{id:"test",onMessage:{addListener(fn){handlers.push(fn);}},async sendMessage(req){return matcher.scanBlocks(req.blocks,{}, {},req.hints);}}};
  for(const f of ["reference-links.js","research-export.js","selection-export.js"])w.eval(file(f));
  const answer=await new Promise(resolve=>handlers[0]({type:"research-selection",source:"web-pdf",scope:"page",
    options:{layout:"original",annotations:true,images:true,providers:["col"],...options},copy:false},{id:"test"},resolve));
  assert.ok(!answer.error,answer.error);
  const out=new JSDOM("<div id=r></div>").window.document;out.getElementById("r").innerHTML=answer.payload.html;
  return {payload:answer.payload,root:out.getElementById("r")};
}
// Shaped like Wikipedia's Vector 2022 skin: <main> is a grid holding the
// title bar, toolbar, article body and the Appearance column.
const WIKI=`<main id="content" class="mw-body" style="display:grid;grid-template-columns:minmax(0,1fr) min-content">
 <div class="vector-page-titlebar"><h1>List of freshwater aquarium fish species</h1></div>
 <div class="vector-page-toolbar"><a href="?action=edit">Edit</a> <a href="?action=history">View history</a></div>
 <div class="vector-column-end"><div class="vector-appearance">Text Small Standard Large</div></div>
 <div id="bodyContent" class="vector-body"><div id="siteSub">From Wikipedia, the free encyclopedia</div>
  <h2>Stingrays<span class="mw-editsection">[<a href="?action=edit&section=2">edit</a>]</span></h2>
  <table class="wikitable sortable"><tr><th>Common name</th><th>Scientific name</th><th>Image</th><th>Size</th><th>Remarks</th><th>Tank size</th><th>Temperature range</th><th>pH range</th><th>Water hardness</th></tr>
  <tr><td>Ocellate river stingray</td><td><i><a href="/wiki/Potamotrygon_motoro">Potamotrygon motoro</a></i></td><td><img alt="Ray photo" src="https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Ray.jpg/250px-Ray.jpg" loading="lazy"></td><td>50 cm</td><td></td><td></td><td></td><td></td><td></td></tr></table>
  <div class="navbox">Fish navigation box</div><span class="noprint">Print-only noise</span>
 </div></main>`;

test("Wikipedia-style page grid becomes normal flow; clutter removed; tables intact",{skip:!JSDOM},async()=>{
  const {root}=await capture(WIKI);
  const main=root.querySelector("main");
  assert.match(main.getAttribute("style"),/display: block/);
  assert.doesNotMatch(main.getAttribute("style"),/grid-template-columns/);
  const text=root.textContent;
  assert.doesNotMatch(text,/\[edit\]|View history|Text Small Standard|Fish navigation box|Print-only noise/);
  assert.match(text,/From Wikipedia, the free encyclopedia/);
  assert.equal(root.querySelectorAll("th").length,9);
  assert.match(text,/Ocellate river stingray/);
});

test("auction-style card grid keeps its columns",{skip:!JSDOM},async()=>{
  const lots=Array.from({length:6},(_,i)=>`<div class="lot card"><h3>Lot ${i+1}</h3><p>Aphyosemion australe pair</p></div>`).join("");
  const {root}=await capture(`<main><div class="lots" style="display:grid;grid-template-columns:1fr 1fr 1fr">${lots}</div></main>`,{},{url:"https://auction.fish/auction/x"});
  const grid=[...root.querySelectorAll("div")].find(d=>/repeat\(3, minmax\(0(px)?, 1fr\)\)/.test(d.getAttribute("style")||""));
  assert.ok(grid,"card grid preserved");
  assert.equal(grid.querySelectorAll(":scope > div").length,6);
});

test("cross-site images are referenced by https URL (no referrer); unticking images removes them",{skip:!JSDOM},async()=>{
  const html=`<main><p>Potamotrygon motoro</p>
    <img alt="Ray" src="https://upload.wikimedia.org/r.jpg">
    <img alt="Insecure" src="http://example.org/a.jpg">
    <img alt="Script" src="javascript:alert(1)">
    <img alt="Creds" src="https://user:pw@example.org/b.jpg"></main>`;
  const on=await capture(html);
  const imgs=[...on.root.querySelectorAll("img")];
  assert.deepEqual(imgs.map(i=>i.getAttribute("src")),["https://upload.wikimedia.org/r.jpg"]);
  assert.equal(imgs[0].getAttribute("referrerpolicy"),"no-referrer");
  assert.equal(on.payload.remoteImages,1);
  assert.equal(on.payload.omittedImages,3);
  assert.doesNotMatch(on.root.innerHTML,/javascript:|http:\/\/example|user:pw/);
  const off=await capture(html,{images:false});
  assert.equal(off.root.querySelectorAll("img").length,0);
  assert.match(off.root.textContent,/Ray/); // alt text retained
});

test("export stylesheet: tables auto-size with minimum cell width; badges styled like the live page",()=>{
  const css=file("web-export.css"),page=file("page.css");
  assert.doesNotMatch(css,/table-layout:fixed/);
  assert.match(css,/\.source-body td,\.source-body th\{min-width:3\.2em/);
  for(const color of ["#2463b4","#285a91","#765297","#c45a0a","#187647"]){assert.ok(page.includes(color));assert.ok(css.includes(color),color);}
});

test("Bootstrap-style .row > .col-* lots become a grid with the page's column count; cards may shrink",{skip:!JSDOM},async()=>{
  const lots=Array.from({length:8},(_,i)=>`<div class="col-sm-6 col-md-4 col-xl-3 py-2"><div class="card"><div class="card-header">Lot ${i+1}</div><h5>Neolamprologus multifasciatus</h5></div></div>`).join("");
  // jsdom has no layout: report four cards per row the way Chrome would.
  const setup=w=>{w.Element.prototype.getBoundingClientRect=function(){
    const col=this.closest?.("[class*=col-]");if(!col)return {top:0,left:0,width:0,height:0,bottom:0,right:0};
    const i=[...col.parentElement.children].indexOf(col);return {top:Math.floor(i/4)*300,left:(i%4)*260,width:258,height:290,bottom:0,right:0};};};
  const {root}=await capture(`<main><div class="row" style="display:flex;flex-wrap:wrap">${lots}</div></main>`,{},{url:"https://auction.fish/lots/all/",setup});
  const grid=[...root.querySelectorAll("div")].find(d=>/repeat\(4, minmax\(0(px)?, 1fr\)\)/.test(d.getAttribute("style")||""));
  assert.ok(grid,"four equal columns, as on the page");
  assert.match(grid.getAttribute("style"),/display: grid/);
  const col=grid.firstElementChild.getAttribute("style");
  assert.match(col,/min-width: 0/);assert.match(col,/flex-grow: 0|flex: 0 1 auto/);assert.match(col,/width: auto/);
});
