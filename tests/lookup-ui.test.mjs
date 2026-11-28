import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createQuickLookup,linkedNamePayload} from "../lookup-ui.mjs";
import {createLookupIndex} from "../quick-lookup.mjs";
import {createMatcher} from "../taxonomy.mjs";
const domPath=process.env.FTH_TEST_DOM_MODULE;
const JSDOM=domPath?(await import(domPath)).JSDOM:null;
const data=JSON.parse(readFileSync(new URL("../data/fish.json",import.meta.url)));
const index=createLookupIndex(data), matcher=createMatcher(data);
const markup=readFileSync(new URL("../popup.html",import.meta.url),"utf8");
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function setup(initial={},contextOptions={},loadOverride){
  const dom=new JSDOM(markup,{url:"chrome-extension://test/popup.html"});
  const doc=dom.window.document;
  const records=matcher.scanBlocks(["Aphyosemion australe. Aphyosemion australe."]);
  const snapshot={state:"ready",records:records.records,hits:records.results[0].map((hit,i)=>({...hit,key:"web-"+i}))};
  let loads=0,selections=0,stored={...initial};const writes=[],jumps=[],listeners=[];
  const storage={local:{get:async key=>({[key]:stored[key]}),set:async value=>{
    const changes={};for(const [key,newValue] of Object.entries(value)){changes[key]={oldValue:stored[key],newValue};stored[key]=newValue;}
    writes.push(value);listeners.forEach(fn=>fn(changes,"local"));
  }},onChanged:{addListener:fn=>listeners.push(fn)}};
  const lookup=createQuickLookup(doc.querySelector("#quick-lookup"),{storage,load:async()=>{loads++;return loadOverride?loadOverride():index;},
    context:{available:true,pdf:false,selection:async()=>{selections++;return "A. spurelli";},snapshot:async()=>snapshot,jump:async(id,key)=>jumps.push({id,key}),...contextOptions}});
  const $=id=>doc.getElementById(id);
  const change=(id,value)=>{$(id).checked=value;$(id).dispatchEvent(new dom.window.Event("change",{bubbles:true}));};
  const query=async value=>{$("lookup-input").value=value;$("lookup-input").dispatchEvent(new dom.window.Event("input",{bubbles:true}));await wait(100);};
  await lookup.ready;
  return {dom,doc,$,change,query,lookup,storage,writes,jumps,loadCount:()=>loads,selectionCount:()=>selections};
}
test("disabled setting avoids selection and data loading; enabling and disabling persists and clears results",{skip:!JSDOM},async()=>{
  const s=await setup({quickLookupEnabled:false});
  try{
    assert.equal(s.$("lookup-body").hidden,true);
    assert.equal(s.loadCount(),0);assert.equal(s.selectionCount(),0);
    s.change("lookup-enabled",true);await wait(5);
    assert.equal(s.$("lookup-body").hidden,false);
    assert.equal(s.loadCount(),0,"wait for a real query");
    await s.query("Potamotrygon motoro");
    assert.equal(s.loadCount(),1);
    assert.match(s.$("lookup-results").textContent,/Potamotrygon motoro/);
    s.change("lookup-enabled",false);await wait(5);
    assert.equal(s.$("lookup-body").hidden,true);
    assert.equal(s.$("lookup-results").children.length,0);
    assert.equal(s.$("lookup-input").value,"");
    assert.equal(s.writes.at(-1).quickLookupEnabled,false);
    s.change("lookup-enabled",true);await s.query("Poecilia reticulata");
    assert.equal(s.loadCount(),2,"rebuild on reenable after releasing index");
  }finally{s.dom.window.close();}
});
test("prefill selects name; keyboard navigation, page counts and jump actions work",{skip:!JSDOM},async()=>{
  const s=await setup();
  try{
    await wait(10);
    assert.equal(s.$("lookup-input").value,"A. spurelli");
    assert.equal(s.$("lookup-input").selectionStart,0);
    assert.equal(s.$("lookup-input").selectionEnd,"A. spurelli".length);
    assert.match(s.$("lookup-results").textContent,/Fundulopanchax walkeri/);
    assert.match(s.$("lookup-results").textContent,/Historical combination: Aphyosemion walkeri/);
    assert.equal(s.$("lookup-results").querySelector(".taxon-primary").getAttribute("rel"),"noopener noreferrer");
    await s.query("Aphyosemion");
    const first=s.$("lookup-results").children[0],second=s.$("lookup-results").children[1];
    assert.match(first.textContent,/On this page · 2/);
    assert.match(second.textContent,/Aphyosemion australe/);
    s.$("lookup-input").dispatchEvent(new s.dom.window.KeyboardEvent("keydown",{key:"ArrowDown",bubbles:true}));
    assert.ok(second.classList.contains("lookup-selected"));
    s.$("lookup-input").dispatchEvent(new s.dom.window.KeyboardEvent("keydown",{key:"Enter",bubbles:true}));
    assert.equal(s.doc.activeElement,second.querySelector(".lookup-name"));
    const firstButton=label=>[...second.querySelectorAll("button")].find(b=>b.textContent===label);
    firstButton("Find on page").click();await wait(0);firstButton("Next ›").click();await wait(0);
    assert.deepEqual(s.jumps.map(j=>j.key),["web-0","web-1"]);
    assert.equal(s.$("lookup-status").textContent,"Occurrence 2 of 2");
    assert.equal(s.loadCount(),1);
  }finally{s.dom.window.close();}
});
test("browse and search filters do not alter document filter until explicit action",{skip:!JSDOM},async()=>{
  const s=await setup({}, {selection:async()=>""});
  try{
    await s.query("Nothobranchiidae");
    const result=()=>s.$("lookup-results").children[0];
    const find=(el,text)=>[...el.querySelectorAll("button")].find(b=>b.textContent===text);
    find(result(),"Browse species").click();await wait(10);
    assert.equal(s.$("lookup-group").hidden,false);
    assert.match(s.$("lookup-group").textContent,/Nothobranchiidae/);
    assert.ok([...s.$("lookup-results").children].every(c=>c.querySelector(".rank-pill").textContent==="species"));
    assert.equal(s.writes.length,0);
    s.$("lookup-filter-toggle").click();assert.equal(s.$("lookup-filters").hidden,false);
    s.$("lookup-habitat").value="freshwater";s.$("lookup-habitat").dispatchEvent(new s.dom.window.Event("change",{bubbles:true}));
    await wait(10);assert.equal(s.writes.length,0);
    find(s.$("lookup-group"),"Clear").click();await wait(5);
    assert.equal(s.$("lookup-rank").value,"all");
    s.$("lookup-habitat").value="all";await s.query("Nothobranchiidae");
    find(result(),"Filter document").click();await wait(10);
    assert.equal(s.writes.at(-1).taxonFilter.name,"Nothobranchiidae");
    assert.equal(s.writes.at(-1).taxonFilter.mode,"only");
  }finally{s.dom.window.close();}
});
test("turning lookup off invalidates slow in-flight search",{skip:!JSDOM},async()=>{
  let resolve;const p=new Promise(r=>resolve=r);
  const s=await setup({}, {selection:async()=>""},()=>p);
  try{
    s.$("lookup-input").value="Potamotrygon";s.$("lookup-input").dispatchEvent(new s.dom.window.Event("input",{bubbles:true}));
    await wait(85);assert.equal(s.loadCount(),1);
    s.change("lookup-enabled",false);resolve(index);await wait(10);
    assert.equal(s.$("lookup-results").children.length,0);
    assert.equal(s.$("lookup-body").hidden,true);
  }finally{s.dom.window.close();}
});
test("linked-name clipboard payload uses verified accepted CoL ID and italic markup",()=>{
  const r=index.search("A. spurelli").rows[0].record;
  const payload=linkedNamePayload(r);
  assert.equal(payload.plain,"Fundulopanchax walkeri");
  assert.match(payload.html,/<a href="https:\/\/www.catalogueoflife.org\/data\/taxon\/6JRSY".*><em>Fundulopanchax walkeri<\/em><\/a>/);
  assert.equal(payload.markdown,"[*Fundulopanchax walkeri*](https://www.catalogueoflife.org/data/taxon/6JRSY)");
});
test("copy actions write clean accepted name, rich link and Markdown without replacing the search input",{skip:!JSDOM},async()=>{
  const s=await setup();
  const nav=Object.getOwnPropertyDescriptor(globalThis,"navigator"),clip=Object.getOwnPropertyDescriptor(globalThis,"ClipboardItem");
  const writes=[];
  try{
    Object.defineProperty(globalThis,"navigator",{configurable:true,value:{clipboard:{
      writeText:async value=>writes.push({plain:value}),write:async items=>writes.push({html:await items[0].value["text/html"].text(),plain:await items[0].value["text/plain"].text()})
    }}});
    Object.defineProperty(globalThis,"ClipboardItem",{configurable:true,value:class{constructor(value){this.value=value;}}});
    await wait(10);
    const buttons=[...s.$("lookup-results").querySelectorAll("button")];
    for(const label of ["Copy name","Copy linked name","Markdown"]){buttons.find(b=>b.textContent===label).click();await wait(0);}
    assert.deepEqual(writes[0],{plain:"Fundulopanchax walkeri"});
    assert.match(writes[1].html,/6JRSY.*<em>Fundulopanchax walkeri/);
    assert.equal(writes[1].plain,"Fundulopanchax walkeri");
    assert.match(writes[2].plain,/^\[\*Fundulopanchax walkeri\*\]/);
    assert.equal(s.$("lookup-input").value,"A. spurelli");
  }finally{
    if(nav)Object.defineProperty(globalThis,"navigator",nav);else delete globalThis.navigator;
    if(clip)Object.defineProperty(globalThis,"ClipboardItem",clip);else delete globalThis.ClipboardItem;
    s.dom.window.close();
  }
});
test("Quick Lookup works on extension pages (no page context) and is always on in the controls",{skip:!JSDOM},async()=>{
  const dom=new JSDOM(markup,{url:"chrome-extension://test/popup.html"});
  const doc=dom.window.document,listeners=[];
  const storage={local:{get:async key=>({[key]:false}),set:async()=>{}},onChanged:{addListener:fn=>listeners.push(fn)}};
  const lookup=createQuickLookup(doc.querySelector("#quick-lookup"),{storage,alwaysOn:true,load:async()=>index,
    context:{available:false,pdf:false,selection:async()=>"",snapshot:async()=>null,jump:async()=>{}}});
  await lookup.ready;
  assert.equal(doc.getElementById("lookup-body").hidden,false,"on even with the old setting off");
  const input=doc.getElementById("lookup-input");input.value="Aphyosemion australe";input.dispatchEvent(new dom.window.Event("input",{bubbles:true}));
  await wait(150);
  assert.match(doc.getElementById("lookup-results").textContent,/Aphyosemion australe/);
  dom.window.close();
});
