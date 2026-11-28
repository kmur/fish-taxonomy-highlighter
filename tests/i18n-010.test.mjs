import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const locales=["en","es","fr","de","pt_BR","pt_PT","zh_CN","zh_TW","ru"],dict=Object.fromEntries(locales.map(l=>[l,JSON.parse(read("src/i18n/locales/"+l+".json"))]));
const JSDOM=process.env.FTH_TEST_DOM_MODULE?(await import(process.env.FTH_TEST_DOM_MODULE)).JSDOM:null;
test("all nine locale dictionaries have identical keys, placeholders and localized metadata",()=>{
 const keys=Object.keys(dict.en).sort();assert.ok(keys.length>600);
 for(const locale of locales){assert.deepEqual(Object.keys(dict[locale]).sort(),keys);
  for(const key of keys){assert.ok(dict[locale][key]);assert.deepEqual((dict[locale][key].match(/\{\w+\}/g)||[]).sort(),(key.match(/\{\w+\}/g)||[]).sort(),locale+" "+key);}
  const metadata=JSON.parse(read("_locales/"+locale+"/messages.json"));
  assert.ok(metadata.extName.message);assert.ok(metadata.extDescription.message.length<=132);
  assert.ok(read("docs/"+locale+".md").includes(dict[locale]["Offline user guide"]));
 }
 const manifest=JSON.parse(read("manifest.json"));assert.equal(manifest.default_locale,"en");assert.equal(manifest.name,"__MSG_extName__");assert.equal(manifest.options_ui.page,"settings.html");
 assert.notEqual(dict.zh_CN["Search scientific names…"],dict.zh_TW["Search scientific names…"]);
 assert.notEqual(dict.pt_BR["Genus"],dict.pt_PT["Genus"]);
});
test("provenance counts and SHA match the exact bundled file; licenses and citation are present",()=>{
 let p=JSON.parse(read("DATA_SOURCES.json")),raw=readFileSync(new URL("../data/fish.json",import.meta.url)),data=JSON.parse(raw);
 assert.equal(p.index.sha256,createHash("sha256").update(raw).digest("hex"));assert.equal(p.index.taxon_records,data.taxa.length);assert.equal(p.index.alias_mappings,data.aliases.length);
 assert.equal(p.index.ranks.species,44230);assert.ok(p.sources.some(s=>s.doi==="10.15468/0qnb58"&&s.count===21430));
 assert.match(read("LICENSE"),/MIT License/);assert.match(read("vendor/pdfjs/LICENSE"),/Apache License/);assert.match(read("DATA-ATTRIBUTION.md"),/CC BY 4.0/);assert.match(read("THIRD_PARTY_NOTICES.md"),/Copyright \(c\) 2019 Andrew Dillon/);assert.ok(read("CITATION.cff").split(/\r?\n/).includes("version: "+JSON.parse(read("manifest.json")).version));
});
function browser(html,store={},url="chrome-extension://test/popup.html",bus=[]){
 const dom=new JSDOM(html,{url,runScripts:"outside-only"}),w=dom.window;
 w.chrome={runtime:{id:"test",getURL:p=>"chrome-extension://test/"+p,sendMessage:async msg=>({dictionary:dict[msg.locale]})},storage:{local:{get:async key=>({[key]:store[key]}),set:async values=>{const changes={};for(const [k,v] of Object.entries(values)){changes[k]={oldValue:store[k],newValue:v};store[k]=v;}for(const listener of bus)listener(changes,"local");}},onChanged:{addListener(fn){bus.push(fn);}}}};
 w.fetch=async url=>{assert.match(url,/chrome-extension:\/\/test\/src\/i18n\/locales\//);return{ok:true,json:async()=>dict[url.split("/").at(-1).replace(".json","")]};};
 w.eval(read("src/i18n/i18n.js"));
 return {dom,w,i:w.fthI18n};
}
const tick=()=>new Promise(r=>setTimeout(r,10));
test("English default, instant regional UI switching, persistent preference, dynamic controls and protected scientific data", {skip:!JSDOM}, async()=>{
 const store={},bus=[],html='<header data-fth-language-nav></header><button id="scan">Scan this page</button><input id="query" placeholder="Search scientific names…" value="Fundulopanchax gardneri"><div class="species-name">Species</div><div class="source-body">Scan this page</div><span id="status">Accepted species</span><select id="select"><option value="species" selected>Species only</option></select><div id="matches">As written: Aphyosemion gardneri</div>';
 const a=browser(html,store,undefined,bus),b=browser(html,store,"chrome-extension://test/pdf.html",bus);
 try{const d=a.w.document,btn=d.querySelector("#scan"),input=d.querySelector("#query"),select=d.querySelector("#select"),nav=d.querySelector("header");
   const picker=a.i.mountPicker(nav);a.i.observe(d.body);b.i.observe(b.w.document.body);await Promise.all([a.i.start(),b.i.start()]);
   assert.equal(a.i.locale,"en");assert.equal(btn.textContent,"Scan this page");
   assert.equal(a.i.resolve("auto","zh-HK"),"zh_TW");assert.equal(a.i.resolve("auto","pt-PT"),"pt_PT");assert.equal(a.i.resolve("auto","ja-JP"),"en");
   picker.value="de";picker.dispatchEvent(new a.w.Event("change"));await tick();
   assert.equal(a.i.localize("Accepted name · Historical synonym / alternative name"),dict.de["Accepted name"]+" · "+dict.de["Historical synonym / alternative name"]);assert.equal(btn.textContent,dict.de["Scan this page"]);assert.equal(b.w.document.querySelector("#scan").textContent,dict.de["Scan this page"]);assert.equal(store.uiLanguage,"de");
   assert.equal(d.querySelector(".species-name").textContent,"Species");assert.equal(d.querySelector(".source-body").textContent,"Scan this page");assert.equal(input.value,"Fundulopanchax gardneri");assert.equal(select.value,"species");
   assert.equal(d.querySelector("#matches").textContent,"Wie geschrieben: Aphyosemion gardneri");assert.equal(input.placeholder,dict.de["Search scientific names…"]);
   d.querySelector("#status").textContent="Scanning page 5 of 10…";await tick();assert.equal(d.querySelector("#status").textContent,"Seite 5 von 10 wird durchsucht…");
   const snap=a.i.snapshot();await a.i.select("ru");assert.equal(snap.localize("Scan this page"),dict.de["Scan this page"]);
   assert.equal(btn.textContent,dict.ru["Scan this page"]);await a.i.select("en");assert.equal(btn.textContent,"Scan this page");assert.equal(d.querySelector("#status").textContent,"Scanning page 5 of 10…");
   const c=browser(html,store);await c.i.start();assert.equal(c.i.locale,"de");c.dom.window.close();
 }finally{a.dom.window.close();b.dom.window.close();}
});
test("content-script translator only touches the scoped hover card and never the host page", {skip:!JSDOM}, async()=>{
 const {dom,w,i}=browser('<p id="host">Scan this page</p><div id="badge">Split</div>',{uiLanguage:"zh_TW"},"https://example.org/");
 try{const shadow=w.document.getElementById("badge").attachShadow({mode:"open"});shadow.innerHTML='<div><span>Accepted species</span><i data-no-i18n>Betta splendens</i><p>LC · Least Concern</p></div>';
  i.observe(shadow);await i.start();
  assert.equal(shadow.querySelector("span").textContent,dict.zh_TW["Accepted species"]);assert.equal(shadow.querySelector("i").textContent,"Betta splendens");assert.equal(shadow.querySelector("p").textContent,"LC · "+dict.zh_TW["Least Concern"]);assert.equal(w.document.getElementById("host").textContent,"Scan this page");
 }finally{dom.window.close();}
});
