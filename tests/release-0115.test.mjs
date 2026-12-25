import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createMatcher,crowdedPage,normalizeDisplay} from "../taxonomy.mjs";
const JSDOM=process.env.FTH_TEST_DOM_MODULE?(await import(process.env.FTH_TEST_DOM_MODULE)).JSDOM:null;
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const matcher=createMatcher(JSON.parse(read("data/fish.json")));
const show=r=>r.results.map(b=>b.map(h=>h.written+"="+h.ids.map(id=>r.records[id].name).join("/")+(h.uncertain?" ?":"")));

const SUBGENERA="Subgenera (6): Adiniops – Aphyobranchius – Fundulosoma – Nothobranchius – Paranothobranchius – Zononothobranchius";
const LIST="N. albertinensis – N. albimarginatus – N. rachovii";
test("Wikispecies Nothobranchius: a subgenus list between the genus and the species list keeps the genus",()=>{
  const r=matcher.scanBlocks(["Genus: Nothobranchius",SUBGENERA,LIST],{},{},[{},{previousText:"Genus: Nothobranchius"},{headingText:"Overview of species (97)",previousText:SUBGENERA}]);
  assert.deepEqual(show(r)[2],["N. albertinensis=Nothobranchius albertinensis","N. albimarginatus=Nothobranchius albimarginatus","N. rachovii=Nothobranchius rachovii"]);
});
test("the page title seeds the genus for abbreviations; batches carry genera forward",()=>{
  const r=matcher.scanBlocks([LIST],{},{pageTitle:"Nothobranchius"},[{headingText:"Overview of species (97)",previousText:SUBGENERA}]);
  assert.equal(show(r)[0].length,3);assert.ok(show(r)[0].every(s=>!s.endsWith("?")));
  const first=matcher.scanBlocks(["Genus: Nothobranchius"]);
  assert.ok(first.pageGenera.includes("Nothobranchius"));
  const next=matcher.scanBlocks([LIST],{},{pageGenera:first.pageGenera},[{previousText:SUBGENERA}]);
  assert.equal(show(next)[0].length,3);
  assert.equal(show(matcher.scanBlocks(["Anablepsoides"],{},{pageTitle:"Fish of Brazil"}))[0][0],"Anablepsoides=Anablepsoides");
});
test("AquaBid-style titles: capitalised synonym epithet, bare initial, ALL CAPS become review candidates",()=>{
  assert.deepEqual(show(matcher.scanBlocks(["Nothobranchius Eggersi Blue (30 +5 Bonus Eggs)"]))[0],["Nothobranchius Eggersi=Nothobranchius eggersi"]);
  assert.deepEqual(show(matcher.scanBlocks(["Fundulus Zebra pair"]))[0],["Fundulus Zebra=Fundulus heteroclitus/Fundulus zebrinus ?"]);
  const f=matcher.scanBlocks(["F. gardneri p82"]);
  assert.deepEqual(show(f)[0],["F. gardneri=Fundulopanchax gardneri ?"]);assert.equal(f.results[0][0].review_reason,"Genus not named on the page");
  assert.deepEqual(show(matcher.scanBlocks(["A. australe pair"]))[0],[],"an initial that fits several genera is not guessed");
  const caps=matcher.scanBlocks(["NOTHOBRANCHIUS RACHOVII BEIRA 98"]);
  assert.deepEqual(show(caps)[0],["NOTHOBRANCHIUS RACHOVII=Nothobranchius rachovii ?"]);
  assert.deepEqual(show(matcher.scanBlocks(["FREE SHIPPING ON ORDERS"]))[0],[]);
  assert.deepEqual(show(matcher.scanBlocks(["Aphyosemion australe and A. striatum"]))[0],["Aphyosemion australe=Aphyosemion australe","A. striatum=Aphyosemion striatum"]);
});

test("crowded PDF pages: badges that would cover other names switch the page to underlines",()=>{
  // Show-results table: one name per row, rows 14pt apart.
  const rows=Array.from({length:12},(_,i)=>({x:40,y:100+i*14,width:120,height:11}));
  const badges=rows.map((rect,index)=>({rect,label:"AKA ↗",index}));
  assert.equal(crowdedPage(badges,rows,1.75),true);
  const spaced=rows.map((r,i)=>({...r,y:100+i*60}));
  assert.equal(crowdedPage(spaced.map((rect,index)=>({rect,label:"AKA ↗",index})),spaced,1.75),false);
  assert.equal(crowdedPage(badges.slice(0,3),rows.slice(0,3),1.75),false,"a few badges never switch");
  assert.equal(normalizeDisplay({linkStyle:"underline"}).linkStyle,"underline");
  assert.equal(normalizeDisplay({}).autoUnderline,true);assert.equal(normalizeDisplay({autoUnderline:false}).autoUnderline,false);
});

function pageFixture(html,display){
  const dom=new JSDOM('<!doctype html><main>'+html+'</main>',{url:"https://www.aquabid.com/x",runScripts:"outside-only"});
  const w=dom.window,doc=w.document,handlers=[];
  const highlights=new Map();w.CSS={highlights};w.Highlight=class extends Set{};
  Object.defineProperty(w.HTMLElement.prototype,"getClientRects",{value:()=>[{top:0,bottom:20,left:0,right:100}]});
  w.wireFishTaxonomyPrimary=(badge,record)=>{if(record.col)badge.href=record.col;};
  w.createFishTaxonomyPreview=()=>({attach(){},hide(){},showFor(){},hideSoon(){}});
  const sent=[];
  w.chrome={runtime:{onMessage:{addListener(fn){handlers.push(fn);}},async sendMessage(req){
    if(req.type==="match-text"){sent.push(req);return matcher.scanBlocks(req.blocks,req.options,req.context,req.hints);}}},
    storage:{local:{get:async()=>({autoAll:false,displaySettings:display})},onChanged:{addListener(){}}}};
  w.scrollBy=()=>{};w.eval(read("page.js"));
  const send=msg=>new Promise(resolve=>handlers[0](msg,{},resolve));
  const ready=async()=>{for(let i=0;i<80;i++){const s=await send({type:"get-page"});if(s.state==="ready")return s;await new Promise(r=>setTimeout(r,10));}throw Error("not ready");};
  return {dom,doc,send,ready,highlights,sent};
}
test("webpage underline style: names underlined by kind, no visible badges",{skip:!JSDOM},async()=>{
  const f=pageFixture("<p>Aphyosemion australe and Fundulus Zebra and the genus Epiplatys.</p>",{linkStyle:"underline"});
  try{
    await f.send({type:"scan-page"});await f.ready();
    assert.ok([...f.doc.querySelectorAll("[data-fth-managed-badge]")].every(b=>b.hidden),"badges hidden");
    assert.ok(f.highlights.get("fth-u-species")?.size>=1);
    assert.ok(f.highlights.get("fth-u-review")?.size>=1);
    assert.ok(f.highlights.get("fth-u-higher")?.size>=1);
  }finally{await f.send({type:"clear-page"});f.dom.window.close();}
});
test("webpage scan sends the page title for genus context",{skip:!JSDOM},async()=>{
  const f=pageFixture("<h1>Nothobranchius</h1><h2>Overview of species (97)</h2><p>"+LIST+"</p>",{});
  try{
    await f.send({type:"scan-page"});const state=await f.ready();
    assert.equal(f.sent[0].context.pageTitle,"Nothobranchius");
    assert.equal(state.hits.filter(h=>h.written.startsWith("N. ")).length,3);
  }finally{await f.send({type:"clear-page"});f.dom.window.close();}
});
test("clipped titles put the badge in front; underline in PDF reader and exports; open local PDF from the side panel",()=>{
  const page=read("page.js");
  assert.match(page,/webkitLineClamp/);assert.match(page,/if\(link\)return \{before:link\}/);
  assert.match(read("page.css"),/::highlight\(fth-u-aka\)/);
  const pdf=read("pdf.mjs");
  assert.match(pdf,/pdf-underline/);assert.match(pdf,/crowdedPage\(/);assert.match(pdf,/Underlines used on this page — Show badges/);
  assert.match(read("pdf.html"),/id="switch-underline"/);assert.match(read("pdf.html"),/<option value="underline">Underline<\/option>/);
  assert.match(read("popup.html"),/data-value="underline"/);
  assert.match(read("web-export.mjs"),/fth-underlined/);
  assert.match(read("panel.html"),/id="panel-local-pdf"/);
  assert.match(read("panel.mjs"),/putLocalPdf/);assert.match(read("pdf.mjs"),/takeLocalPdf\(parameters\.get\("local"\)\)/);
  assert.match(read("preview.js"),/Copy link/);
});
test("cards added after the first scan are picked up",{skip:!JSDOM},async()=>{
  const f=pageFixture("<div id=grid><h5><a href='#1'>Nothobranchius Rachovii Beira 98</a></h5></div>",{});
  try{
    await f.send({type:"scan-page"});let state=await f.ready();
    assert.equal(state.hits.length,1);
    const card=f.doc.createElement("h5");card.innerHTML="<a href='#2'>Nothobranchius Guentheri Zanzibar</a>";f.doc.getElementById("grid").append(card);
    for(let i=0;i<100;i++){state=await f.send({type:"get-page"});if(state.state==="ready"&&state.hits.length===2)break;await new Promise(r=>setTimeout(r,20));}
    assert.equal(state.hits.length,2);
  }finally{await f.send({type:"clear-page"});f.dom.window.close();}
});

import {execFileSync} from "node:child_process";
import {mkdtempSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
test("AKA pack builder links a misspelled profile title through its AKA alternative names",()=>{
  const core=JSON.parse(read("data/fish.json"));
  const dir=mkdtempSync(join(tmpdir(),"fth-aka-"));
  const lexicon={format:"aka-kmi-lexicon-v1",source:"aka-kmi-reviewed",site:"https://aka.org",reference_alias_source:"CoL "+core.release,revision:"test",generated_at:"2026-11-27T00:00:00Z",
    species:[{id:1180,name:"Callopanchax sidebeorum",path:"/aka-species/callopanchax-sidebeorum/",aliases:["Callopanchax sidibeorum","Callopanchax sidibei"],locations:[]},
      {id:1,name:"Aphyosemion australe",path:"/aka-species/aphyosemion-australe/",aliases:[],locations:[]},
      {id:2,name:"Aphyosemion madeupii",path:"/aka-species/aphyosemion-madeupii/",aliases:["Something else"],locations:[]}]};
  writeFileSync(join(dir,"lex.json"),JSON.stringify(lexicon));
  const log=JSON.parse(execFileSync(process.execPath,[fileURLToPath(new URL("../tools/build-aka-local-pack.mjs",import.meta.url)),join(dir,"lex.json"),join(dir,"pack.json"),"--local-review"],{encoding:"utf8"}));
  assert.deepEqual(log.linkedViaAlternativeName,["Callopanchax sidebeorum → Callopanchax sidibeorum"]);
  const pack=JSON.parse(readFileSync(join(dir,"pack.json"),"utf8"));
  const sid=pack.records.find(r=>r.record_id==="KMI:1180");
  assert.equal(sid.col_name,"Callopanchax sidibeorum");assert.equal(sid.name,"Callopanchax sidebeorum");
  assert.equal(sid.url,"https://aka.org/aka-species/callopanchax-sidebeorum/");
  assert.equal(pack.records.find(r=>r.record_id==="KMI:2").col_id,null,"no alias match: stays AKA-only");
});
test("AKA code-list rows with <em> and <br> resolve on the live page (Scr. = Scriptaphyosemion, Arch. = Archiaphyosemion)",{skip:!JSDOM},async()=>{
  const rows=[["BER","Scr.","bertholdi"],["GER","Scr.","geryi"],["ROL","Scr.","roloffi"],["GUI","Arch.","guineense"],["JEA","Arch.","jeanpoli"]];
  const html="<p>Fish that were once known as <em>Roloffias</em> are now known as <em>Aphyosemions</em>, for example.</p><p><em>Code / Genus / Subgenus / Species</em><br>"+
    rows.map(([c,s,e])=>c+" / <em>Aphyosemion</em> / (<em>"+s+"</em>) / <em>"+e+"</em><br>").join("")+"PET/ / <em>Aphyosemion</em> / (<em>Arch.</em>) / <em>petersi</em></p>";
  const f=pageFixture(html,{linkStyle:"underline"});
  try{
    await f.send({type:"scan-page"});await f.ready();
    const sent=f.sent.flatMap(r=>r.blocks).find(t=>t.includes("bertholdi"));
    assert.match(sent,/bertholdi\nGER/,"each row on its own line");
    const results=matcher.scanBlocks([sent]).results[0];
    const r=matcher.scanBlocks([sent]);
    const names=results.map(h=>r.records[h.ids[0]].name);
    assert.ok(names.includes("Scriptaphyosemion bertholdi")&&names.includes("Scriptaphyosemion roloffi"));
    assert.ok(names.includes("Archiaphyosemion guineense"));
    assert.equal(results.filter(h=>r.records[h.ids[0]].rank==="genus").length,0,"no genus-only matches left in the rows");
  }finally{await f.send({type:"clear-page"});f.dom.window.close();}
});
