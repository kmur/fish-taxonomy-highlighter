import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createMatcher,summarize,csvFor} from "../taxonomy.mjs";
import {documentCsv} from "../document-export.mjs";
import {buildTaxonExternalLinks,renderTaxonExternalLinks} from "../taxon-external-links.mjs";
import {webPdfUrl,pdfOrigin,pdfViewerUrl} from "../pdf-navigation.mjs";
const matcher=createMatcher(JSON.parse(readFileSync(new URL("../data/fish.json",import.meta.url))));
const scan=(text,opts,context)=>matcher.scanBlocks([text],opts,context);
function confirmed(result){
 return result.results[0].filter(h=>!h.uncertain&&result.records[h.ids[0]].rank==="species").map(h=>result.records[h.ids[0]].name);
}
test("genus-led lists, parentheses and colon",()=>{
 for(const text of ["Aphyosemion australe, bivittatum and cognatum","Aphyosemion (australe, bivittatum, cognatum)","Aphyosemion: australe, bivittatum, cognatum"]){
   const r=scan(text);
   assert.deepEqual(confirmed(r),["Aphyosemion australe","Aphyosemion bivittatum","Aphyosemion cognatum"]);
   for(const h of r.results[0]) assert.equal(text.slice(h.start,h.end),h.written);
 }
});
test("historical genus context remains as written, not accepted genus of last synonym",()=>{
 const r=scan('Aphyosemion filamentosum, petersi and sjoestedti');
 assert.deepEqual(confirmed(r),["Fundulopanchax filamentosus","Nimbapanchax petersi","Fundulopanchax sjostedti"]);
 assert.equal(r.results[0][1].context_genus,"Aphyosemion");
 assert.equal(r.results[0][1].alias_status,"synonym");
 assert.ok(r.records[r.results[0][1].ids[0]].inat.endsWith("107037"));
});
test("quoted abbreviations and epithets use actual canonical reference IDs",()=>{
 const r=scan('The Genus Aphyosemion\n"A." petersi, “filamentosum”, \'australe\'');
 assert.deepEqual(confirmed(r),["Nimbapanchax petersi","Fundulopanchax filamentosus","Aphyosemion australe"]);
 const h=r.results[0].find(h=>h.written==='"A." petersi');
 assert.equal(h.quoted,true);assert.equal(h.context_genus,"Aphyosemion");
 assert.equal(r.records[h.ids[0]].inat,"https://www.inaturalist.org/taxa/107037");
 assert.ok(csvFor(summarize(r.results[0],r.records)).includes("https://www.inaturalist.org/taxa/107037"));
});
test("quote ignore removes quoted names and whole balanced passages; matching switch preserves explicit names",()=>{
 const text='Aphyosemion australe, "bivittatum" and A. cognatum. “Aphyosemion labarrei.”';
 const r=scan(text,{quotes:false});
 assert.deepEqual(confirmed(r),["Aphyosemion australe","Aphyosemion cognatum"]);
 assert.ok(r.results[0].every(h=>!h.quoted));
 assert.deepEqual(confirmed(scan('Aphyosemion australe, "bivittatum", cognatum.',{quotes:false})),["Aphyosemion australe","Aphyosemion cognatum"]);
 assert.deepEqual(confirmed(scan("Aphyosemion australe, bivittatum and A. cognatum",{context:false})),["Aphyosemion australe","Aphyosemion cognatum"]);
});
test("nested straight quotes in historical passages",()=>{
 const r=scan('The Genus Aphyosemion\n"In the literature Aphyosemion is called a "species"; "petersi" and "duboisii" are listed."');
 assert.ok(r.results[0].some(h=>h.written==='"petersi"'&&h.form==="context"));
 assert.ok(!scan('Aphyosemion. "petersi" and "duboisii".',{quotes:false}).results[0].some(h=>h.form==="context"));
});
test("heading context carried between pages and adjacent web list hints",()=>{
 const first=scan("The Genus Aphyosemion\nA lengthy historical discussion.",{sequence:true});
 const next=scan('Several pairs of "filamentosum" spawned.',{sequence:true},first.context);
 assert.deepEqual(confirmed(next),["Fundulopanchax filamentosus"]);
 const web=matcher.scanBlocks(["australe","bivittatum","cognatum"],{context:true}, {},[
  {previousText:"Aphyosemion:",listStart:true},{previousText:"Aphyosemion: australe",listStart:true},{headingText:"Genus Aphyosemion",listStart:true}]);
 assert.deepEqual(web.results.map(r=>web.records[r[0].ids[0]].name),["Aphyosemion australe","Aphyosemion bivittatum","Aphyosemion cognatum"]);
});
test("explicit new genus resets context; no unscoped bare names",()=>{
 const r=scan("Aphyosemion australe. Poecilia reticulata, wingei. These are fish and plants.");
 assert.deepEqual(confirmed(r),["Aphyosemion australe","Poecilia reticulata","Poecilia wingei"]);
 assert.deepEqual(confirmed(scan("australe, bivittatum and cognatum")),[]);
});
test("parenthetical synonyms, multi-letter abbreviations and uncertain qualifiers",()=>{
 assert.deepEqual(confirmed(scan("Roloffia (=Aphyosemion) geryi")),["Scriptaphyosemion geryi"]);
 assert.deepEqual(confirmed(scan("Aph. australe and Fp. gardneri")),["Aphyosemion australe","Fundulopanchax gardneri"]);
 const r=scan('The Genus Aphyosemion\nA. "calliurum" ahli. Aphyosemion sp. aff. australe');
 assert.equal(r.results[0].filter(h=>h.uncertain).length,2);
 assert.ok(r.results[0].some(h=>h.review_reason?.includes("three-part")));
});
test("all five actual links, including iNaturalist, render from canonical record even if cached links are empty",()=>{
 const r=scan("Nothobranchius attenboroughi");
 const record={...r.records[r.results[0][0].ids[0]],external_links:[]};
 const children=[];
 const container={ownerDocument:{createElement:()=>({setAttribute(key,value){this[key]=value;}})},append(a){children.push(a);}};
 renderTaxonExternalLinks(container,record);
 assert.deepEqual(children.map(a=>a["data-source-key"]),["col","gbif","fishbase","inat","iucn"]);
 assert.equal(children[3].href,"https://www.inaturalist.org/taxa/1313611");
 assert.equal(globalThis.fthBuildTaxonExternalLinks(record).find(x=>x.sourceKey==="inat").url,children[3].href);
 assert.equal(buildTaxonExternalLinks({...record,inat_taxon_id:null}).some(l=>l.sourceKey==="inat"),false);
});
test("PDF URL detection handles query and fragment but does not intercept arbitrary URLs",()=>{
 const url="https://example.org/Article.PDF?edition=2#page=3";
 assert.equal(webPdfUrl(url),url);
 assert.equal(pdfOrigin(url),"https://example.org/*");
 assert.equal(new URL(pdfViewerUrl("chrome-extension://id/pdf.html",url)).searchParams.get("url"),url);
 for(const bad of ["file:///tmp/a.pdf","https://example.org/file?name=article.pdf","https://user:pass@example.org/a.pdf","javascript:alert(1)"])assert.equal(webPdfUrl(bad),"");
});
test("abbreviation falls back to earlier compatible pageGenera when later same-initial genus lacks epithet",()=>{
 const cross=matcher.scanBlocks([
  "Earlier genus: Aphyosemion australe and Benitochromis batesii.",
  "Later same-initial genera without australe: Apistogramma borellii, Arapaima gigas.",
  "Caption: A. australe."
 ]);
 assert.equal(cross.results[2][0]?.written,"A. australe");
 assert.equal(cross.records[cross.results[2][0]?.ids[0]]?.name,"Aphyosemion australe");
 const winner=matcher.scanBlocks([
  "Aphyosemion australe and Amphiprion ocellaris.",
  "Later genus sharing initial: Austrofundulus limnaeus.",
  "Note: A. limnaeus."
 ]);
 assert.equal(winner.records[winner.results[2][0]?.ids[0]]?.name,"Austrofundulus limnaeus");
});
test("structured Boulenger-style catalogue lists: authorities, dot leaders, 1-species genera, ligatures, and prose safety",()=>{
 const cat=[
  "3. Isichthys, Gill ............ 59",
  "    1. henryi, Gill ............. 59",
  "4. Marcusenius, Gill .......... 60",
  "    1. nigripinnis, Blgr. ....... 63",
  "    2. pulverulentus, Blgr. ..... 63",
  "    4. kingsleyæ, Gthr. ......... 65",
  "    15. isidori, C. & V. ........ 75",
  "    25. wilverthi, Blgr. ........ 86",
  "5. Stomatorhinus, Blgr. ....... 87",
  "    1. puncticulatus, Blgr. ..... 88",
 ].join("\n");
 const r=scan(cat);
 const sp=r.results[0].filter(h=>!h.uncertain&&r.records[h.ids[0]]?.rank==="species");
 assert.deepEqual(sp.map(h=>r.records[h.ids[0]].name),[
  "Isichthys henryi",
  "Pollimyrus nigripinnis",
  "Pollimyrus pulverulentus",
  "Paramormyrops kingsleyae",
  "Pollimyrus isidori",
  "Cyphomyrus wilverthi",
  "Stomatorhinus puncticulatus",
 ]);
 for(const h of sp){
  assert.equal(h.form,"context");
  assert.equal(cat.slice(h.start,h.end),h.written);
 }
 assert.equal(sp[3].written,"kingsleyæ");
 assert.equal(sp[3].context_genus,"Marcusenius");

 // Prose anti-false-positive guard: ordinary prose numbered lists must not invent species.
 const prose=[
  "Marcusenius is a genus of elephantfish.",
  "1. rivers in Africa are long.",
  "Alestes lives in lakes.",
  "1. lateralis is mentioned here as a word in a sentence.",
 ].join("\n");
 assert.deepEqual(confirmed(scan(prose)),[]);

 // Webpage single-item blocks (lists/tables) with 25-item pinned heading and ligatures.
 const web=matcher.scanBlocks([
  "1. unitæniatus, Gthr.",
  "4. kingsleyæ, Gthr.",
 ],{context:true},{},[
  {headingText:"",previousText:"14. Nannæthiops, Gthr. ...... 254",listStart:true},
  {headingText:"4. Marcusenius, Gill",previousText:"4. Marcusenius, Gill\n1. nigripinnis, Blgr.\n2. pulverulentus, Blgr.",listStart:true},
 ]);
 assert.equal(web.records[web.results[0][0].ids[0]].name,"Nannaethiops unitaeniatus");
 assert.equal(web.records[web.results[1][0].ids[0]].name,"Paramormyrops kingsleyae");
});
test("historical OCR catalogue recovery: multi-prefix headings, OCR item punctuation, numbering-reset isolation, heading repair, and consensus recovery",()=>{
 // 1. Multi-prefix heading "| 10. Haplochromis (con.)" + numbering reset before garbled "11, ParatilapiasBuery" + OCR punctuation ("10,. afra", "21.-chilotes", "25.. granti").
 const p14Right=[
  "| 10. Haplochromis (con.). Page",
  "5. jeanneli, Pellegr. ........ 291",
  "6. angustifrons, Blgr. ...... 292",
  "16. moeruensis, Blgr. ........ 307",
  "11, ParatilapiasBuery 4:08 Soe 308",
  "1. polleni, Blkr. .......... 315",
  "2. cerasogaster, Blgr. ..... 316",
  "10,. afra, Gthr. ........... 325",
  "21.-chilotes, Blgr. ........ 338",
  "25.. granti, Blgr. ......... 342",
 ].join("\n");
 const r14=matcher.scanBlocks([p14Right],{context:true,pdfMode:"historical"});
 const haplo=r14.results[0].filter(h=>h.context_genus==="Haplochromis").map(h=>r14.records[h.ids[0]].name);
 assert.ok(haplo.includes("Haplochromis angustifrons"));
 assert.ok(haplo.includes("Thoracochromis moeruensis"));
 assert.ok(!haplo.some(n=>n.includes("polleni")),"Haplochromis must not swallow 1. polleni after numbering reset");
 const para=r14.results[0].filter(h=>h.context_genus==="Paratilapia");
 assert.ok(para.length>=4,"Expected Paratilapia heading repair across polleni, cerasogaster, afra, chilotes, granti");
 assert.ok(para.every(h=>h.uncertain),"Recovered species under garbled heading must be Review candidates");
 assert.ok(para.some(h=>r14.records[h.ids[0]].name==="Paratilapia polleni"));
 assert.ok(para.some(h=>h.written==="chilotes"));
 assert.ok(para.some(h=>h.written==="granti"));

 // 2. Page 13 consensus recovery under completely garbled "Melilapian cA. Smith" heading + OCR prefix "D0. brevis".
 const p13Left=[
  "Fam. 8. CIcHLIDs.",
  "Melilapian cA. Smith por wcuterive...% 138",
  "4. kafuensis, Blgr. .......... 153",
  "5. mossambica, Peters ........ 154",
  "7. natalensis, M. Web. ....... 157",
  "14. andersonii, Casteln. ..... 171",
  "15. heudeloti, A. Dum. ....... 173",
  "D0. brevis, Blgr. ............ 262",
 ].join("\n");
 const r13=matcher.scanBlocks([p13Left],{context:true,pdfMode:"historical"});
 const tila=r13.results[0].filter(h=>h.context_genus==="Tilapia");
 assert.ok(tila.length>=5);
 assert.ok(tila.every(h=>h.uncertain));
 assert.ok(tila.some(h=>r13.records[h.ids[0]].name==="Tramitichromis brevis"));
 assert.ok(tila.some(h=>r13.records[h.ids[0]].name==="Oreochromis mossambicus"));

 // 3. Single-species OCR heading repair: "9. Steatucranus, Blgr." -> Steatocranus gibbiceps.
 const p14Steat=matcher.scanBlocks(["9. Steatucranus, Blgr. ..... 283\n1. gibbiceps, Blgr. ........ 283"],{context:true,pdfMode:"historical"});
 const steat=p14Steat.results[0].find(h=>h.written==="gibbiceps");
 assert.ok(steat);
 assert.equal(steat.uncertain,true);
 assert.equal(p14Steat.records[steat.ids[0]].name,"Steatocranus gibbiceps");
});
test("provisional CoL species like Tellia apoda match directly with provisional metadata while ambiguous genus Tellia stays review",()=>{
 const r=matcher.scanBlocks(["111 Tellia apoda\nTellia"]);
 const telliaSp=r.results[0].find(h=>h.written==="Tellia apoda");
 assert.ok(telliaSp);
 assert.equal(telliaSp.uncertain,false);
 const rec=r.records[telliaSp.ids[0]];
 assert.equal(rec.name,"Tellia apoda");
 assert.equal(rec.provisional,true);

 const telliaGen=r.results[0].find(h=>h.written==="Tellia");
 assert.ok(telliaGen);
 assert.equal(telliaGen.uncertain,true);

 const bmDoc=JSON.parse(readFileSync(new URL("../data/basinmap-species.json",import.meta.url)));
 const csv=documentCsv([telliaSp],r.records,{title:"kfn.pdf",basinMapDoc:bmDoc});
 assert.match(csv,/"Provisional"/);
 assert.match(csv,/species=556ZN/);
});
