import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {buildTaxonExternalLinks, renderTaxonExternalLinks, COL_XR_CHECKLIST} from "../taxon-external-links.mjs";
import {createMatcher, summarize, csvFor} from "../taxonomy.mjs";
import {resolveColId} from "../col-links.mjs";

const fish = {accepted_name: "Fundulopanchax gardneri", rank: "species", is_fish: true,
  col_id: "6J3B9", fb_spec_code: 12345};
const expected = [
  {label:"CoL", url:"https://www.catalogueoflife.org/data/taxon/6J3B9",sourceKey:"col"},
  {label:"GBIF", url:"https://www.gbif.org/taxon/6J3B9",sourceKey:"gbif"},
  {label:"FishBase",url:"https://www.fishbase.se/summary/12345",sourceKey:"fishbase"}
];
test("full match: accepted ID links, CoL first", () => {
  assert.deepEqual(buildTaxonExternalLinks(fish), expected);
});
test("historical synonym uses accepted taxon IDs, never synonym IDs", () => {
  assert.deepEqual(buildTaxonExternalLinks({status:"historical_superseded",
    accepted_name:"Aphyosemion gardneri",col_id:"WRONG",fb_spec_code:987,
    accepted_taxon:fish}), expected);
});
test("missing SpecCode uses accepted binomial", () => {
  assert.deepEqual(buildTaxonExternalLinks({...fish, fb_spec_code:null})[2],
    {label:"FishBase", url:"https://www.fishbase.ca/summary/Fundulopanchax-gardneri.html",sourceKey:"fishbase"});
});
test("genus-only excludes FishBase even with a code", () => {
  assert.deepEqual(buildTaxonExternalLinks({...fish, accepted_name:"Fundulopanchax",rank:"genus"}), expected.slice(0,2));
});
test("non-fish, qualified names and incomplete names do not get a FishBase fallback", () => {
  assert.deepEqual(buildTaxonExternalLinks({...fish,is_fish:false}), expected.slice(0,2));
  for (const name of ["Fundulopanchax", "Fundulopanchax sp", "Fundulopanchax cf. gardneri", "F. gardneri"]) {
    assert.deepEqual(buildTaxonExternalLinks({...fish,accepted_name:name,fb_spec_code:null}), expected.slice(0,2));
  }
});
test("no CoL ID: legacy numeric GBIF fallback; search fallback clearly labeled", () => {
  assert.deepEqual(buildTaxonExternalLinks({...fish,col_id:"",gbif_backbone_key:123}).map(x => x.url),
    ["https://www.gbif.org/species/123", "https://www.fishbase.se/summary/12345"]);
  assert.deepEqual(buildTaxonExternalLinks({accepted_name:"Fundulopanchax",rank:"genus",is_fish:true}), [{label:"GBIF search",url:"https://www.gbif.org/taxon/search?q=Fundulopanchax",sourceKey:"gbif"}]);
});
test("IDs are encoded in URLs", () => {
  assert.equal(buildTaxonExternalLinks({...fish,col_id:"A/B"})[0].url,"https://www.catalogueoflife.org/data/taxon/A%2FB");
});
test("shared rendering creates only valid links with accessible attributes", () => {
  const children = [];
  const container = {ownerDocument:{createElement: tag => ({tag,setAttribute(k,v){this[k]=v;}})},
    append(node){children.push(node);}};
  renderTaxonExternalLinks(container,{...fish, fb_spec_code:null});
  assert.equal(children.length,3);
  for (const link of children) {
    assert.equal(link.tag,"a");
    assert.equal(link.target,"_blank");
    assert.equal(link.rel,"noopener noreferrer");
    assert.match(link["aria-label"], /^View Fundulopanchax gardneri on /);
  }
  assert.match(children[0].className,/taxon-primary/);
});
test("matcher canonical resolution and historical status survive aliases", () => {
  const m=createMatcher({taxa:[{accepted_name:"Fundulopanchax",rank:"genus",parent_id:-1,flags:0,is_fish:true},
    {...fish,parent_id:0,flags:0}],aliases:[["Aphyosemion gardneri",1,"historical_superseded"]]});
  const {results,records}=m.scanBlocks(["Aphyosemion gardneri; Fundulopanchax gardneri"]);
  assert.equal(results[0].length,2);
  assert.equal(results[0][0].alias_status,"historical_superseded");
  assert.deepEqual(records[1].external_links,expected);
  assert.equal(summarize(results[0],records).species.length,1);
  assert.match(csvFor(summarize(results[0],records)),/FishBase SpecCode/);
});
test("bundled lexicon preserves known IDs and earlier matching behavior", () => {
  const index=JSON.parse(readFileSync(new URL("../data/fish.json",import.meta.url)));
  assert.equal(index.schema,3);
  assert.equal(index.scope.base_taxa,49415);
  assert.ok(index.taxa.length>49415);
  assert.ok(index.aliases.length>63747);
  const m=createMatcher(index);
  const {results,records}=m.scanBlocks(["Poecilia reticulata. Roloffia. Roloffia geryi. Morocco won a football game."]);
  const species=results[0].find(hit=>hit.written==="Poecilia reticulata");
  assert.equal(records[species.ids[0]].col_id,"4KSF6");
  assert.match(records[species.ids[0]].gbif,/taxon\/4KSF6$/);
  assert.equal(results[0].find(hit=>hit.written==="Roloffia").form,"former-genus");
  assert.equal(records[results[0].find(hit=>hit.written==="Roloffia geryi").ids[0]].name,"Scriptaphyosemion geryi");
  for(const row of index.taxa) {
    assert.ok(Object.hasOwn(row,"col_id") && Object.hasOwn(row,"fb_spec_code"));
  }
});
test("failed live lookup never invents a CoL URL; strict accepted match resolves", async () => {
  const storage={async get(){return {};}, async set(){}};
  const record={id:1,name:fish.accepted_name,rank:"species",lineage:[]};
  assert.equal(await resolveColId(record,storage,async()=>({ok:false})),null);
  assert.equal(await resolveColId(record,storage,async()=>({ok:true,json:async()=>({
    usage:{canonicalName:fish.accepted_name,rank:"SPECIES",status:"ACCEPTED",key:"6J3B9"},
    synonym:false,diagnostics:{matchType:"EXACT"},classification:[]})})), "6J3B9");
});
