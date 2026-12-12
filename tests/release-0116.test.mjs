import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createMatcher} from "../taxonomy.mjs";
import {renderTaxonExternalLinks} from "../taxon-external-links.mjs";
const JSDOM=process.env.FTH_TEST_DOM_MODULE?(await import(process.env.FTH_TEST_DOM_MODULE)).JSDOM:null;
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const matcher=createMatcher(JSON.parse(read("data/fish.json")));

function pageFixture(html,display){
  const dom=new JSDOM('<!doctype html><main>'+html+'</main>',{url:"https://species.wikimedia.org/wiki/Nothobranchius",runScripts:"outside-only"});
  const w=dom.window,doc=w.document,handlers=[];
  const highlights=new Map();w.CSS={highlights};w.Highlight=class extends Set{};
  Object.defineProperty(w.HTMLElement.prototype,"getClientRects",{value:()=>[{top:0,bottom:20,left:0,right:100}]});
  w.wireFishTaxonomyPrimary=(badge,record)=>{if(record.col)badge.href=record.col;};
  w.createFishTaxonomyPreview=()=>({attach(){},hide(){},showFor(){},hideSoon(){}});
  w.chrome={runtime:{onMessage:{addListener(fn){handlers.push(fn);}},async sendMessage(req){
    if(req.type==="match-text")return matcher.scanBlocks(req.blocks,req.options,req.context,req.hints);}},
    storage:{local:{get:async()=>({autoAll:false,displaySettings:display})},onChanged:{addListener(){}}}};
  w.scrollBy=()=>{};w.eval(read("page.js"));
  const send=msg=>new Promise(resolve=>handlers[0](msg,{},resolve));
  const ready=async()=>{for(let i=0;i<80;i++){const s=await send({type:"get-page"});if(s.state==="ready")return s;await new Promise(r=>setTimeout(r,10));}throw Error("not ready");};
  return {dom,doc,send,ready,highlights};
}
const LIST="<h1>Nothobranchius</h1><p>"+["albertinensis","albimarginatus","rachovii","guentheri","eggersi","foerschi","patrizii","korthausae","palmqvisti","kirki"].map(e=>"N. "+e).join(" – ")+"</p><p>Aphyosemion australe is a popular species in the hobby.</p>";
test("crowded lists on webpages are underlined by default; Show badges brings badges back; ordinary text keeps badges",{skip:!JSDOM},async()=>{
  const f=pageFixture(LIST,{});
  try{
    await f.send({type:"scan-page"});let state=await f.ready();
    assert.ok(state.underlinedCount>=8,"crowded list underlined: "+state.underlinedCount);
    const listBadges=[...f.doc.querySelectorAll("p")[0].querySelectorAll("[data-fth-managed-badge]")];
    assert.ok(listBadges.length&&listBadges.every(b=>b.hidden));
    assert.equal(f.doc.querySelectorAll("p")[1].querySelector("[data-fth-managed-badge]").hidden,false,"prose keeps its badge");
    assert.ok([...f.highlights.keys()].some(k=>k.startsWith("fth-u-")));
    await f.send({type:"show-badges"});state=await f.send({type:"get-page"});
    assert.equal(state.underlinedCount,0);assert.ok(listBadges.every(b=>!b.hidden));
  }finally{await f.send({type:"clear-page"});f.dom.window.close();}
});
test("turning off Underline crowded pages keeps badges on dense lists",{skip:!JSDOM},async()=>{
  const f=pageFixture(LIST,{autoUnderline:false});
  try{await f.send({type:"scan-page"});const state=await f.ready();assert.equal(state.underlinedCount,0);}
  finally{await f.send({type:"clear-page"});f.dom.window.close();}
});
test("shared provider records: compact count with the full sentence on hover",{skip:!JSDOM},()=>{
  const doc=new JSDOM("<div id=r></div>").window.document,root=doc.getElementById("r");
  const r=matcher.scanBlocks(["Aphyosemion australe"]),record=r.records[r.results[0][0].ids[0]];
  const ref=n=>({pack_id:"aka-kmi-local-review",record_id:"KMI:"+n,col_id:record.col_id,col_name:record.name,name:record.name+(n>1?" Gabon":""),url:"https://aka.org/aka-species/x"+n+"/",title:"AKA",version:"1",reference_origin:"https://aka.org",shared_col:true,historical_names:[]});
  renderTaxonExternalLinks(root,{...record,pack_references:[ref(1),ref(2)],preferred_provider:"col"});
  const note=root.querySelector(".shared-records");
  assert.equal(note.textContent,"2 AKA records ⓘ");assert.equal(note.title,"Multiple provider records share this CoL species.");
});
test("side panel: ⋮ menu, no Hide panel or Back to matches, one-line counts, export drawer, outline Export webpage",()=>{
  const panel=read("panel.html"),summary=read("summary.mjs"),popup=read("popup.html"),popupJs=read("popup.mjs");
  assert.match(panel,/class="overflow-menu"/);assert.doesNotMatch(panel,/panel-hide/);
  assert.doesNotMatch(popupJs,/Back to matches/);assert.match(popup,/class="primary wide popup-only" id="open-panel"/);
  assert.match(summary,/"metrics-strip"/);assert.match(summary,/"secondary web-export"/);
  assert.match(summary,/exportQuick\.replaceChildren\(\.\.\.actions\.childNodes\)/);
  assert.match(summary,/filter\(text=>text!=="Accepted name"\)/);assert.match(summary,/"card-nav"/);assert.match(summary,/"Copy main link"/);
  assert.match(read("ui.css"),/\.embedded-controls \.popup-only\{display:none!important\}/);
});
test("controls: Highlight new pages (Off / Follow my links / All sites), site override, Clear badges in the site card, Quick Lookup always on",()=>{
  const popup=read("popup.html");
  for(const v of ["off","follow","all"])assert.match(popup,new RegExp('data-new-pages="'+v+'"'));
  assert.match(popup,/This site: override/);
  assert.ok(popup.indexOf('id="clear"')<popup.indexOf('Taxon filter'),"Clear page badges sits with the site controls");
  assert.match(read("popup.mjs"),/alwaysOn:true/);assert.match(read("lookup-ui.mjs"),/lookup-always-on/);
  assert.doesNotMatch(read("panel.html"),/switch-follow/);
});
test("settings page: one language picker, matching anchor, red Remove pack, samples tucked away",()=>{
  const s=read("settings.html");
  assert.doesNotMatch(s,/data-fth-language-nav/);assert.match(s,/<h2 id="matching">/);assert.doesNotMatch(s,/Install the unpacked extension/);
  const pm=read("pack-manager.mjs");assert.match(pm,/"pack-remove"/);assert.match(pm,/"pack-confirm-remove danger"/);assert.match(pm,/Testing and samples/);
});
test("hover card: short opening delay, bridge over the gap, theme-aware dark mode and bookmark button",()=>{
  const p=read("preview.js");
  assert.match(p,/setTimeout\(\(\) => show\(badge, hit, typeof records === "function" \? records\(\) : records\), 260\)/);
  assert.match(p,/\.bridge \{ position: absolute/);
  assert.match(p,/:host\(\[data-theme="dark"\]\)/);
  assert.match(p,/@media \(prefers-color-scheme: dark\)/);
  assert.match(p,/\.bookmark-btn/);
});

test("taxon filter: one searchable Taxonomic group box with suggestions; Emphasize | Show only",{skip:!JSDOM},async()=>{
  const {createGroupFilter}=await import("../group-filter.mjs");
  const dom=new JSDOM("<div id=r></div>",{url:"chrome-extension://test/panel.html"});
  const w=dom.window,doc=w.document,saved=[];
  globalThis.document=doc;
  globalThis.chrome={runtime:{sendMessage:async()=>({groups:[{id:1,name:"Nothobranchius",rank:"genus",parent:"Nothobranchiidae"},{id:2,name:"Aphyosemion",rank:"genus",parent:"Nothobranchiidae"}]})},
    storage:{local:{get:async()=>({}),set:async v=>saved.push(v),remove:async()=>{}},onChanged:{addListener(){}}}};
  try{
    const panel=createGroupFilter(()=>{});doc.getElementById("r").append(panel);
    panel.querySelector("select").value="genus";panel.open=true;panel.dispatchEvent(new w.Event("toggle"));
    await new Promise(r=>setTimeout(r,20));
    assert.match(panel.textContent,/Taxonomic group/);
    const search=panel.querySelector("input[role=combobox]");search.focus();
    search.value="aphyo";search.dispatchEvent(new w.Event("input"));
    const options=[...panel.querySelectorAll(".group-option")];
    assert.equal(options.length,1);assert.match(options[0].textContent,/Aphyosemion/);
    options[0].dispatchEvent(new w.MouseEvent("mousedown",{cancelable:true}));
    assert.equal(search.value,"Aphyosemion");
    const modes=[...panel.querySelectorAll(".group-mode button")].map(b=>b.textContent);
    assert.deepEqual(modes,["Emphasize","Show only"]);
    panel.querySelector(".group-mode button[data-mode=only]").click();
    panel.querySelector("form").dispatchEvent(new w.Event("submit",{cancelable:true}));
    await new Promise(r=>setTimeout(r,10));
    assert.equal(saved[0].taxonFilter.name,"Aphyosemion");assert.equal(saved[0].taxonFilter.mode,"only");
  }finally{delete globalThis.document;delete globalThis.chrome;dom.window.close();}
});
test("panel round 2: filter+sort row that stays on screen, active card, occurrence index, copy menu, tree chains, Review totals, site counts",()=>{
  const s=read("summary.mjs"),css=read("ui.css"),popup=read("popup.mjs");
  assert.match(s,/make\("div", "filter-row"\)/);assert.match(css,/\.filter-row\{display:grid;grid-template-columns:minmax\(0,3fr\) minmax\(0,2fr\)[^}]*position:sticky/);
  // Since 0.11.4 the original quick switches stay visible above the scrollable matches, so no duplicate proxy is needed.
  assert.doesNotMatch(read("panel.mjs"),/filterExtras:highlightProxy/);
  assert.match(css,/body\.panel > \.summary \{flex:1;min-height:0;overflow:hidden/);
  assert.match(css,/\.summary-workspace>\.summary-scroll \{flex:1 1 0;min-height:0;min-width:0;overflow:auto/);
  assert.match(s,/"active-card"/);assert.match(s,/"occurrence",at\+"\/"\+entry\.hits\.length/);
  assert.match(s,/"Copy main link"/);assert.match(s,/"Copy all links",\(\)=>anchors\.map\(a=>a\.href\)\.join\("\\n"\)/);
  assert.match(s,/node-breadcrumb/);assert.match(s,/scope==="review"\?\(current\.hits/);
  assert.match(popup,/" matches"/);assert.match(popup,/"Extension page"/);
  assert.match(read("preview.js"),/Copy all links/);
  assert.match(read("page.css"),/#15803d/);
});
