import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {parseReferencePack,validateReferencePack,buildPackIndex,packMetadata,emptyPackIndex,confirmedPackHit,PACK_CHANGE,PACK_MAX_BYTES} from "../pack-schema.mjs";
import {createPackClient,appendPackReferences} from "../reference-packs.mjs";
import {mountPackManager} from "../pack-manager.mjs";
import {createSummary} from "../summary.mjs";
import {createQuickLookup} from "../lookup-ui.mjs";
import {createLookupIndex} from "../quick-lookup.mjs";
import {createMatcher} from "../taxonomy.mjs";
import {documentCsv} from "../document-export.mjs";
const source=JSON.parse(readFileSync(new URL("../data/fish.json",import.meta.url)));
const demo=JSON.parse(readFileSync(new URL("../data/reference-pack-demo.json",import.meta.url)));
const core={release:source.release,dataset:String(source.dataset)};
const valid=validateReferencePack(demo,source);
const matcher=createMatcher(source);
const lookup=createLookupIndex(source);
const JSDOM=process.env.FTH_TEST_DOM_MODULE?(await import(process.env.FTH_TEST_DOM_MODULE)).JSDOM:null;
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const first=valid.records[0];
const record={rank:"species",accepted_name:first.col_name,col_id:first.col_id,is_fish:true};
test("demo pack validates real CoL IDs and exact accepted names, but is not KMI data",()=>{
 assert.equal(valid.records.length,3);assert.match(valid.attribution,/No AKA\/KMI/);
 assert.equal(packMetadata(valid).enabled,false);assert.ok(!Object.hasOwn(packMetadata(valid),"records"));
 assert.equal(parseReferencePack(JSON.stringify(demo),source).pack_id,"local-reference-demo");
});
test("strict pack schema rejects unauthorized fields, wrong releases, ambiguous joins, unknown IDs, unsafe URLs and oversize input",()=>{
 const cases=[
  [p=>p.schema_version=99,/Unsupported/],
  [p=>p.extra="unexpected",/Invalid pack schema/],
  [p=>p.records[0].gps="1, 2",/Invalid pack schema/],
  [p=>p.records[0].notes="private",/Invalid pack schema/],
  [p=>p.col_release="old",/does not match/],
  [p=>p.col_dataset="999",/does not match/],
  [p=>p.record_count=999,/record count/],
  [p=>p.records[0].col_id="FAKEID",/confirmed CoL/],
  [p=>p.records[0].col_name="Not the accepted name",/confirmed CoL/],
  [p=>p.records[1].record_id=p.records[0].record_id,/Duplicate/],
  [p=>{p.records[1].col_id=p.records[0].col_id;p.records[1].col_name=p.records[0].col_name;},/Duplicate/],
  [p=>p.records[0].url="javascript:alert(1)",/Invalid reference/],
  [p=>p.records[0].url="https://www.gbif.org/taxon/FL4M",/outside the approved/],
  [p=>p.records[0].url="https://www.catalogueoflife.org/data/taxon/FL4M?x=1",/Invalid reference/],
  [p=>p.reference_origin="https://user@example.org",/Invalid reference/],
  [p=>p.reference_origin="https://127.0.0.1",/Invalid reference/],
  [p=>p.title="x\u0000y",/Invalid pack field/],
 ];
 for(const [mutate,pattern] of cases){const p=structuredClone(demo);mutate(p);assert.throws(()=>validateReferencePack(p,source),pattern);}
 assert.throws(()=>parseReferencePack("{broken",source),/Invalid JSON/);
 assert.throws(()=>parseReferencePack("x".repeat(PACK_MAX_BYTES+1),source),/size limit/);
});
test("sidecar index preserves core authority and rejects uncertain/provisional and mismatched names",()=>{
 const index=buildPackIndex([valid],core);
 assert.equal(index.referencesFor(record).length,1);
 assert.equal(index.referencesFor({...record,accepted_name:"different name"}).length,0);
 assert.equal(index.referencesFor({...record,provisional:true}).length,0);
 assert.equal(index.referencesFor({...record,rank:"genus"}).length,0);
 assert.equal(index.search("DEMO-001")[0].col_name,record.accepted_name);
 assert.equal(index.search("DEMO").length,0);
 assert.equal(buildPackIndex([valid],{...core,release:"old"}).packs.length,0);
 assert.equal(confirmedPackHit({ids:[5],uncertain:false},{5:record},index,demo.pack_id),true);
 assert.equal(confirmedPackHit({ids:[5],uncertain:true},{5:record},index,demo.pack_id),false);
 assert.equal(emptyPackIndex().referencesFor(record).length,0);
 const found=matcher.scanBlocks([first.col_name]);assert.equal(found.records[found.results[0][0].ids[0]].col_id,record.col_id);
});

function mockStore(){
 const metadata=new Map(),payloads=new Map();let activeReads=0,reads=0;
 return {available:true,async list(){reads++;return [...metadata.values()];},
  async getMetadata(id){return metadata.get(id);},async install(pack){metadata.set(pack.pack_id,packMetadata(pack));payloads.set(pack.pack_id,pack);},
  async setEnabled(id,value){metadata.set(id,{...metadata.get(id),enabled:value});},async remove(id){metadata.delete(id);payloads.delete(id);},
  async active(){activeReads++;return [...metadata.values()].filter(v=>v.enabled).map(v=>payloads.get(v.pack_id));},
  counts:()=>({activeReads,reads})};
}
function mockStorage(){const listeners=new Set(),values={};return {local:{async get(key){return Object.fromEntries((Array.isArray(key)?key:[key]).map(k=>[k,values[k]]));},async set(obj){Object.assign(values,obj);for(const fn of listeners)fn(Object.fromEntries(Object.keys(obj).map(k=>[k,{newValue:obj[k]}])),"local");}},
 onChanged:{addListener:fn=>listeners.add(fn),removeListener:fn=>listeners.delete(fn)},emit(){for(const fn of listeners)fn({[PACK_CHANGE]:{newValue:"changed"}},"local");}};}
test("live client never loads disabled payloads; enable, disable and remove refresh without changing core",async()=>{
 const store=mockStore(),storage=mockStorage();
 await store.install(valid);
 const client=createPackClient({store,storage,release:async()=>core});
 const states=[];await client.start(i=>states.push(i.packs.length));
 assert.equal(store.counts().activeReads,0);assert.equal(client.index.packs.length,0);
 await store.setEnabled(valid.pack_id,true);storage.emit();await wait(5);
 assert.equal(client.index.packs.length,1);assert.equal(store.counts().activeReads,1);
 await store.setEnabled(valid.pack_id,false);storage.emit();
 assert.equal(client.index.packs.length,0);await wait(5);assert.equal(store.counts().activeReads,1);
 await store.remove(valid.pack_id);storage.emit();await wait(5);assert.equal(client.index.packs.length,0);client.dispose();
 assert.ok(states.includes(1));
});
test("pack revision invalidates late async results, fails closed",async()=>{
 let resume;const store=mockStore(),storage=mockStorage();await store.install(valid);await store.setEnabled(valid.pack_id,true);
 const prior=store.active;store.active=()=>new Promise(resolve=>{resume=()=>resolve([valid]);});
 const c=createPackClient({store,storage,release:async()=>core}),initial=c.start(()=>{});await wait(5);
 await store.setEnabled(valid.pack_id,false);storage.emit();await wait(5);resume();await initial;
 assert.equal(c.index.packs.length,0);store.active=prior;c.dispose();
});
test("local import manager reviews, installs disabled, enables, then explicitly removes a demo pack",{skip:!JSDOM},async()=>{
 const dom=new JSDOM('<main id="manager"></main>'),root=dom.window.document.querySelector("main"),store=mockStore(),storage=mockStorage();
 const control=mountPackManager(root,{store,storage,release:async()=>core,loadSource:async()=>source,loadDemo:async()=>JSON.stringify(demo),notify:async()=>storage.emit()});
 const click=name=>{const b=[...root.querySelectorAll("button")].find(b=>b.textContent===name);assert.ok(b,name);b.click();};
 try{
  await control.ready;assert.match(root.textContent,/No reference packs installed/);
  click("Load sample pack");await wait(20);assert.match(root.textContent,/Review reference pack/);assert.equal((await store.list()).length,0);
  click("Install pack (disabled)");await wait(15);assert.equal((await store.list())[0].enabled,false);
  click("Enable pack");await wait(15);assert.equal((await store.list())[0].enabled,true);
  click("Disable pack");await wait(15);assert.equal((await store.list())[0].enabled,false);
  click("Remove pack");assert.equal((await store.list()).length,1);
  click("Confirm removal");await wait(15);assert.equal((await store.list()).length,0);
 }finally{control.dispose();dom.window.close();}
});
test("secondary reference links are plain-text explicit outbound links, no core replacement",{skip:!JSDOM},()=>{
 const doc=new JSDOM("<div id='a'></div>").window.document,root=doc.querySelector("div"),index=buildPackIndex([valid],core);
 assert.equal(appendPackReferences(root,record,index),1);
 const a=root.querySelector("a");assert.equal(a.href,first.url);assert.equal(a.rel,"noopener noreferrer");assert.match(a.textContent,/sample only/);
 assert.equal(appendPackReferences(root,record,emptyPackIndex()),0);
});
test("web and PDF summary filter intersects document scope and ignores ambiguous hits; disabling restores all",{skip:!JSDOM},async()=>{
 const r=matcher.scanBlocks(["Aphyosemion australe; Poecilia reticulata; Aphyosemion australe"]);
 const hits=r.results[0].map((h,i)=>({...h,key:"hit"+i,page:1}));
 for(const mode of ["webViews","pageViews"]){
  const dom=new JSDOM("<div id='summary'></div>");globalThis.document=dom.window.document;
  const storage=mockStorage();globalThis.chrome={storage,runtime:{sendMessage:async()=>({groups:[]})}};
  let change;const packClient={start(fn){change=fn;return Promise.resolve();},dispose(){}};
  try{
   const root=document.querySelector("div"),s=createSummary(root,{[mode]:true,focus(){},jump(){},packClient});
   s.render({state:"ready",title:"demo",hits,records:r.records,total:1});
   change(buildPackIndex([valid],core));
   assert.match(root.textContent,/All fishes \(2\)/);
   assert.match(root.textContent,/Local reference demo \(sample only\) \(1\)/);
   assert.ok(root.querySelector("a.pack-reference"));
   root.querySelector(".pack-filter button[data-pack-id]").click();
   assert.match(root.textContent,/Aphyosemion australe/);assert.doesNotMatch(root.textContent,/Poecilia reticulata/);
   change(emptyPackIndex());
   assert.match(root.textContent,/Poecilia reticulata/);assert.equal(root.querySelector("a.pack-reference"),null);
   s.dispose();
  }finally{delete globalThis.document;delete globalThis.chrome;dom.window.close();}
 }
});
test("Quick Lookup shows secondary CoL-mapped reference and exact local pack ID; no passive alias mutation",{skip:!JSDOM},async()=>{
 const markup=readFileSync(new URL("../popup.html",import.meta.url),"utf8");
 const dom=new JSDOM(markup),doc=dom.window.document,storage=mockStorage();
 let change;const packClient={start(fn){change=fn;return Promise.resolve();},dispose(){}};
 const c=createQuickLookup(doc.querySelector("#quick-lookup"),{storage,packClient,load:async()=>lookup});
 const type=async value=>{const input=doc.querySelector("#lookup-input");input.value=value;input.dispatchEvent(new dom.window.Event("input"));await wait(90);};
 try{
  await c.ready;change(buildPackIndex([valid],core));await type(first.col_name);
  assert.ok(doc.querySelector("#lookup-results .pack-reference"));
  assert.ok(doc.querySelector("#lookup-results .taxon-primary"));
  await type("DEMO-001");
  assert.match(doc.querySelector("#lookup-pack-results").textContent,/Aphyosemion australe/);
  change(emptyPackIndex());await wait(90);
  assert.equal(doc.querySelector("#lookup-pack-results").hidden,true);
 }finally{c.dispose();dom.window.close();}
});
test("CSV appends pack provenance only while enabled and retains base core columns",()=>{
 const r=matcher.scanBlocks(["Aphyosemion australe; Poecilia reticulata"]),hits=r.results[0];
 const plain=documentCsv(hits,r.records),disabled=documentCsv(hits,r.records,{packIndex:emptyPackIndex()});
 assert.equal(plain,disabled);
 const enriched=documentCsv(hits,r.records,{packIndex:buildPackIndex([valid],core)});
 assert.match(enriched,/Reference pack URLs/);assert.match(enriched,/DEMO-001/);assert.match(enriched,/Catalogue of Life URL/);
 assert.match(enriched,/Poecilia reticulata/);
});
