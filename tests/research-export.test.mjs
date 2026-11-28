import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createMatcher,normalizeFilter,isVisibleHit} from "../taxonomy.mjs";
import {buildTaxonExternalLinks} from "../taxon-external-links.mjs";
import "../research-export.js";
const exporter=globalThis.fthResearchExport;
const matcher=createMatcher(JSON.parse(readFileSync(new URL("../data/fish.json",import.meta.url))));
test("GBIF uses actual XR taxon pages for the two reported examples",()=>{
 const {results,records}=matcher.scanBlocks(["Aphyosemion australe and Aphyosemion bivittatum"]);
 const [a,b]=results[0].map(h=>records[h.ids[0]]);
 assert.equal(a.gbif,"https://www.gbif.org/taxon/FL4M");
 assert.equal(b.gbif,"https://www.gbif.org/taxon/FL59");
 assert.equal(buildTaxonExternalLinks({accepted_name:"Example fish",is_fish:true,rank:"species"}).find(l=>l.sourceKey==="gbif").label,"GBIF search");
});
test("reviewed spelling variants resolve through verified synonyms, including historical walkeri",()=>{
 const {results,records}=matcher.scanBlocks(["Aphyosemion. A. spurelli and A. multicolour."]);
 const [walker,multi]=results[0].slice(1);
 assert.equal(records[walker.ids[0]].name,"Fundulopanchax walkeri");
 assert.equal(walker.spelling_variant,"Aphyosemion spurrelli");
 assert.equal(walker.historical_combination,"Aphyosemion walkeri");
 assert.equal(walker.alias_status,"spelling_variant");
 assert.equal(walker.uncertain,false);
 assert.equal(records[multi.ids[0]].name,"Aphyosemion bitaeniatum");
 assert.equal(multi.spelling_variant,"Aphyosemion multicolor");
 const lowercase=matcher.scanBlocks(["Aphyosemion. a. spurelli."]);
 assert.ok(lowercase.results[0].some(h=>h.written==="a. spurelli"&&!h.uncertain&&lowercase.records[h.ids[0]].name==="Fundulopanchax walkeri"));
 assert.equal(matcher.scanBlocks(["a. spurelli."]).results[0].length,0);
 // Unreviewed repeated-letter variants are candidates, never a confirmed guess.
 const unknown=matcher.scanBlocks(["Aphyosemion. A. spurrrelli."]);
 assert.ok(unknown.results[0].some(h=>h.uncertain&&h.review_reason?.includes("spelling variant")));
});
test("research table has canonical links, spelling notes, original names and optional references",()=>{
 const {results,records}=matcher.scanBlocks(["Aphyosemion. A. spurelli. A. multicolour. A. walkeri."]);
 const payload=exporter.table(results[0],records,{references:true});
 assert.equal(payload.count,2);
 assert.match(payload.markdown,/\| Name as written \| Accepted species/);
 assert.match(payload.markdown,/A\. spurelli/);
 assert.match(payload.markdown,/Also known as Aphyosemion walkeri/);
 assert.match(payload.html,/gbif\.org\/taxon\/6JRSY/);
 assert.ok(!payload.html.includes("data-"));
 assert.match(payload.html,/<table><thead>/);
 assert.match(payload.csv,/Taxonomy source/);
 const accepted=exporter.table(results[0],records,{names:"accepted",references:false,deduplicate:false,classification:false,environment:false,conservation:false});
 assert.equal(accepted.count,3);
 assert.ok(!accepted.html.includes("A. spurelli"));
 assert.ok(!accepted.html.includes("GBIF"));
 assert.ok(!accepted.markdown.includes("| Family |"));
});
test("filter is applied to generated table without exporting unresolved review",()=>{
 const {results,records}=matcher.scanBlocks(["Aphyosemion australe and Anguilla anguilla. Aphyosemion sp. cf. australe"]);
 const filter=normalizeFilter({rank:"iucn",code:"threatened",mode:"only"});
 const hits=results[0].filter(h=>isVisibleHit(h,filter,records));
 const out=exporter.table(hits,records,{references:true});
 assert.equal(out.count,1);assert.match(out.html,/Anguilla anguilla/);assert.ok(!out.html.includes("Aphyosemion australe"));
});
test("export URL and text escaping rejects active URLs and spreadsheet expressions",()=>{
 assert.equal(exporter.safeUrl("javascript:alert(1)","https://example.org"),"");
 assert.equal(exporter.safeUrl("chrome-extension://id/popup.html"),"");
 assert.equal(exporter.safeUrl("/paper","https://example.org/path"),"https://example.org/paper");
 const fake={1:{id:1,rank:"species",accepted_name:"Test <fish>",is_fish:true,col_id:"TEST1",lineage:[]}};
 const out=exporter.table([{ids:[1],written:"=formula|<img>",uncertain:false}],fake,{});
 assert.match(out.html,/&lt;img&gt;/);assert.ok(!out.html.includes("<img>"));
 assert.match(out.markdown,/\\\|/);
 assert.match(out.csv,/"'=formula/);
});
