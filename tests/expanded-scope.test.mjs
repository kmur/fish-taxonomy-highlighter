import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createMatcher,normalizeFilter,isVisibleHit} from "../taxonomy.mjs";
const index=JSON.parse(readFileSync(new URL("../data/fish.json",import.meta.url)));
const m=createMatcher(index);
test("missing freshwater rays and lungfish match their exact CoL IDs, with refs and freshwater filter",()=>{
 const examples={"Potamotrygon motoro":"4M4R9","Potamotrygon leopoldi":"4M4R4","Fluvitrygon oxyrhynchus":"6JC8W","Protopterus annectens":"4N6R6","Protopterus dolloi":"4N6R8","Lepidosiren paradoxa":"6PBWM","Neoceratodus forsteri":"6S8FM"};
 const {results,records}=m.scanBlocks(Object.keys(examples));
 const filter=normalizeFilter({rank:"environment",code:"freshwater",mode:"only"});
 for(const [i,[name,id]] of Object.entries(Object.entries(examples))){
  const h=results[i].find(h=>h.written===name);assert.ok(h&&!h.uncertain,name);const r=records[h.ids[0]];
  assert.equal(r.col_id,id);assert.equal(r.gbif,"https://www.gbif.org/taxon/"+id);
  assert.ok(r.inat,name+" iNaturalist");assert.ok(r.lineage.some(a=>a.rank==="order"));
  assert.ok(isVisibleHit(h,filter,records),name+" freshwater");
 }
});
test("other living fish lineages covered and tetrapods excluded",()=>{
 const examples=["Latimeria chalumnae","Myxine glutinosa","Petromyzon marinus","Carcharhinus leucas","Hydrolagus colliei","Polypterus senegalus"];
 const {results,records}=m.scanBlocks([...examples,"Homo sapiens","Rana temporaria","Ambystoma mexicanum"]);
 for(let i=0;i<examples.length;i++)assert.ok(results[i].some(h=>!h.uncertain&&records[h.ids[0]].name===examples[i]),examples[i]);
 for(const hits of results.slice(examples.length))assert.ok(!hits.some(h=>!h.uncertain&&records[h.ids[0]].rank==="species"));
});

test("an accepted name that is also a synonym is matched, with a note of the other species",()=>{
 const {results,records}=m.scanBlocks(["Carcharodon carcharias","Chimaera monstrosa"]);
 for(const [i,name] of ["Carcharodon carcharias","Chimaera monstrosa"].entries()){
  assert.ok(results[i].some(h=>!h.uncertain&&h.ids.length===1&&records[h.ids[0]].accepted_name===name&&records[h.ids[0]].col_id));
 }
 assert.deepEqual(results[1][0].also_synonym_of,["Chimaera notafricana"]);
});
