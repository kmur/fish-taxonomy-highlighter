import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createMatcher} from "../taxonomy.mjs";
import {maskNonTaxonText} from "../non-taxon-text.mjs";
const data=JSON.parse(readFileSync(new URL("../data/fish.json",import.meta.url)));
const matcher=createMatcher(data);
const source=name=>readFileSync(new URL("../"+name,import.meta.url),"utf8");
const JSDOM=process.env.FTH_TEST_DOM_MODULE?(await import(process.env.FTH_TEST_DOM_MODULE)).JSDOM:null;
test("URL, email and breadcrumb text is ignored without altering adjacent name offsets",()=>{
 const text="Roloffia. https://example.org/Aphyosemion-australe?x=Roloffia Poecilia reticulata.";
 const mask=maskNonTaxonText(text);assert.equal(text.length,mask.length);
 const r=matcher.scanBlocks([text,"https://example.org › Roloffia › Aphyosemion australe","Roloffia.com","contact@Roloffia.org","www.Roloffia.com","ftp://example.org/Roloffia"]);
 assert.deepEqual(r.results[0].map(h=>h.written),["Roloffia","Poecilia reticulata"]);
 assert.ok(r.results.slice(1).every(h=>h.length===0));
 for(const hit of r.results[0])assert.equal(text.slice(hit.start,hit.end),hit.written);
});
test("geography is not elevated into taxonomic evidence by nearby species matches",()=>{
 const blocks=[
   "Aphyosemion australe from Sierra Leone.",
   "Species collected in the Niger River, Morocco and Sierra Leone.",
   "Sierra",
   "Niger Delta",
   "Republic of the Niger",
   "The genus Sierra is a synonym.",
   "desde Guinea hasta Angola.",
   "Argentina and Oman.",
   "Angola ansorgii. The genus Angola is a synonym.",
   "British Columbia, Patagonia, Peter, Media, Lotus, UCLA, Victor and Yoga are ordinary words.",
   "The genus Columbia and the genus Patagonia are listed.",
 ];
 const r=matcher.scanBlocks(blocks);
 assert.deepEqual(r.results[0].map(h=>h.written),["Aphyosemion australe"]);
 assert.ok(r.results.slice(1,5).every(h=>h.length===0));
 assert.equal(r.results[5][0].written,"Sierra");
 assert.equal(r.records[r.results[5][0].ids[0]].name,"Scomberomorus");
 assert.equal(r.results[6].length,0);
 assert.equal(r.results[7].length,0);
 assert.deepEqual(r.results[8].map(h=>h.written),["Angola ansorgii","Angola"]);
 assert.equal(r.results[9].length,0);
 assert.deepEqual(r.results[10].map(h=>h.written),["Columbia","Patagonia"]);
 const chromaScan=matcher.scanBlocks(["Chromaphyosemion Duboisialestes Edelia"]);
 for(const hit of chromaScan.results[0])assert.equal(chromaScan.records[hit.ids[0]].environment_text,"Freshwater");
 const subScan=matcher.scanBlocks([
   "Aphyosemion australe. Austrolebias nigripinnis. A. (Mesoaphyosemion) cameronense. A. (Mes.) cameronense.",
   "Aphyosemion (Chromaphyosemion) bitaeniatum. Aphyosemion (Diapteron) georgiae. Fp. (Paludopanchax) arnoldi.",
   "Aphyosemion australe var. gold. Fundulopanchax gardneri ssp. nigerianus. Aphyosemion sp. aff. striatum. Aphyosemion cf. cameronense.",
 ]);
 assert.deepEqual(subScan.results[0].map(h=>subScan.records[h.ids[0]].name),["Aphyosemion australe","Austrolebias nigripinnis","Aphyosemion cameronense","Aphyosemion cameronense"]);
 assert.deepEqual(subScan.results[1].map(h=>subScan.records[h.ids[0]].name),["Aphyosemion bitaeniatum","Aphyosemion georgiae","Fundulopanchax arnoldi"]);
 assert.deepEqual(subScan.results[2].map(h=>subScan.records[h.ids[0]].name),["Aphyosemion australe","Fundulopanchax gardneri","Aphyosemion striatum","Aphyosemion cameronense"]);
 assert.equal(subScan.results[2][2].uncertain,true);
 assert.equal(subScan.results[2][3].uncertain,true);
 const lookup=matcher.scanBlocks(["Roloffia Berkenkamp. Callopanchax occidentalis."]);
 assert.ok(lookup.results[0].some(h=>h.form==="former-genus"&&h.uncertain));
 assert.ok(lookup.results[0].some(h=>h.written==="Callopanchax occidentalis"&&!h.uncertain));
});
function fixture(html){
 const dom=new JSDOM('<!doctype html><style>'+source("page.css")+'</style><main>'+html+'</main>',{url:"https://www.google.com/search?q=Roloffia",runScripts:"outside-only"});
 const w=dom.window,doc=w.document,handlers=[],settings=[],calls=[];
 w.CSS={highlights:new Map()};w.Highlight=class extends Set{};
 Object.defineProperty(w.HTMLElement.prototype,"getClientRects",{value:()=>[{top:0,bottom:20,left:0,right:100}]});
 w.wireFishTaxonomyPrimary=(badge,record)=>{if(record.col)badge.href=record.col;};
 w.createFishTaxonomyPreview=()=>({attach(){},hide(){}});
 w.chrome={runtime:{onMessage:{addListener(fn){handlers.push(fn);}},async sendMessage(req){
   calls.push(req.type);if(req.type==="match-text")return matcher.scanBlocks(req.blocks,req.options,req.context,req.hints);
 }},storage:{local:{get:async()=>({autoAll:false})},onChanged:{addListener(fn){settings.push(fn);}}}};
 w.scrollBy=()=>{};w.eval(source("page.js"));
 const send=msg=>new Promise(resolve=>handlers[0](msg,{},resolve));
 const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const ready=async()=>{for(let i=0;i<80;i++){const state=await send({type:"get-page"});if(state.state==="ready")return state;await wait(10);}throw Error("Page not ready");};
 const badges=()=>[...doc.querySelectorAll("[data-fth-managed-badge]")];
 return {dom,w,doc,send,ready,wait,badges,calls};
}
test("dark search result: metadata excluded, titles/snippets retained, links preserved",{skip:!JSDOM},async()=>{
 const f=fixture('<section style="background:#202124;color:white"><a id="result" href="https://example.org"><div id="url"><cite>https://roloffia.com › Ichthyology <i>Roloffia</i></cite></div><h3><em>Callopanchax occidentalis</em></h3></a><div class="breadcrumb">Roloffia › Aphyosemion</div><p>Roloffia Berkenkamp. Fish from <b>Sierra</b> Leone.</p><p><a id="scientific" href="/name">Aphyosemion australe</a></p></section>');
 try{
  await f.send({type:"scan-page"});const state=await f.ready();
  assert.equal(state.hits.length,3);
  assert.ok(state.hits.some(h=>h.written==="Roloffia"&&h.form==="former-genus"));
  assert.equal(f.badges().length,3);
  assert.equal(f.doc.querySelector("cite [data-fth-managed-badge]"),null);
  assert.equal(f.doc.querySelector(".breadcrumb [data-fth-managed-badge]"),null);
  assert.equal(f.doc.querySelector("#result").querySelector("[data-fth-managed-badge]"),null);
  assert.equal(f.doc.querySelector("#scientific").nextElementSibling.textContent,"CoL ↗");
  assert.equal(f.doc.querySelector("p").textContent,"RoloffiaSplit Berkenkamp. Fish from Sierra Leone.");
  assert.equal(state.missingBadgeCount,0);
 }finally{await f.send({type:"clear-page"});f.dom.window.close();}
});
test("reflected small wrappers receive upright sibling badges; larger unsafe blocks remain in summary",{skip:!JSDOM},async()=>{
 const f=fixture('<p id="inline"><span id="flipped" style="display:inline-block;transform:matrix(1,0,0,-1,0,0)">Roloffia</span></p>'+
 '<p id="linked"><span id="flippedLink" style="display:inline-block;scale:1 -1"><a href="/fish">Poecilia reticulata</a></span></p>'+
 '<div id="large" style="transform:matrix(1,0,0,-1,0,0)"><p>Danio rerio.</p></div>'+
 '<p id="safe"><span style="display:inline-block;transform:matrix(1.2,0,0,1.2,4,5)">Aphyosemion australe</span></p>');
 try{
  await f.send({type:"scan-page"});let state=await f.ready();
  assert.equal(state.hits.length,4);assert.equal(state.badgeCount,3);assert.equal(state.suppressedBadgeCount,1);assert.equal(state.missingBadgeCount,0);
  assert.equal(f.doc.querySelector("#flipped").nextElementSibling.textContent,"Split");
  assert.equal(f.doc.querySelector("#flippedLink").nextElementSibling.textContent,"CoL ↗");
  assert.equal(f.doc.querySelector("#large [data-fth-managed-badge]"),null);
  assert.ok(f.doc.querySelector("#safe span [data-fth-managed-badge]"));
  const before=f.calls.filter(c=>c==="match-text").length;await f.wait(600);
  assert.equal(f.calls.filter(c=>c==="match-text").length,before,"do not repeatedly repair intentionally suppressed badges");
  f.doc.querySelector("#large").style.transform="none";
  await f.wait(700);state=await f.send({type:"get-page"});
  assert.equal(state.suppressedBadgeCount,0);
  assert.ok(f.doc.querySelector("#large [data-fth-managed-badge]"));
  // A new reflection after insertion is recognized without a stale flipped badge.
  f.doc.querySelector("#safe span").style.transform="matrix(1,0,0,-1,0,0)";
  await f.wait(700);
  assert.ok(f.doc.querySelector("#safe > [data-fth-managed-badge]"));
  assert.equal(f.doc.querySelector("#safe span [data-fth-managed-badge]"),null);
 }finally{await f.send({type:"clear-page"});f.dom.window.close();}
});
test("badge stylesheet explicitly neutralizes orientation and preserves amber Split",{skip:false},()=>{
 const css=source("page.css");
 for(const decl of ["transform: none","scale: 1","rotate: none","writing-mode: horizontal-tb","direction: ltr","unicode-bidi: isolate"])assert.ok(css.includes(decl+" !important"));
 assert.match(css,/\.fth-review[^\n]+#c45a0a/);
});

test("REGRESSION aka.org code list: an <a> without href wrapping the list keeps badges beside each name",{skip:!JSDOM},async()=>{
 // Exact shape of the AKA Killie Code List: an empty named anchor, then a
 // second href-less <a> that the parser stretches over the following lines.
 const {send,ready,badges,doc}=fixture('<p class="wp-block-paragraph"><strong><a>BAL</a></strong><a>&nbsp;= Aphyosemion australe<br><strong>BAM</strong>&nbsp;= Betta splendens<br><strong>BAN</strong>&nbsp;= Nothobranchius rachovii<br></a></p><p>See <a href="https://example.org/x">Aphyosemion striatum</a> profile.</p>');
 await send({type:"scan-page",mode:"manual"});await ready();
 const all=badges();
 assert.equal(all.length,4);
 const wrapper=doc.querySelector("p a:not([href]):nth-of-type(1)")?.parentElement?doc.querySelectorAll("p a:not([href])")[1]:null;
 // Each of the three list badges sits inside the href-less wrapper, right after its own name.
 for(const [name,i] of [["Aphyosemion australe",0],["Betta splendens",1],["Nothobranchius rachovii",2]]){
  assert.ok(wrapper.contains(all[i]),name+" badge not moved after the wrapper");
  assert.ok(all[i].previousSibling.textContent.endsWith(name),name+" badge directly after its name");
 }
 // A real link still gets its badge as a sibling after the link.
 const link=doc.querySelector('a[href="https://example.org/x"]');
 assert.equal(link.nextElementSibling,all[3]);assert.ok(!link.contains(all[3]));
});
