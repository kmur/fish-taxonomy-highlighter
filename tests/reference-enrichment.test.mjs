import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createMatcher, normalizeFilter, matchesFilter, isVisibleHit, isEmphasized, csvFor, summarize} from "../taxonomy.mjs";
import {createLookupIndex} from "../quick-lookup.mjs";
import {buildTaxonExternalLinks} from "../taxon-external-links.mjs";
import {ENV_BITS, environmentText, effectiveEnvironment} from "../reference-filters.mjs";

test("secondary links use actual numeric identifiers, not CoL keys", () => {
  const taxon = {accepted_name:"Nothobranchius attenboroughi",rank:"species",is_fish:true,col_id:"D55JB",
    fishbase_name:1,fishbase_checked:true,inat_taxon_id:1313611,iucn_taxon_id:175184840,iucn_assessment_id:175184849};
  const links = Object.fromEntries(buildTaxonExternalLinks(taxon).map(link=>[link.sourceKey,link.url]));
  assert.equal(links.col,"https://www.catalogueoflife.org/data/taxon/D55JB");
  assert.equal(links.inat,"https://www.inaturalist.org/taxa/1313611");
  assert.equal(links.iucn,"https://www.iucnredlist.org/species/175184840/175184849");
  assert.equal(links.fishbase,"https://www.fishbase.ca/summary/Nothobranchius-attenboroughi.html");
  assert.ok(!buildTaxonExternalLinks({...taxon,iucn_assessment_id:null}).some(l=>l.sourceKey==="iucn"));
  assert.ok(!buildTaxonExternalLinks({...taxon,fishbase_name:null}).some(l=>l.sourceKey==="fishbase"));
  assert.ok(buildTaxonExternalLinks({...taxon,fishbase_name:"Aphyosemion gardneri"}).some(l=>l.url.endsWith("Aphyosemion-gardneri.html")));
});
test("environment bit flags and conservation filtering are conservative",()=>{
  const records={1:{rank:"species",iucn_category:"VU",environment:3},2:{rank:"species",iucn_category:"LC",environment:4},3:{rank:"genus"},4:{rank:"species"}};
  const hit={ids:[1],uncertain:false};
  const threatened=normalizeFilter({rank:"iucn",code:"threatened",mode:"only"});
  assert.equal(threatened.name,"Threatened (VU / EN / CR)");
  assert.ok(isVisibleHit(hit,threatened,records));
  assert.ok(!isVisibleHit({ids:[2]},threatened,records));
  assert.ok(!isVisibleHit({ids:[1,2],uncertain:true},threatened,records));
  assert.ok(!isVisibleHit({ids:[3]},threatened,records));
  const freshwater=normalizeFilter({rank:"environment",code:"freshwater",mode:"emphasize"});
  assert.ok(isEmphasized(hit,freshwater,null,records));
  assert.equal(environmentText(3),"Freshwater / Brackish");
  assert.ok(matchesFilter({ids:[4]},normalizeFilter({rank:"iucn",code:"missing",mode:"only"}),records));
  assert.equal(normalizeFilter({rank:"iucn",code:"garbage",mode:"only"}),null);
});
test("bundled data produces reference links, conservation and CSV offline",()=>{
  const d=JSON.parse(readFileSync(new URL("../data/fish.json",import.meta.url)));
  const m=createMatcher(d);
  const {results,records}=m.scanBlocks(["Nothobranchius attenboroughi. Anguilla anguilla. Aphyosemion australe."]);
  const [a,b,c]=results[0].map(hit=>records[hit.ids[0]]);
  assert.equal(a.col_id,"D55JB");
  assert.equal(a.environment,1);
  assert.equal(a.inat_taxon_id,1313611);
  assert.equal(a.iucn_category,"VU");
  assert.equal(b.iucn_category,"CR");
  assert.equal(c.iucn_category,"LC");
  assert.ok(a.fishbase.includes("Nothobranchius-attenboroughi.html") || a.fb_spec_code);
  assert.ok(a.iucn.includes("/175184840/175184849"));
  assert.ok(m.groupOptions("iucn").some(option=>option.code==="threatened"));
  assert.ok(m.groupOptions("environment").some(option=>option.code==="freshwater"));
  const csv=csvFor(summarize(results[0],records));
  assert.match(csv,/IUCN category/);
  assert.match(csv,/2026-1/);
  assert.match(csv,/iNaturalist ID/);
});
test("all Fundulus species are categorized as freshwater across matcher, filters, and quick lookup",()=>{
  const d=JSON.parse(readFileSync(new URL("../data/fish.json",import.meta.url)));
  const m=createMatcher(d);
  const {results,records}=m.scanBlocks(["Fundulus majalis. Fundulus similis. Fundulus jenkinsi. Fundulus luciae. Fundulus capensis."]);
  const fwFilter=normalizeFilter({rank:"environment",code:"freshwater",mode:"only"});
  assert.equal(results[0].length,5);
  for(const hit of results[0]){
    const rec=records[hit.ids[0]];
    assert.ok(rec.environment & ENV_BITS.freshwater, `Expected freshwater bit on ${rec.name}`);
    assert.match(rec.environment_text,/\bFreshwater\b/,`Expected Freshwater label on ${rec.name}`);
    assert.ok(matchesFilter(hit,fwFilter,records),`Expected ${rec.name} to match freshwater filter`);
  }
  const fundulusSpecies=d.taxa.filter(row=>row.rank==="species"&&row.accepted_name.startsWith("Fundulus "));
  assert.ok(fundulusSpecies.length>=40);
  const allScan=m.scanBlocks([fundulusSpecies.map(row=>row.accepted_name).join(". ")+"."]);
  assert.equal(allScan.results[0].length,fundulusSpecies.length);
  for(const hit of allScan.results[0]){
    const rec=allScan.records[hit.ids[0]];
    assert.ok(rec.environment & ENV_BITS.freshwater, `Expected freshwater bit for ${rec.name}`);
    assert.match(rec.environment_text,/\bFreshwater\b/,`Expected Freshwater label for ${rec.name}`);
  }
  assert.equal(effectiveEnvironment({rank:"species",accepted_name:"Fundulus capensis",environment:null}),1);
  const lookup=createLookupIndex(d);
  const majalis=lookup.search("Fundulus majalis",{filters:{rank:"species",habitat:"freshwater"}}).rows;
  assert.ok(majalis.some(r=>r.record.name==="Fundulus majalis"));
  assert.ok(majalis[0].record.environment & ENV_BITS.freshwater);
  assert.match(majalis[0].record.environment_text,/\bFreshwater\b/);
  const similis=lookup.search("Fundulus similis",{filters:{rank:"species",habitat:"freshwater"}}).rows;
  assert.ok(similis.some(r=>r.record.name==="Fundulus similis"));
  assert.ok(similis[0].record.environment & ENV_BITS.freshwater);
});
