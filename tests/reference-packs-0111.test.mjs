import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {validateReferencePack,parseReferencePack,packMetadata,buildPackIndex,emptyPackIndex,normalizePackLookup,confirmedPackHit} from "../pack-schema.mjs";
import {appendPackReferences} from "../reference-packs.mjs";
import {createQuickLookup} from "../lookup-ui.mjs";
import {createLookupIndex} from "../quick-lookup.mjs";
import {mountPackManager} from "../pack-manager.mjs";
const read=p=>JSON.parse(readFileSync(new URL("../"+p,import.meta.url)));
const source=read("data/fish.json"),demo=read("data/reference-pack-code-demo.json"),core={release:source.release,dataset:String(source.dataset)};
const pack=validateReferencePack(demo,source);
const enabled={...pack,lookup_options:{historical:true,speciesCodes:true,collectionCodes:true}};
const JSDOM=process.env.FTH_TEST_DOM_MODULE?(await import(process.env.FTH_TEST_DOM_MODULE)).JSDOM:null;
const wait=ms=>new Promise(r=>setTimeout(r,ms));
test("v2 maintains v1 compatibility and requires exact safe declarative fields",()=>{
 assert.equal(validateReferencePack(read("data/reference-pack-demo.json"),source).schema_version,1);
 assert.equal(pack.schema_version,2);assert.equal(packMetadata(pack).lookup_options.speciesCodes,false);
 assert.deepEqual(normalizePackLookup({historical:true,speciesCodes:"true",collectionCodes:1}),{historical:true,speciesCodes:false,collectionCodes:false});
 const negative=[
  [p=>p.records[0].raw_gps="1.23,-4.56",/Invalid pack schema/],
  [p=>p.records[0].historical_names=["random prose"],/Invalid pack field/],
  [p=>p.records[0].species_codes=["dax"],/Invalid pack field/],
  [p=>p.records[0].species_codes=["DAX","DAX"],/Duplicate pack lookup/],
  [p=>p.records[0].collection_codes=["DEMO"],/Invalid pack field/],
  [p=>p.records[0].collection_codes=["DEMO 26-1 Somewhere"],/Invalid pack field/],
  [p=>p.records[0].col_id=null,/Invalid pack field/],
 ];
 for(const [mutate,pattern] of negative){const p=structuredClone(demo);mutate(p);assert.throws(()=>validateReferencePack(p,source),pattern);}
});
test("separate exact lookup options; shared codes return every candidate, prefixes do not",()=>{
 const off=buildPackIndex([pack],core);
 assert.equal(off.lookup("DAX").total,0);
 assert.equal(off.lookup("DEMO 26-1").total,0);
 const on=buildPackIndex([enabled],core);
 assert.equal(on.lookup("DAX").total,2);assert.equal(on.lookup("DAX").hasCode,true);
 assert.equal(on.lookup("dax").total,0);
 assert.equal(on.lookup("DEMO 26-1").total,2);
 assert.equal(on.lookup("DEMO").total,0);
 assert.equal(on.lookup("DEMO 26").total,0);
 assert.equal(on.lookup("DEMO 26/1").total,0);
 const limited=on.lookup("DAX",{limit:1});assert.equal(limited.total,2);assert.equal(limited.rows.length,1);
 const historical=pack.records[0].historical_names[0];assert.ok(historical);
 assert.ok(on.lookup(historical).rows.some(r=>r.match_types.includes("historical")));
 assert.ok(!off.lookup(historical).rows.some(r=>r.match_types.includes("historical")));
 const onlyCollection=buildPackIndex([{...pack,lookup_options:{collectionCodes:true}}],core);
 assert.equal(onlyCollection.lookup("DAX").total,0);assert.equal(onlyCollection.lookup("DEMO 26-1").total,2);
});
test("many-to-one and provider-only records retained without guessing canonical IDs",()=>{
 const raw=structuredClone(demo);
 raw.records[1].col_id=raw.records[0].col_id;raw.records[1].col_name=raw.records[0].col_name;
 raw.records[2].col_id=null;raw.records[2].col_name=null;
 const p=validateReferencePack(raw,source),idx=buildPackIndex([{...p,lookup_options:{speciesCodes:true}}],core);
 const r={rank:"species",accepted_name:p.records[0].col_name,col_id:p.records[0].col_id};
 assert.equal(idx.referencesFor(r).length,2);
 assert.ok(idx.referencesFor(r).every(v=>v.shared_col));
 assert.equal(idx.lookup(raw.records[2].record_id).rows[0].col_id,null);
 assert.equal(idx.lookup("DAX").total,2);
 assert.equal(packMetadata(p).coverage.unmapped,1);
 assert.equal(packMetadata(p).coverage.distinct_col,1);
 assert.equal(confirmedPackHit({ids:[4],uncertain:false},{4:{rank:"species",name:raw.records[2].name,col_id:null}},idx,p.pack_id),false);
});
function mockStorage(){const listeners=new Set(),values={};return {local:{async get(key){return Object.fromEntries((Array.isArray(key)?key:[key]).map(k=>[k,values[k]]));},async set(obj){Object.assign(values,obj);for(const fn of listeners)fn(Object.fromEntries(Object.keys(obj).map(k=>[k,{newValue:obj[k]}])),"local");}},
 onChanged:{addListener:fn=>listeners.add(fn),removeListener:fn=>listeners.delete(fn)}};}
test("native DOM lookup shows all code candidates without a global taxonomy scan or invented links",{skip:!JSDOM},async()=>{
 const html=readFileSync(new URL("../popup.html",import.meta.url),"utf8"),dom=new JSDOM(html),doc=dom.window.document;
 let change,loads=0;const packClient={start(fn){change=fn;return Promise.resolve();},dispose(){}};
 const c=createQuickLookup(doc.querySelector("#quick-lookup"),{storage:mockStorage(),packClient,load:async()=>{loads++;return createLookupIndex(source);}});
 try{
   await c.ready;change(buildPackIndex([enabled],core));
   const input=doc.querySelector("#lookup-input");input.value="DEMO 26-1";input.dispatchEvent(new dom.window.Event("input"));
   await wait(100);
   const list=doc.querySelector("#lookup-pack-results");
   assert.equal(list.querySelectorAll(".lookup-card").length,2);
   assert.match(list.textContent,/Multiple reference pack candidates/);
   assert.match(list.textContent,/Collection code/);assert.equal(loads,0);
   change(emptyPackIndex());await wait(100);
   assert.equal(list.hidden,true);
 }finally{c.dispose();dom.window.close();}
});
test("manager displays v2 counts and independent lookup switches, disabled if source column empty",{skip:!JSDOM},async()=>{
 const dom=new JSDOM("<main></main>"),root=dom.window.document.querySelector("main");
 const metadata=packMetadata({...pack,records:pack.records.map(r=>({...r,species_codes:[]}))},true);
 const store={available:true,list:async()=>[metadata],getMetadata:async()=>metadata,
  async setLookupOptions(_id,options){metadata.lookup_options=normalizePackLookup(options);}};
 const c=mountPackManager(root,{store,storage:mockStorage(),release:async()=>core,notify:async()=>{}});
 try{
  await c.ready;assert.match(root.textContent,/CoL-mapped records/);
  const options=root.querySelectorAll(".pack-code-options input");
  assert.equal(options.length,3);assert.equal(options[1].disabled,true);assert.equal(options[2].checked,false);
  options[2].checked=true;options[2].dispatchEvent(new dom.window.Event("change"));await wait(15);
  assert.equal(metadata.lookup_options.collectionCodes,true);
  assert.equal(metadata.lookup_options.historical,false);
 }finally{c.dispose();dom.window.close();}
});
test("shared mappings visibly flag multiple provider references and keep separate labels",{skip:!JSDOM},()=>{
 const raw=structuredClone(demo);raw.records[1].col_id=raw.records[0].col_id;raw.records[1].col_name=raw.records[0].col_name;
 const p=validateReferencePack(raw,source),idx=buildPackIndex([p],core);
 const dom=new JSDOM("<div></div>"),root=dom.window.document.querySelector("div"),r={rank:"species",name:p.records[0].col_name,col_id:p.records[0].col_id};
 assert.equal(appendPackReferences(root,r,idx),2);assert.match(root.textContent,/Multiple provider records share/);
 assert.equal(root.querySelectorAll("a.pack-shared-reference").length,2);dom.window.close();
});
