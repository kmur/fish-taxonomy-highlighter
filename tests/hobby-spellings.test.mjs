import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createMatcher} from "../taxonomy.mjs";
const matcher=createMatcher(JSON.parse(readFileSync(new URL("../data/fish.json",import.meta.url))));
const first=text=>{const r=matcher.scanBlocks([text]);const h=r.results[0].find(h=>h.ids.some(id=>r.records[id].rank==="species"));
  return h?{written:h.written,name:h.ids.map(id=>r.records[id].name).join("|"),review:h.uncertain}:null;};

// Lot titles from the BKA West London Killifish Auction on auction.fish.
test("long genus abbreviations, with or without a space",()=>{
  assert.deepEqual(first("Epiplat.fasciolatus'Malifou'GMC22/8 eggs"),{written:"Epiplat.fasciolatus",name:"Epiplatys fasciolatus",review:false});
  assert.deepEqual(first("Fundulop. mamfensis 'Bachuo Akagbe' 17"),{written:"Fundulop. mamfensis",name:"Fundulopanchax mamfensis",review:false});
  assert.equal(first("Aphyo. dargei 'Ndjoré Mfele' JVC 17/20").name.endsWith("dargei"),true);
});
test("hobby misspellings become review candidates for one species",()=>{
  const cases={"Nimbapanchax viridie MG 09-20":"Nimbapanchax viridis","Aphyosemion louessene RPC 78-33":"Aphyosemion louessense",
    "Fundulopanchax gresensis 'Takwai'":"Fundulopanchax gresensi","Simsonichythys Santanae Riberio Santana":"Simpsonichthys santanae",
    "Fundulopanchax nigerianus 'Makurdi'":"Fundulopanchax gardneri","Aphyosemion fellmani 'Ntoba'":"Aphyosemion fellmanni"};
  for(const [text,want] of Object.entries(cases)){const h=first(text);assert.ok(h,text);assert.equal(h.name,want,text);assert.equal(h.review,true,text+" stays for review");}
});
test("capitalised epithet of an existing species is accepted",()=>{
  assert.deepEqual(first("Geophagus Altifrons type (1Male)"),{written:"Geophagus Altifrons",name:"Geophagus altifrons",review:false});
  assert.equal(first("Microglanis Poecilus (3)").name,"Microglanis poecilus");
});
test("no guesses from ordinary capitalised prose or undescribed forms",()=>{
  for(const text of ["Aphyosemion sp. Cofe Ingolo Iwayi 10/18","The Fishes Formerly Known as Roloffia","Lake Mai Ndombe Expedition"])
    assert.equal(first(text),null,text);
});
