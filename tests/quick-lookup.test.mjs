import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createLookupIndex,normalizeLookupName,spellingDistance,fuzzyLimit,selectionLookupText} from "../quick-lookup.mjs";
import {createMatcher} from "../taxonomy.mjs";
import {lookupMentions,createLookupContext} from "../lookup-context.mjs";
const data=JSON.parse(readFileSync(new URL("../data/fish.json",import.meta.url)));
const index=createLookupIndex(data);
const search=(q,options)=>index.search(q,options).rows;
test("lookup covers all expanded fish lineages; exact family/genus/order ranks precede species prefixes",()=>{
  for(const [query,rank] of [["Aphyosemion","genus"],["Nothobranchiidae","family"],["Cyprinodontiformes","order"],["Potamotrygon","genus"],["Protopterus annectens","species"]]){
    const r=search(query)[0];
    assert.equal(r.record.name,query);assert.equal(r.record.rank,rank);assert.equal(r.tier,1);
  }
  const ray=search("Potamotrygon motoro")[0].record;
  assert.equal(ray.col_id,"4M4R9");
  assert.equal(ray.external_links.find(l=>l.sourceKey==="gbif").url,"https://www.gbif.org/taxon/4M4R9");
  assert.ok(ray.external_links.some(l=>l.sourceKey==="inat"));
  assert.equal(index.stats.records,52389);
});
test("historical names and reviewed spellings keep provenance; epithet alone is not forced to a specific genus",()=>{
  const r=search("A. spurelli")[0];
  assert.equal(r.record.name,"Fundulopanchax walkeri");
  assert.equal(r.kind,"spelling_variant");assert.equal(r.known,"Aphyosemion spurrelli");
  assert.equal(r.historical,"Aphyosemion walkeri");
  assert.ok(search("spurelli").some(r=>r.record.name==="Enteromius ablabes"));
  assert.ok(search("spurelli").some(r=>r.record.name==="Fundulopanchax walkeri"));
  const exact=search("Aphyosemion multicolour")[0];
  assert.equal(exact.tier,2);assert.equal(exact.record.name,"Aphyosemion bitaeniatum");
  const roloffia=search("Roloffia");
  const genera=roloffia.filter(r=>r.record.rank==="genus"&&r.tier===2);
  assert.ok(genera.length>1);assert.ok(genera.every(r=>r.ambiguous));assert.ok(genera.some(r=>r.record.name==="Callopanchax"));
});
test("token prefix, multiword prefix and case-insensitive lookup, dedup and pagination",()=>{
  assert.ok(search("reticulata").some(r=>r.record.name==="Poecilia reticulata"));
  assert.equal(search("CORYDORAS aen")[0].record.name,"Corydoras aeneus");
  const a=index.search("Aphyosemion"),b=index.search("Aphyosemion",{offset:a.rows.length});
  assert.ok(a.limited);assert.ok(a.total>100);assert.equal(a.total,b.total);
  const ids=new Set(a.rows.map(r=>r.record.id));assert.ok(b.rows.every(r=>!ids.has(r.record.id)));
  assert.ok(a.rows.every(r=>r.record.lineage.length));
  assert.equal(search("ab").length,0);
});
test("diacritics and ligatures resolve without changing stored scientific names",()=>{
  assert.equal(normalizeLookupName("ÆŒß Ü Ö Ë",true),"aeoess ue oe e");
  for(const q of ["joergenscheeli","jorgenscheeli","jörgenscheeli"]){
    assert.equal(search(q)[0].record.name,"Aphyosemion joergenscheeli");
    assert.equal(search(q)[0].tier,5);
  }
  assert.ok(search("bitæniatum")[0].normalized);
  assert.equal(search("bitæniatum")[0].record.name,"Aphyosemion bitaeniatum");
});
test("Latin endings and restricted transposition fuzzy suggestions never masquerade as documented names",()=>{
  const r=search("Fundulopanchax walkerii")[0];
  assert.equal(r.tier,6);assert.equal(r.record.name,"Fundulopanchax walkeri");
  const f=search("micorpanchax");
  assert.equal(f[0].record.name,"Micropanchax");assert.equal(f[0].tier,7);assert.equal(f[0].distance,1);
  assert.equal(f.length,24);
  assert.equal(fuzzyLimit("abcd"),0);assert.equal(fuzzyLimit("abcde"),1);assert.equal(fuzzyLimit("abcdefg"),1);assert.equal(fuzzyLimit("abcdefgh"),2);
  assert.equal(spellingDistance("micorpanchax","micropanchax",2),1);
  assert.equal(spellingDistance("xicropanchax","micropanchax",2),3);
  assert.ok(spellingDistance("abcd","wxzy",1)>1);
  assert.equal(search("zzzz").length,0);
});
test("independent rank, habitat, threatened filters and higher-rank browsing",()=>{
  for(const r of search("Potamotrygon",{filters:{rank:"species",habitat:"freshwater"}})){
    assert.equal(r.record.rank,"species");assert.ok(r.record.environment&1);
  }
  assert.ok(search("Potamotrygon",{filters:{habitat:"freshwater",threatened:true}}).every(r=>["VU","EN","CR"].includes(r.record.iucn_category)));
  const family=search("Nothobranchiidae")[0].record;
  const result=index.search("",{group:family.id});
  assert.ok(result.total>100);
  assert.ok(result.rows.every(r=>r.record.rank==="species"&&r.record.lineage.some(a=>a.id===family.id)));
});
test("page mentions boost only equal tiers, include higher-rank counts and respect visibility",()=>{
  const matcher=createMatcher(data);
  const {records,results}=matcher.scanBlocks(["Aphyosemion australe. Aphyosemion australe. Potamotrygon motoro."]);
  const hits=results[0].map((h,i)=>({...h,key:String(i)}));
  const snapshot={records,hits};
  const mentions=lookupMentions(snapshot);
  const r=search("Aphyosemion",{mentions});
  assert.equal(r[0].record.name,"Aphyosemion");
  assert.equal(r[1].record.name,"Aphyosemion australe");
  assert.equal(mentions.get(r[0].record.id).count,2);
  assert.equal(mentions.get(r[1].record.id).keys.length,2);
  const family=r[1].record.lineage.find(a=>a.rank==="family");
  const only=lookupMentions(snapshot,{...family,mode:"only"});
  const ray=search("Potamotrygon motoro")[0].record;
  assert.equal(only.get(ray.id).hidden,1);assert.equal(only.get(ray.id).keys.length,0);
  const conflict=lookupMentions({records,hits:[{ids:[r[1].record.id],uncertain:true,key:"x"}]});
  assert.equal(conflict.size,0);
});
test("selection is short and single-line; webpage and PDF jump adapters target only the requested tab",async()=>{
  assert.equal(selectionLookupText("  A. spurelli  "),"A. spurelli");
  assert.equal(selectionLookupText("Aphyosemion\nspurelli"),"");
  assert.equal(selectionLookupText("x".repeat(61)),"");
  const calls=[];
  const api={runtime:{getURL:p=>"chrome-extension://test/"+p,sendMessage:async m=>{calls.push(m);return m.command==="selection"?{text:"Potamotrygon motoro"}:{ok:true};}},
    tabs:{sendMessage:async(id,m)=>{calls.push([id,m]);return{ok:true};}},
    scripting:{executeScript:async args=>{calls.push(args.target);return[{result:"A. spurelli"}];}}};
  const web=createLookupContext({id:3,url:"https://example.org/article"},api);
  assert.equal(await web.selection(),"A. spurelli");await web.jump(5,"web-1");
  assert.deepEqual(calls[1],[3,{type:"lookup-jump",id:5,key:"web-1"}]);
  const pdf=createLookupContext({id:7,url:"chrome-extension://test/pdf.html?url=foo"},api);
  assert.equal(await pdf.selection(),"Potamotrygon motoro");await pdf.jump(6,"1-40");
  assert.deepEqual(calls.at(-1),{type:"lookup-pdf-context",tabId:7,command:"jump",id:6,key:"1-40"});
  const native=createLookupContext({id:8,url:"chrome://settings"},api);
  assert.equal(await native.selection(),"");
});
test("PDF lookup handler isolates tabs and refuses hidden or stale occurrences",async()=>{
  const {createPdfLookupHandler}=await import("../lookup-context.mjs");
  const matcher=createMatcher(data),{records,results}=matcher.scanBlocks(["Potamotrygon motoro"]);
  const hit={...results[0][0],key:"2-10",page:2},id=hit.ids[0];
  const jumps=[];let filter=null;
  const handler=createPdfLookupHandler({tabId:7,extensionId:"test",getSnapshot:()=>({hits:[hit],records}),getFilter:()=>filter,
    selection:()=>"Potamotrygon motoro",focus:(id,key)=>jumps.push({id,key})});
  const send=(command,fields={})=>{let response;handler({type:"lookup-pdf-context",tabId:7,command,...fields},{id:"test"},r=>response=r);return response;};
  assert.equal(send("snapshot",{tabId:3}),undefined);
  assert.equal(send("snapshot").hits[0].page,2);
  assert.equal(send("selection").text,"Potamotrygon motoro");
  assert.deepEqual(send("jump",{id,key:"2-10"}),{ok:true});
  assert.equal(jumps.length,1);
  assert.ok(send("jump",{id,key:"stale"}).error);
  filter={rank:"environment",code:"marine",mode:"only"};
  assert.ok(send("jump",{id,key:"2-10"}).error);
});
test("Chrom. volcanum lookup uses the explicitly reviewed historical combination",()=>{
 const r=search("Chrom. volcanum")[0];
 assert.equal(r.record.name,"Aphyosemion volcanum");
 assert.equal(r.record.col_id,"FLDX");
 assert.equal(r.kind,"reader_verified_combination");
});
