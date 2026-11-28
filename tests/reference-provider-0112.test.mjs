import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import {createMatcher} from "../taxonomy.mjs";
import {buildPackIndex,emptyPackIndex,validateReferencePack} from "../pack-schema.mjs";
import {referencePresentation,renderTaxonExternalLinks} from "../taxon-external-links.mjs";
import {documentCsv} from "../document-export.mjs";
import {linkedNamePayload} from "../lookup-ui.mjs";
import {buildResearchPdf} from "../pdf-research-export.mjs";
import {createPackClient,PRIMARY_PROVIDER} from "../reference-packs.mjs";
import {researchExport} from "../export-ui.mjs";

const read=p=>JSON.parse(readFileSync(new URL("../"+p,import.meta.url)));
const source=read("data/fish.json"),matcher=createMatcher(source),release={release:source.release,dataset:String(source.dataset)};
const raw=read("data/reference-pack-demo.json");
// Synthetic provider, not AKA data. Distinct profile URLs for testing routing.
raw.reference_origin="https://reference-demo.org";
raw.records=raw.records.map((r,i)=>({...r,url:"https://reference-demo.org/fish/"+(i+1)}));
const pack=validateReferencePack(raw,source);
const first=pack.records[0],scan=matcher.scanBlocks([first.col_name]);
const hit=scan.results[0][0],record=scan.records[hit.ids[0]],col=record.col;
const preferred=buildPackIndex([pack],release,pack.pack_id);
const decorated=preferred.decorate(record);
const JSDOM=process.env.FTH_TEST_DOM_MODULE?(await import(process.env.FTH_TEST_DOM_MODULE)).JSDOM:null;

test("explicit primary selection, canonical identity and order, fallback on removal and other taxa",()=>{
  const base=buildPackIndex([pack],release);
  assert.equal(referencePresentation(base.decorate(record)).primary.url,col);
  const p=referencePresentation(decorated);
  assert.equal(p.primary.url,first.url);assert.equal(p.links[0].sourceKey,p.primary.sourceKey);
  assert.equal(p.links[1].sourceKey,"col");
  assert.equal(decorated.col_id,record.col_id);assert.equal(decorated.col,col);assert.equal(record.pack_references,undefined);
  assert.equal(referencePresentation(decorated,"col").primary.url,col);
  assert.equal(referencePresentation(decorated,"pack:missing").primary.url,col);
  assert.equal(referencePresentation(emptyPackIndex().decorate(decorated)).primary.url,col);
  const unrelated=matcher.scanBlocks(["Potamotrygon motoro"]);
  const r=unrelated.records[unrelated.results[0][0].ids[0]];
  assert.equal(referencePresentation(preferred.decorate(r)).primary.url,r.col);
});
test("ambiguous, provisional and unverifiable pack URLs never replace CoL",()=>{
  const shared=structuredClone(pack);
  shared.records[1].col_id=first.col_id;shared.records[1].col_name=first.col_name;
  const index=buildPackIndex([shared],release,pack.pack_id),p=referencePresentation(index.decorate(record),"preferred",[{written:"Unknown historical name"}]);
  assert.equal(p.primary.url,col);assert.equal(p.links.filter(l=>l.isPack).length,2);
  assert.equal(referencePresentation({...decorated,provisional:true}).primary.url,col);
  assert.equal(referencePresentation({...decorated,pack_references:[{...decorated.pack_references[0],url:"https://other-origin.org/fish"}]}).primary.url,col);
});
test("copy linked name and CSV preserve preferred URL and canonical CoL separately",()=>{
  assert.match(linkedNamePayload(decorated).html,/https:\/\/reference-demo.org\/fish\/1/);
  const records={...scan.records,[record.id]:decorated};
  const csv=documentCsv([hit],records,{packIndex:preferred});
  assert.match(csv,/"Primary reference provider","Primary reference URL","Reference pack IDs"/);
  assert.ok(csv.includes(col));assert.ok(csv.includes(first.url));
  const table=researchExport.table([hit],records,{references:true});
  assert.ok(table.html.includes('<a href="'+first.url+'"><em>'));
  assert.ok(table.html.includes(col));
});
test("enabled packs and preference change clear stale links before loading",async()=>{
  let listener;let pref="col",enabled=true;
  const storage={local:{get:async()=>({[PRIMARY_PROVIDER]:pref})},onChanged:{addListener(fn){listener=fn;},removeListener(){}}};
  const store={available:true,list:async()=>[{enabled}],active:async()=>enabled?[pack]:[]};
  const client=createPackClient({store,storage,release:async()=>release});
  const seen=[];await client.start(index=>seen.push(referencePresentation(index.decorate(record)).primary.url));
  assert.equal(seen.at(-1),col);
  pref=pack.pack_id;listener({[PRIMARY_PROVIDER]:{newValue:pref}},"local");
  await new Promise(r=>setTimeout(r,0));assert.equal(seen.at(-1),first.url);
  enabled=false;listener({referencePackRevision:{newValue:"changed"}},"local");
  assert.equal(seen.at(-1),col);await new Promise(r=>setTimeout(r,0));
  assert.equal(seen.at(-1),col);client.dispose();
});
test("rendered sidebar and hover link set put preferred provider first",{skip:!JSDOM},()=>{
  const dom=new JSDOM('<div></div>',{runScripts:"outside-only"}),doc=dom.window.document,root=doc.querySelector("div");
  renderTaxonExternalLinks(root,decorated);
  assert.equal(root.querySelector("a").href,first.url);
  assert.equal(root.querySelectorAll("a")[1].href,col);
  for(const file of ["reference-links.js","preview.js"])dom.window.eval(readFileSync(new URL("../"+file,import.meta.url),"utf8"));
  const badge=doc.createElement("a");dom.window.wireFishTaxonomyPrimary(badge,decorated);
  assert.equal(badge.href,first.url);
  dom.window.updateFishTaxonomyPrimary(badge,emptyPackIndex().decorate(decorated));assert.equal(badge.href,col);
  dom.window.close();
});
test("downloaded PDF has a native URI to the selected provider with explicit CoL export override",async()=>{
  const P=createRequire(import.meta.url)("../vendor/pdf-lib/pdf-lib.min.js"),pdf=await P.PDFDocument.create(),page=pdf.addPage([400,600]),bytes=await pdf.save();
  const viewport={width:400,height:600,convertToPdfPoint:(x,y)=>[x,600-y],transform:[1,0,0,-1,0,600],scale:1};
  const entries=[{number:1,viewport,matches:[{hit:{...hit,page:1},rects:[{x:40,y:100,width:120,height:15}]}]}];
  const records={...scan.records,[record.id]:decorated};
  for(const [mode,url] of [["preferred",first.url],["col",col],["pack:missing",col]]){
    const result=await buildResearchPdf(P,bytes,entries,records,{primaryProvider:mode});
    assert.equal(result.added,1);
    const output=await P.PDFDocument.load(result.bytes),annots=output.getPage(0).node.Annots();
    const annot=output.context.lookup(annots.get(0),P.PDFDict),action=annot.lookup(P.PDFName.of("A"),P.PDFDict);
    assert.equal(action.lookup(P.PDFName.of("URI")).decodeText(),url);
  }
});

const sharedAKA=validateReferencePack({
  ...raw,schema_version:2,pack_id:"aka-kmi-local-review",reference_origin:"https://aka.org",title:"Synthetic AKA display test",
  record_count:3,records:[
    {record_id:"TEST-A",col_id:"FL4M",col_name:"Aphyosemion australe",name:"Aphyosemion australe",url:"https://aka.org/aka-species/example-a/",historical_names:["Fundulus australis","Panchax australis"],species_codes:[],collection_codes:[]},
    {record_id:"TEST-B",col_id:"FL4M",col_name:"Aphyosemion australe",name:"Aphyosemion polychromum",url:"https://aka.org/aka-species/example-b/",historical_names:["Panchax australis"],species_codes:[],collection_codes:[]},
    {record_id:"TEST-C",col_id:"47SNR",col_name:"Nothobranchius rachovii",name:"Nothobranchius rachovii",url:"https://aka.org/aka-species/example-c/",historical_names:[],species_codes:[],collection_codes:[]}
  ]},source);
const akaIndex=buildPackIndex([sharedAKA],release,sharedAKA.pack_id);
const mapped=akaIndex.decorate(record),akaA=sharedAKA.records[0].url,akaB=sharedAKA.records[1].url;
const evidence=(written,extra={})=>[{written,...extra}];

test("0.11.2.1 exact as-written and documented alias resolve shared CoL id without changing authority",()=>{
  assert.equal(referencePresentation(mapped).primary.url,akaA);
  assert.equal(referencePresentation(mapped,"preferred",evidence("APHYOSEMION    AUSTRALE")).primary.url,akaA);
  assert.equal(referencePresentation(mapped,"preferred",evidence("Aphyosemion polychromum")).primary.url,akaB);
  assert.equal(referencePresentation(mapped,"preferred",evidence("A. polychromum",{inferred_name:"Aphyosemion polychromum"})).primary.url,akaB);
  assert.equal(referencePresentation(mapped,"preferred",evidence("Fundulus australis")).primary.url,akaA);
  assert.equal(referencePresentation(mapped,"preferred",evidence("Chromaphyosemion australe",{alias_status:"reader_verified_combination"})).primary.url,akaA);
  assert.equal(referencePresentation(mapped,"preferred",evidence("Panchax australis")).primary.url,col);
  assert.equal(referencePresentation(mapped,"preferred",evidence("Undocumented synonym")).primary.url,col);
  assert.equal(referencePresentation(mapped,"preferred",evidence("Aphyosemion australe",{uncertain:true})).primary.url,col);
  assert.equal(referencePresentation(mapped,"col",evidence("Aphyosemion australe")).primary.url,col);
  assert.equal(referencePresentation(mapped,"preferred",[{written:"Aphyosemion australe"},{written:"Aphyosemion polychromum"}]).primary.url,col);
  const p=referencePresentation(mapped,"preferred",evidence("Aphyosemion polychromum"));
  assert.equal(p.primary.isAKA,true);assert.equal(p.links[1].url,col);assert.equal(p.links.filter(l=>l.isAKA).length,2);
  assert.equal(mapped.col_id,record.col_id);assert.equal(mapped.accepted_name,record.accepted_name);
  const duplicated=structuredClone(sharedAKA);duplicated.records[1].name="Aphyosemion australe";
  const dup=buildPackIndex([duplicated],release,sharedAKA.pack_id).decorate(record);
  assert.equal(referencePresentation(dup,"preferred",evidence("Aphyosemion australe")).primary.url,col);
});
test("0.11.2.1 exact synonym copy, aggregate CSV and per-mention PDF URI targets",async()=>{
  const opts={packIndex:akaIndex,includeReferences:true},hitA={...hit,written:"Aphyosemion australe",inferred_name:"Aphyosemion australe"},hitB={...hit,written:"Aphyosemion polychromum",inferred_name:"Aphyosemion polychromum"};
  const records={...scan.records,[record.id]:mapped};
  const linked=linkedNamePayload(mapped,[hitB]);assert.ok(linked.html.includes(akaB));assert.ok(linked.plain.includes("Aphyosemion australe"));
  const table=researchExport.table([hitB],records,{references:true});assert.ok(table.html.includes(akaB));
  const separate=documentCsv([hitA,hitB],records,{...opts,mentions:true});
  assert.ok(separate.includes('"AKA KMI","'+akaA+'"'));assert.ok(separate.includes('"AKA KMI","'+akaB+'"'));
  const aggregate=documentCsv([hitA,hitB],records,opts);assert.ok(aggregate.includes('"CoL","'+col+'"'));
  const P=createRequire(import.meta.url)("../vendor/pdf-lib/pdf-lib.min.js"),pdf=await P.PDFDocument.create();pdf.addPage([400,600]);
  const bytes=await pdf.save(),viewport={width:400,height:600,convertToPdfPoint:(x,y)=>[x,600-y],transform:[1,0,0,-1,0,600],scale:1};
  const entries=[{number:1,viewport,matches:[hitA,hitB].map((h,i)=>({hit:{...h,page:1},rects:[{x:40,y:100+i*35,width:120,height:15}]}))}];
  const output=await buildResearchPdf(P,bytes,entries,records),d=await P.PDFDocument.load(output.bytes),a=d.getPage(0).node.Annots();
  const urls=Array.from({length:a.size()},(_,i)=>d.context.lookup(a.get(i),P.PDFDict).lookup(P.PDFName.of("A"),P.PDFDict).lookup(P.PDFName.of("URI")).decodeText());
  assert.deepEqual(urls,[akaA,akaB]);
});
test("0.11.2.1 actual webpage badges: AKA green for exact shared matches; CoL blue for other fish",{skip:!JSDOM},async()=>{
  const load=name=>readFileSync(new URL("../"+name,import.meta.url),"utf8");
  const dom=new JSDOM('<!doctype html><style>'+load("page.css")+'</style><main><p><a id="authored" href="/original">Aphyosemion australe</a></p><p>Aphyosemion polychromum</p><p>Potamotrygon motoro</p></main>',{url:"https://example.org",runScripts:"outside-only"});
  const w=dom.window,doc=w.document,handlers=[],settings=[];
  w.CSS={highlights:new Map()};w.Highlight=class extends Set{};
  Object.defineProperty(w.HTMLElement.prototype,"getClientRects",{value:()=>[{top:0,bottom:20,left:0,right:100}]});
  w.chrome={runtime:{onMessage:{addListener(fn){handlers.push(fn);}},async sendMessage(req){
    if(req.type==="match-text"){
      const result=matcher.scanBlocks(req.blocks,req.options,req.context,req.hints);
      result.records=Object.fromEntries(Object.entries(result.records).map(([id,r])=>[id,akaIndex.decorate(r)]));return result;
    }
  }},storage:{local:{get:async()=>({autoAll:false})},onChanged:{addListener(fn){settings.push(fn);}}}};
  w.eval(load("reference-links.js"));w.eval(load("preview.js"));w.createFishTaxonomyPreview=()=>({attach(){},hide(){}});w.eval(load("page.js"));
  const send=message=>new Promise(resolve=>handlers[0](message,{},resolve));
  try{
    await send({type:"scan-page"});
    for(let i=0;i<100;i++){if((await send({type:"get-page"})).state==="ready")break;await new Promise(r=>setTimeout(r,10));}
    const badges=[...doc.querySelectorAll("[data-fth-managed-badge]")];
    assert.deepEqual(badges.map(b=>b.textContent),["AKA ↗","AKA ↗","CoL ↗"]);
    assert.deepEqual(badges.slice(0,2).map(b=>b.href),[akaA,akaB]);
    assert.equal(w.getComputedStyle(badges[0]).backgroundColor,"rgb(24, 118, 71)");
    assert.equal(w.getComputedStyle(badges[2]).backgroundColor,"rgb(36, 99, 180)");
    assert.equal(doc.getElementById("authored").getAttribute("href"),"/original");
    const root=doc.createElement("div");renderTaxonExternalLinks(root,mapped,[{written:"Aphyosemion polychromum"}]);
    assert.equal(root.querySelector("a").href,akaB);assert.ok(root.querySelector("a").classList.contains("aka-reference"));
  }finally{await send({type:"clear-page"});dom.window.close();}
});
