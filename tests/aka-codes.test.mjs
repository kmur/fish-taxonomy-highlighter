import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createMatcher} from "../taxonomy.mjs";
import {validateReferencePack,buildPackIndex} from "../pack-schema.mjs";
import {annotateCodes,codePrefix} from "../code-matcher.mjs";
import {codeSwitchState,createQuickSwitches} from "../quick-switches.mjs";
const JSDOM=process.env.FTH_TEST_DOM_MODULE?(await import(process.env.FTH_TEST_DOM_MODULE)).JSDOM:null;
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const source=JSON.parse(read("data/fish.json")),matcher=createMatcher(source);
const release={release:source.release,dataset:String(source.dataset)};
const scan=text=>{const r=matcher.scanBlocks([text],{},{},[{headingText:"",previousText:"",listStart:false}]);
  return {r,hits:r.results[0],names:r.results[0].map(h=>h.ids.map(id=>r.records[id].name).join("|"))};};

// --- Matcher: abbreviated subgenera and separator rows ------------------------
const ROLOFFIA=`Code / Genus / Subgenus / Species
BER / Aphyosemion / (Scr.) / bertholdi
GER / Aphyosemion / (Scr.) / geryi
LIB / Aphyosemion / (Scr.) / liberiense
ROL / Aphyosemion / (Scr.) / roloffi
CAV / Aphyosemion / (Scr.) / cauveti
GUG / Aphyosemion / (Scr.) / guignardi
BRE / Aphyosemion / (Scr.) / brueningi
CHY / Aphyosemion / (Scr.) / chaytori
ETE / Aphyosemion / (Scr.) / etzeli
SMI / Aphyosemion / (Scr.) / schmitti
GUI / Aphyosemion / (Arch.) / guineense
MAE / Aphyosemion / (Arch.) / maeseni
PET/ / Aphyosemion / (Arch.) / petersi
JEA / Aphyosemion / (Arch.) / jeanpoli
VIR / Aphyosemion / (Arch.) / viride`;

test("Roloffia page: every Code / Genus / (Subgenus) / species row resolves to one confirmed species",()=>{
  const {hits,names}=scan(ROLOFFIA);
  assert.equal(hits.length,15);
  assert.ok(hits.every(h=>!h.uncertain&&h.ids.length===1&&h.match_method==="abbreviated-subgenus"));
  assert.equal(names[0],"Scriptaphyosemion bertholdi");
  assert.ok(names.slice(0,10).every(n=>n.startsWith("Scriptaphyosemion ")),"Scr. = Scriptaphyosemion");
  assert.equal(names[10],"Archiaphyosemion guineense");
  assert.equal(hits[0].written,"Aphyosemion / (Scr.) / bertholdi");
  assert.equal(hits[0].inferred_name,"Scriptaphyosemion bertholdi");
});

test("Scheel list formats: uncertain and non-genus subgenus abbreviations",()=>{
  const cases={"Aphyosemion (Scr.) bertholdi":"Scriptaphyosemion bertholdi","Epiplatys (Ep.?) ansorgii":"Epiplatys ansorgii",
    "Aphyosemion (Mes?.) hanneloreae":"Aphyosemion hanneloreae","Nothobranchius (Zono.) rachovii":"Nothobranchius rachovii",
    "Aphyosemion (A.) chauchei":"Aphyosemion chauchei","Aphyosemion (Par.) gardneri":"Fundulopanchax gardneri",
    "BER = Aphyosemion (Scr.) bertholdi":"Scriptaphyosemion bertholdi"};
  for(const [text,want] of Object.entries(cases)){const {hits,names}=scan(text);assert.equal(names[0],want,text);assert.ok(!hits[0].uncertain,text);}
  const {names}=scan("Aphyosemion (Arch.) guineense and A. (Arch.) maeseni");
  assert.equal(names.length,2);assert.equal(names[0],"Archiaphyosemion guineense");
});

test("ordinary prose with slashes is unchanged",()=>{
  const {hits}=scan("Keep salmon/trout apart. Aphyosemion/Fundulopanchax is debated. Betta splendens / Betta imbellis both.");
  assert.deepEqual(hits.map(h=>h.written),["Aphyosemion","Fundulopanchax","Betta splendens","Betta imbellis"]);
  const long="In a long paragraph that runs on for well over one hundred and sixty characters about water chemistry, hardness and pH, the word Aphyosemion / (Scr.) / bertholdi appears.";
  assert.ok(!scan(long).hits.some(h=>h.match_method==="abbreviated-subgenus"),"separator rows only on short lines");
});

// --- Codes ---------------------------------------------------------------------
const demo=JSON.parse(read("data/reference-pack-demo.json"));
const rec=(id,col,name,codes)=>({record_id:id,col_id:col,col_name:name,name,url:"https://aka.org/aka-species/"+id.toLowerCase()+"/",historical_names:[],species_codes:codes,collection_codes:[]});
const colOf=name=>{const r=scan(name);return r.r.records[r.hits[0].ids[0]];};
const bert=colOf("Scriptaphyosemion bertholdi"),rach=colOf("Nothobranchius rachovii");
const pack=validateReferencePack({...demo,schema_version:2,pack_id:"aka-kmi-local-review",reference_origin:"https://aka.org",title:"Synthetic AKA codes",
  record_count:2,records:[rec("T-BER",bert.col_id,bert.name,["BER"]),rec("T-RAC",rach.col_id,rach.name,["RAC"])]},source);
const indexWith=on=>buildPackIndex([{...pack,lookup_options:{historical:false,speciesCodes:on,collectionCodes:false}}],release,pack.pack_id);
const codesIn=(text,on=true)=>{const {r,hits}=scan(text);annotateCodes([text],[hits],r.records,indexWith(on));return hits.map(h=>[h.code||"",h.code_conflict||""]);};

test("codes: capitals only, beside their own name, conflicts flagged, off by default",()=>{
  assert.deepEqual(codesIn("BER / Aphyosemion / (Scr.) / bertholdi"),[["BER",""]]);
  assert.deepEqual(codesIn("BER = Aphyosemion (Scr.) bertholdi"),[["BER",""]]);
  assert.deepEqual(codesIn("Nothobranchius rachovii (RAC)"),[["RAC",""]]);
  assert.deepEqual(codesIn("Ber / Aphyosemion / (Scr.) / bertholdi"),[["",""]],"not all caps");
  assert.deepEqual(codesIn("ber / Aphyosemion / (Scr.) / bertholdi"),[["",""]]);
  assert.deepEqual(codesIn("RAC = Aphyosemion (Scr.) bertholdi"),[["","RAC"]],"code of another species");
  assert.deepEqual(codesIn("We met BER and RAC members. Nothobranchius rachovii is red."),[["",""]],"no name beside the code");
  assert.deepEqual(codesIn("BER / Aphyosemion / (Scr.) / bertholdi",false),[["",""]],"option off");
  assert.equal(codePrefix({code:"BER"}),"BER · ");assert.equal(codePrefix({code_conflict:"RAC"}),"RAC? · ");assert.equal(codePrefix({}),"");
});

test("Quick Lookup codes are exact capitals",()=>{
  const index=indexWith(true);
  assert.equal(index.lookup("BER").rows[0]?.record_id,"T-BER");
  assert.ok(!index.lookup("ber").rows.some(r=>r.match_types.includes("species_code")));
  assert.equal(indexWith(false).lookup("BER").rows.length,0);
});

// --- Quick switches --------------------------------------------------------------
const meta=(codes,on,enabled=true,id="aka-kmi-local-review")=>({pack_id:id,schema_version:2,enabled,coverage:{species_codes:codes},lookup_options:{speciesCodes:on}});
test("codes switch state: hidden without AKA pack; shown but unavailable when the pack has no codes",()=>{
  assert.equal(codeSwitchState([]).visible,false);
  assert.deepEqual((({visible,available,on,label})=>({visible,available,on,label}))(codeSwitchState([meta(0,false)])),{visible:true,available:false,on:false,label:"AKA codes"});
  assert.equal(codeSwitchState([meta(545,false)]).on,false);
  assert.equal(codeSwitchState([meta(545,true)]).on,true);
  assert.equal(codeSwitchState([meta(545,true,false)]).visible,false,"disabled pack");
});

test("panel quick switches: codes off by default, one click turns them on for the pack",{skip:!JSDOM},async()=>{
  const dom=new JSDOM(read("panel.html"));const doc=dom.window.document;
  let stored=[meta(545,false)],writes=[],notified=0,messages=[];
  const store={available:true,list:async()=>stored,setLookupOptions:async(id,o)=>{writes.push([id,o]);stored=[{...stored[0],lookup_options:o}];}};
  const quick=createQuickSwitches({doc,chrome:{tabs:{sendMessage:async(t,m)=>messages.push([t,m])},storage:{onChanged:{addListener(){}}}},
    store,notify:async()=>{notified++;},getTab:()=>7,startScan:async t=>messages.push([t,"scan"])});
  await quick.refreshCodes();
  const $=id=>doc.getElementById(id);
  assert.equal($("switch-codes-row").hidden,false);assert.equal($("switch-codes").checked,false);
  $("switch-codes").checked=true;$("switch-codes").dispatchEvent(new dom.window.Event("change"));
  await new Promise(r=>setTimeout(r,20));
  assert.deepEqual(writes,[["aka-kmi-local-review",{historical:false,speciesCodes:true,collectionCodes:false}]]);
  assert.equal(notified,1);assert.equal($("switch-codes").checked,true);
  // Highlighting: off clears this tab, on rescans it.
  quick.setHighlight({state:"ready"});assert.equal($("switch-highlight").checked,true);
  $("switch-highlight").checked=false;$("switch-highlight").dispatchEvent(new dom.window.Event("change"));await new Promise(r=>setTimeout(r,10));
  $("switch-highlight").checked=true;$("switch-highlight").dispatchEvent(new dom.window.Event("change"));await new Promise(r=>setTimeout(r,10));
  assert.deepEqual(messages,[[7,{type:"clear-page"}],[7,"scan"]]);
  // Switches sit above the Matches / Lookup & controls tabs.
  const toolbar=doc.querySelector(".panel-toolbar");
  assert.equal(toolbar.firstElementChild.className,"quick-switches");
});

test("codes on AKA records not yet linked to CoL confirm by epithet",()=>{
  const unlinked=validateReferencePack({...demo,schema_version:2,pack_id:"aka-kmi-local-review",reference_origin:"https://aka.org",title:"Synthetic AKA unlinked",
    record_count:1,records:[{record_id:"T-VIR",col_id:null,col_name:null,name:"Archiaphyosemion viride",url:"https://aka.org/aka-species/t-vir/",historical_names:[],species_codes:["VIR"],collection_codes:[]}]},source);
  const index=buildPackIndex([{...unlinked,lookup_options:{historical:false,speciesCodes:true,collectionCodes:false}}],release,unlinked.pack_id);
  const run=text=>{const {r,hits}=scan(text);annotateCodes([text],[hits],r.records,index);return hits.map(h=>[h.code||"",h.code_conflict||""]);};
  assert.deepEqual(run("VIR / Aphyosemion / (Arch.) / viride"),[["VIR",""]]);
  assert.deepEqual(run("VIR = Aphyosemion (Scr.) bertholdi"),[["","VIR"]]);
  assert.equal(index.lookup("VIR").rows[0]?.record_id,"T-VIR");
});

test("a code beside a name with several candidate species is shown and left for the user to choose",()=>{
  const text="ELO = Nothobranchius (N.) elongatus";
  const {r,hits}=scan(text);
  assert.ok(hits[0].uncertain&&hits[0].ids.length>1,"Scheel's N. elongatus has several candidates");
  const sylv=hits[0].ids.map(id=>r.records[id]).find(x=>x.col_id);
  const multi=validateReferencePack({...demo,schema_version:2,pack_id:"aka-kmi-local-review",reference_origin:"https://aka.org",title:"Synthetic AKA multi",
    record_count:1,records:[rec("T-ELO",sylv.col_id,sylv.name,["ELO"])]},source);
  const index=buildPackIndex([{...multi,lookup_options:{historical:false,speciesCodes:true,collectionCodes:false}}],release,multi.pack_id);
  annotateCodes([text],[hits],r.records,index);
  assert.equal(hits[0].code,"ELO");assert.ok(hits[0].uncertain,"still a choice, not resolved");assert.ok(!hits[0].code_conflict);
  const pageJs=read("page.js"),preview=read("preview.js");
  assert.match(pageJs,/hit\.code && !hit\.code_only \? hit\.code \+ " · " : ""\) \+ "Review \?"/);
  assert.match(preview,/matches more than one species\. Choose one below\./);
});

// --- Standalone codes (Scheel's letters) ------------------------------------
import {addStandaloneCodes} from "../code-matcher.mjs";
const resolver=name=>{const {r,hits}=scan(name);const h=hits[0];return h&&!h.uncertain&&h.start===0&&h.end===name.length?{id:h.ids[0],record:r.records[h.ids[0]]}:null;};
const chr=colOf("Aphyosemion christyi"),pet=colOf("Nimbapanchax petersi"),cog=colOf("Aphyosemion cognatum");
const scheel=validateReferencePack({...demo,schema_version:2,pack_id:"aka-kmi-local-review",reference_origin:"https://aka.org",title:"Synthetic AKA Scheel",
  record_count:4,records:[rec("T-CHR",chr.col_id,chr.name,["CHR"]),rec("T-PET",pet.col_id,pet.name,["PET"]),rec("T-COG",cog.col_id,cog.name,["COG"]),rec("T-AND",bert.col_id,bert.name,["AND"])]},source);
const scheelIndex=on=>buildPackIndex([{...scheel,lookup_options:{historical:false,speciesCodes:on,collectionCodes:false}}],release,scheel.pack_id);
function standalone(text,on=true){
  const {r,hits}=scan(text);const results=[hits],index=scheelIndex(on);
  annotateCodes([text],results,r.records,index);addStandaloneCodes([text],results,r.records,index,resolver);
  return results[0].map(h=>[h.written,h.ids.map(id=>r.records[id]?.name).join("|"),h.code_only?"code":""]);
}
test("standalone codes in capitals match when the codes switch is on (Scheel's letters)",()=>{
  const got=standalone("(29) CHR/PET 1958\nPET is a member of Callopanchax and this cross like the CHR/NIG cross.");
  const codes=got.filter(g=>g[2]==="code");
  assert.deepEqual(codes.map(g=>g[0]),["CHR","PET","PET","CHR"]);
  assert.equal(codes[0][1],"Aphyosemion christyi");
  assert.ok(got.some(g=>g[0]==="Callopanchax"),"names still match");
  assert.deepEqual(standalone("CHR and COG resemble each other.",false),[],"switch off: nothing");
  assert.deepEqual(standalone("Chr and cog resemble each other."),[],"not capitals");
});
test("standalone codes: skipped in shouted headings, inside names, and when already beside a name",()=>{
  assert.deepEqual(standalone("RESULTS AND DISCUSSION OF CROSSES"),[]);
  const beside=standalone("BER / Aphyosemion / (Scr.) / bertholdi and CHR");
  assert.equal(beside.filter(g=>g[0]==="BER").length,0,"BER is not in this pack");
  const adj=standalone("CHR = Aphyosemion christyi");
  assert.equal(adj.length,1,"the adjacent code is not added again as its own match");
});

test("PDF reader: codes switch in the toolbar, and pack changes re-match the document",{skip:!JSDOM},async()=>{
  const dom=new JSDOM(read("pdf.html"));const doc=dom.window.document;
  assert.ok(doc.getElementById("switch-codes"),"switch present in the PDF toolbar");
  assert.equal(doc.getElementById("switch-highlight"),null);
  let stored=[meta(572,true)],writes=[];
  const store={available:true,list:async()=>stored,setLookupOptions:async(id,o)=>{writes.push(o.speciesCodes);stored=[{...stored[0],lookup_options:o}];}};
  const quick=createQuickSwitches({doc,chrome:{storage:{onChanged:{addListener(){}}}},store,notify:async()=>{},getTab:()=>null,startScan:async()=>{}});
  await quick.refreshCodes();quick.setHighlight({state:"ready"});quick.setAvailable(false); // no highlight control: no-ops
  const sw=doc.getElementById("switch-codes");
  assert.equal(doc.getElementById("switch-codes-row").hidden,false);assert.equal(sw.checked,true);
  sw.checked=false;sw.dispatchEvent(new dom.window.Event("change"));await new Promise(r=>setTimeout(r,20));
  assert.deepEqual(writes,[false]);
  const pdf=read("pdf.mjs"),bg=read("background.mjs");
  assert.match(pdf,/changes\.referencePackRevision\)\{matchRevision\+\+;needsRescan=true;if\(pdfReady\)void rescanPdf\(\);\}/);
  assert.match(bg,/rev!==packRevisionSeen/,"worker never serves a stale pack index");
});

// --- Highlight scope: All fish / AKA only / Off --------------------------------
import {isAkaHit,inScope} from "../taxonomy.mjs";
test("AKA only keeps species with an AKA record or a confirmed code",()=>{
  const records={1:{pack_references:[{pack_id:"aka-kmi-local-review"}]},2:{},3:{pack_references:[{pack_id:"other-pack"}]}};
  assert.equal(isAkaHit({ids:[1]},records),true);
  assert.equal(isAkaHit({ids:[2]},records),false);
  assert.equal(isAkaHit({ids:[3]},records),false,"another pack is not AKA");
  assert.equal(isAkaHit({ids:[2],code:"CHR"},records),true,"confirmed code");
  assert.equal(isAkaHit({ids:[2],code:"RAC",code_conflict:"RAC"},records),false);
  assert.equal(inScope({ids:[2]},"all",records),true);assert.equal(inScope({ids:[2]},"aka",records),false);
});

test("live page in AKA only: badges only on AKA species; switching back restores the rest",{skip:!JSDOM},async()=>{
  const index=indexWith(false);
  const dom=new JSDOM('<!doctype html><style>'+read("page.css")+'</style><main><p>Nothobranchius rachovii and Betta splendens and Scriptaphyosemion bertholdi.</p></main>',{url:"https://example.org/k",runScripts:"outside-only"});
  const w=dom.window,doc=w.document,handlers=[],listeners=[];let scope="aka";
  w.CSS={highlights:new Map()};w.Highlight=class extends Set{};
  Object.defineProperty(w.HTMLElement.prototype,"getClientRects",{value:()=>[{top:0,bottom:20,left:0,right:100}]});
  w.wireFishTaxonomyPrimary=(b,r)=>{if(r.col)b.href=r.col;};w.createFishTaxonomyPreview=()=>({attach(){},hide(){}});
  w.chrome={runtime:{onMessage:{addListener(fn){handlers.push(fn);}},async sendMessage(req){
    if(req.type!=="match-text")return;const r=matcher.scanBlocks(req.blocks,req.options,req.context,req.hints);
    r.records=Object.fromEntries(Object.entries(r.records).map(([id,x])=>[id,index.decorate(x)]));return r;}},
    storage:{local:{get:async()=>({autoAll:false,highlightScope:scope})},onChanged:{addListener(fn){listeners.push(fn);}}}};
  w.scrollBy=()=>{};w.eval(read("page.js"));
  const send=m=>new Promise(r=>handlers[0](m,{},r));
  await send({type:"scan-page",mode:"manual"});
  for(let i=0;i<80&&(await send({type:"get-page"})).state!=="ready";i++)await new Promise(r=>setTimeout(r,10));
  const shown=()=>[...doc.querySelectorAll("[data-fth-managed-badge]")].filter(b=>!b.hidden).map(b=>b.previousSibling.textContent.trim().split(" ").slice(-2).join(" "));
  assert.deepEqual(shown(),["Nothobranchius rachovii","Scriptaphyosemion bertholdi"].map(n=>n),"AKA only");
  for(const fn of listeners)fn({highlightScope:{newValue:"all"}},"local");
  assert.equal(shown().length,3,"All fish");
});

test("panel: three-way control replaces the switch when the AKA pack is on; Off only on webpages",{skip:!JSDOM},async()=>{
  const dom=new JSDOM(read("panel.html"));const doc=dom.window.document,$=id=>doc.getElementById(id);
  const sets=[],msgs=[],scopes=[];
  const api={tabs:{sendMessage:async(t,m)=>msgs.push(m.type)},storage:{local:{get:async()=>({highlightScope:"all"}),set:async v=>sets.push(v)},onChanged:{addListener(){}}}};
  const store={available:true,list:async()=>[meta(572,false)],setLookupOptions:async()=>{}};
  const quick=createQuickSwitches({doc,chrome:api,store,notify:async()=>{},getTab:()=>5,startScan:async()=>msgs.push("scan"),onScope:v=>scopes.push(v)});
  await quick.loadScope();await quick.refreshCodes();quick.setAvailable(true);quick.setHighlight({state:"idle"});
  assert.equal($("highlight-scope").hidden,false);assert.equal($("switch-highlight").closest("label").hidden,true);
  const btn=s=>doc.querySelector(`#highlight-scope [data-scope="${s}"]`);
  assert.equal(btn("off").getAttribute("aria-pressed"),"true","idle tab shows Off");
  btn("aka").click();await new Promise(r=>setTimeout(r,10));
  assert.deepEqual(sets.at(-1),{highlightScope:"aka"});assert.ok(msgs.includes("scan"),"turning on from Off scans the tab");assert.equal(scopes.at(-1),"aka");
  quick.setHighlight({state:"ready"});assert.equal(btn("aka").getAttribute("aria-pressed"),"true");
  btn("off").click();await new Promise(r=>setTimeout(r,10));assert.ok(msgs.includes("clear-page"));
  quick.setAvailable(false);assert.equal(btn("off").hidden,true,"PDF reader / browser pages: no Off");
});

import {summarize} from "../taxonomy.mjs";
import {documentCsv} from "../document-export.mjs";
import {referencePresentation} from "../taxon-external-links.mjs";
const syl=colOf("Nothobranchius sylvaticus");
const duplicateCodePack=validateReferencePack({...demo,schema_version:2,pack_id:"aka-kmi-local-review",
  reference_origin:"https://aka.org",title:"Synthetic shared code test",record_count:2,records:[
    {...rec("T-ELO",syl.col_id,syl.name,["ELO"]),name:"Nothobranchius elongatus"},
    rec("T-SYL",syl.col_id,syl.name,["ELO"])
  ]},source);
const duplicateIndex=buildPackIndex([{...duplicateCodePack,lookup_options:{historical:false,speciesCodes:true,collectionCodes:false}}],release,duplicateCodePack.pack_id);
function duplicateScan(text,index=duplicateIndex){
  const {r,hits}=scan(text);const results=[hits];
  annotateCodes([text],results,r.records,index);
  addStandaloneCodes([text],results,r.records,index,resolver);
  r.records=Object.fromEntries(Object.entries(r.records).map(([id,x])=>[id,index.decorate(x)]));
  return {hits:results[0],records:r.records};
}
test("shared code preserves both provider identities even when the CoL ID is identical",()=>{
  const {hits,records}=duplicateScan("ELO");
  assert.equal(hits.length,1);
  const h=hits[0];
  assert.ok(h.ambiguous_code&&h.uncertain&&h.code_only);
  assert.deepEqual(h.ids.map(id=>records[id].name),["Nothobranchius elongatus","Nothobranchius sylvaticus"]);
  assert.equal(new Set(h.ids.map(id=>records[id].col_id)).size,1);
  assert.equal(summarize(hits,records).species.length,0);
  assert.equal(summarize(hits,records).review.length,1);
  for(const id of h.ids){
    const r=records[id],links=referencePresentation(r,"col",[h]).links.filter(l=>l.isPack);
    assert.equal(links.length,1);
    assert.equal(links[0].ref.name,r.name);
  }
  const csv=documentCsv(hits,records,{includeReview:true,packIndex:duplicateIndex});
  assert.match(csv,/Nothobranchius elongatus \| Nothobranchius sylvaticus/);
  assert.match(csv,/Unconfirmed code candidate/);
  assert.match(csv,/https:\/\/aka.org\/aka-species\/t-elo\//);
  assert.match(csv,/https:\/\/aka.org\/aka-species\/t-syl\//);
  assert.doesNotMatch(documentCsv(hits,records,{packIndex:duplicateIndex}),/Nothobranchius elongatus/);
});
test("adjacent shared code remains a distinct review without downgrading the independently identified name",()=>{
  const {hits,records}=duplicateScan("ELO = Nothobranchius sylvaticus");
  assert.equal(hits.length,2);
  assert.ok(hits[0].ambiguous_code&&hits[0].uncertain);
  assert.equal(hits[1].uncertain,false);assert.equal(records[hits[1].ids[0]].name,"Nothobranchius sylvaticus");
  assert.equal(hits[1].code,undefined);
  assert.equal(summarize(hits,records).species.length,1);
});
test("shared code visibly gets a Needs review badge on the real webpage renderer, including underline mode",{skip:!JSDOM},async()=>{
  const dom=new JSDOM('<!doctype html><main><p>ELO is listed here.</p></main>',{url:"https://example.org/codes",runScripts:"outside-only"});
  const w=dom.window,doc=w.document,handlers=[];
  w.CSS={highlights:new Map()};w.Highlight=class extends Set{};
  Object.defineProperty(w.HTMLElement.prototype,"getClientRects",{value:()=>[{top:0,bottom:20,left:0,right:100}]});
  w.wireFishTaxonomyPrimary=(b,r)=>{if(r.col)b.href=r.col;};w.createFishTaxonomyPreview=()=>({attach(){},hide(){}});
  w.chrome={runtime:{onMessage:{addListener(fn){handlers.push(fn);}},async sendMessage(req){
    if(req.type!=="match-text")return;
    const r=matcher.scanBlocks(req.blocks,req.options,req.context,req.hints);
    annotateCodes(req.blocks,r.results,r.records,duplicateIndex);
    addStandaloneCodes(req.blocks,r.results,r.records,duplicateIndex,resolver);
    return r;
  }},storage:{local:{get:async()=>({autoAll:false,highlightScope:"all",displaySettings:{linkStyle:"underline"}})},onChanged:{addListener(){}}}};
  w.scrollBy=()=>{};w.eval(read("page.js"));
  const send=m=>new Promise(r=>handlers[0](m,{},r));await send({type:"scan-page",mode:"manual"});
  for(let i=0;i<80&&(await send({type:"get-page"})).state!=="ready";i++)await new Promise(r=>setTimeout(r,10));
  const badge=doc.querySelector(".fth-review");
  assert.ok(badge&&!badge.hidden);
  assert.equal(badge.textContent,"Needs review");
  w.close();
});
