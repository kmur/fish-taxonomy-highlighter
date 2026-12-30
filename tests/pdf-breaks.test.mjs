import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createMatcher} from "../taxonomy.mjs";
import {matchExplanation} from "../document-export.mjs";
import {pdfMatchRequest,mergePdfMatch} from "../pdf-scan.mjs";
const source=JSON.parse(readFileSync(new URL("../data/fish.json",import.meta.url)));
const matcher=createMatcher(source);
const page=(...texts)=>{let offset=0;const blocks=texts.map(text=>{const b={text,hyphens:[],offset};offset+=text.length+2;return b;});
  return {text:texts.join("\n\n"),blocks,layout:texts.length>1?"columns":"single"};};
function read(...pages){
  let context={};
  return pages.map(p=>{
    const q=pdfMatchRequest(p,{context:true,quotes:true},context);
    const r=mergePdfMatch(p,structuredClone(matcher.scanBlocks(q.blocks,q.options,q.context,[],q.pdfHyphens)));
    context=r.context;
    return r.hits.map(h=>({name:r.records[h.ids[0]].name,rank:r.records[h.ids[0]].rank,at:p.text.slice(h.start,h.end),across:Boolean(h.across_break),written:h.written,uncertain:h.uncertain}));
  });
}
const across=hits=>hits.filter(h=>h.across).map(h=>[h.name,h.at,h.written]);

test("a name split between two pages is found past the running head",()=>{
  for(const [end,start,at] of [["Ossancora punctata, Oxy-","doras niger, Pterodoras granulosus","doras niger"],
    ["Ossancora punctata, Oxydoras","niger, Pterodoras granulosus","niger"],["Ossancora punctata, Oxydoras ni-","ger, Pterodoras granulosus","ger"]]){
    const [,second]=read(page("Text of the page\n"+end),page("Hélio Beltrão et al. / ZooKeys 881 (2019) 62\n"+start));
    assert.deepEqual(across(second).map(x=>x.slice(0,2)),[["Oxydoras niger",at]]);
    assert.ok(second.some(h=>h.name==="Pterodoras granulosus"));
  }
});
test("a footer after the split name, an abbreviated genus, and columns",()=>{
  const [,second]=read(page("Notes on Oxydoras kneri and O.\n\n61"),page("62\nniger from the Rio Negro"));
  assert.deepEqual(second.map(h=>[h.name,h.at,h.uncertain]),[["Oxydoras niger","niger",false]]);
  assert.deepEqual(across(read(page("Among them was Oxydoras","niger from the Rio Negro"))[0]).map(x=>x[0]),["Oxydoras niger"]);
  assert.deepEqual(across(read(page("Left column","Right column ends with Oxydoras"),page("niger from the Rio Negro","Right column"))[1]).map(x=>x[0]),["Oxydoras niger"]);
});
test("nothing is guessed across a break",()=>{
  for(const [end,start] of [["the genus Oxydoras","is found in rivers"],["Oxydoras.","niger seeds were planted"],["by Smith O.","niger from the Rio Negro"],["in the forest","niger from the Rio Negro"]])
    assert.deepEqual(across(read(page(end),page(start))[1]),[],end+" / "+start);
});
test("web text is never joined across blocks",()=>{
  const r=matcher.scanBlocks(["Among them was Oxydoras","Some text\nniger from the Rio Negro"],{context:true,quotes:true});
  assert.ok(r.results.flat().every(h=>!h.across_break));
  assert.equal(r.context.tails,undefined);
});

test("an accepted name that is also listed as a synonym is not left for review",()=>{
  for(const name of ["Leporinus desmotes","Pimelodus maculatus","Trichopodus trichopterus","Marcusenius macrolepidotus"]){
    const r=matcher.scanBlocks([name+" was collected."]),hit=r.results[0][0];
    assert.equal(hit.uncertain,false,name);assert.equal(hit.form,"accepted");
    assert.deepEqual(hit.ids.map(id=>r.records[id].name),[name]);
  }
  const {results}=matcher.scanBlocks(["Nothobranchius eggersi from Tanzania","Oxydoras niger"]);
  assert.deepEqual(results[0][0].also_synonym_of,["Nothobranchius nikiforovi"]);
  assert.match(matchExplanation(results[0][0],{}),/Also listed as a synonym of Nothobranchius nikiforovi/);
  assert.equal(results[1][0].also_synonym_of,undefined);
});
test("names with two accepted records, and synonyms of several species, stay for review",()=>{
  const shared=new Map();
  const accepted=new Set(source.taxa.map(t=>t.accepted_name));
  for(const [name,id] of source.aliases)if(name.split(" ").length===2&&!accepted.has(name)&&source.taxa[id].rank==="species")(shared.get(name)||shared.set(name,new Set()).get(name)).add(id);
  const several=[...shared].find(([,ids])=>ids.size===2)[0];
  for(const name of ["Salmo trutta",several])assert.equal(matcher.scanBlocks([name+" was collected."]).results[0][0].uncertain,true,name);
});
