import {buildTaxonExternalLinks,referencePresentation} from "./taxon-external-links.mjs";
import {CITATION} from "./taxonomy.mjs";
import {lookupBasinMapSpecies} from "./basinmap-bridge.mjs";

export function exportBasename(title=""){
  return String(title||"document").replace(/\.pdf$/i,"").replace(/(?:-taxonomy-(?:linked|research))+$/i,"")
    .replace(/[^\p{L}\p{N}_.-]+/gu,"-").replace(/^[-.]+|[-.]+$/g,"").slice(0,160)||"document";
}
export function documentExportFilename(title,extension="csv",{page,kind="taxonomy"}={}){
  return exportBasename(title)+"-"+kind+(page?"-page-"+page:"")+"."+extension;
}
export function matchExplanation(hit,record){
  const methods={"ocr-punctuation":"Normalized OCR punctuation","manual-ocr":"User-confirmed document correction","index-crossref":"Cross-referenced with index/body page","inverted-index":"Alphabetical index entry","parenthesized-subgenus":"Parenthesized subgenus","genus-list":"Species epithet in genus list","repeated-epithet":"Repeated established species epithet","ocr-candidate":"OCR correction candidate","historical-candidate":"Historical combination candidate",
    "common-name":"Common name",abbreviation:"Contextual abbreviation",context:"Genus context",accepted:"Accepted name",alternative:"Historical synonym / alternative name","former-genus":"Historical genus split"};
  const label=methods[hit.match_method]||methods[hit.form]||hit.form||"Name match";
  return [label,hit.inferred_name&&hit.inferred_name!==hit.written?"Inferred: "+hit.inferred_name:"",
    hit.spelling_variant?"Indexed spelling: "+hit.spelling_variant:"",hit.historical_combination?"Historical: "+hit.historical_combination:"",
    hit.also_synonym_of?.length?"Also listed as a synonym of "+hit.also_synonym_of.join(", "):"",hit.across_break?"Name split across a page or column break":"",
    hit.rejoined_line_break?"Rejoined line break":"",hit.alias_status==="reader_verified_combination"?"Reader-verified historical combination":"",hit.review_reason||"",hit.author_tentative?"Author's placement is tentative":"",
    hit.uncertain?"Review required":""].filter(Boolean).join("; ");
}
const safeCsv=value=>{let s=String(value??"");if(/^\s*[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
const collect=(hits,fn)=>[...new Set(hits.map(fn).filter(Boolean))].join(" | ");
export function documentCsv(hits,records,{title="",mentions=false,includeReview=false,includeReferences=true,packIndex=null,basinMapDoc=null}={}){
  const groups=new Map();
  for(const hit of hits){
    if(hit.uncertain&&!includeReview)continue;
    if(!hit.ids?.length)continue;
    const key=mentions?Symbol():hit.uncertain?"review:"+hit.written+"|"+hit.ids.join(","):"taxon:"+hit.ids[0];
    if(!groups.has(key))groups.set(key,[]);groups.get(key).push(hit);
  }
  const headers=["Document","PDF pages","Name as written","Inferred scientific name","Accepted scientific name","Rank","Order","Family","Genus","Mentions","Match status","Matching explanations","Environment","IUCN category","Catalogue of Life URL","GBIF URL","FishBase URL","iNaturalist URL","IUCN URL","CoL ID","IUCN assessment ID","Candidate names (review)","Taxonomy source"];
  const withContext=Boolean(hits?.some(h=>h?.context_snippet));
  if(withContext)headers.push("Context snippet");
  const withPacks=Boolean(packIndex?.packs?.length);
  if(withPacks)headers.push("Reference pack names","Reference pack versions","Reference pack species names","Reference pack record IDs","Reference pack URLs","Reference pack attribution","Reference pack mapping notes","Primary reference provider","Primary reference URL","Reference pack IDs");
  const withBasinMap=Boolean(basinMapDoc);
  if(withBasinMap)headers.push("BasinMap URL","BasinMap GBIF records","BasinMap basins (L6)","BasinMap flags");
  const rows=[headers];
  for(const group of groups.values()){
    const first=group[0],review=first.uncertain,r=review?null:records[first.ids[0]];
    if(!review&&!r)continue;
    const bmInfo=withBasinMap&&!review&&r?lookupBasinMapSpecies(basinMapDoc,r):null;
    const links=r&&includeReferences?Object.fromEntries(buildTaxonExternalLinks(r).map(l=>[l.sourceKey,l.url])):{};
    const rank=k=>r?.lineage?.find(n=>n.rank===k)?.name||"";
    const pages=[...new Set(group.map(h=>h.page).filter(Boolean))].sort((a,b)=>a-b).join(", ");
    const row=[title,pages,collect(group,h=>h.source_written||h.written),collect(group,h=>h.inferred_name),r?.name||r?.accepted_name||"",r?.rank||"",rank("order"),rank("family"),rank("genus"),group.length,
      review?"Review required":r?.provisional?"Provisional":group.some(h=>h.form==="context"||h.form==="abbreviation")?"Confirmed contextual match":"Confirmed",
      collect(group,h=>matchExplanation(h,r)),r?.environment_text||"",r?.iucn_category||bmInfo?.iucn||"",links.col||"",links.gbif||"",links.fishbase||"",links.inat||"",links.iucn||"",r?.col_id||"",r?.iucn_assessment_id||"",
      review?first.ids.map(id=>records[id]?.name).filter(Boolean).join(" | "):"",CITATION];
    if(withContext)row.push([...new Set(group.map(h=>h.context_snippet).filter(Boolean))].slice(0,2).join(" | "));
    if(withPacks){
      const refs=review&&first.ambiguous_code?first.ids.flatMap(id=>records[id]?.pack_references||[]):!review&&r?packIndex.referencesFor(r):[];
      // Keep parallel ordered values; only explicitly labelled code candidates have review URLs.
      for(const key of ["title","version","name","record_id","url","attribution"])row.push(key==="url"&&!includeReferences?"":refs.map(v=>v[key]).join(" | "));
      row.push(refs.map(v=>review?"Unconfirmed code candidate":v.shared_col?"Shared CoL ID; multiple provider records":"Confirmed crosswalk").join(" | "));
      const primary=!review&&r?referencePresentation(packIndex.decorate(r),"preferred",group).primary:null;
      row.push(primary?.label||"",includeReferences?primary?.url||"":"",refs.map(v=>v.pack_id).join(" | "));
    }
    if(withBasinMap){
      const bmFlags=bmInfo?[bmInfo.singleBasin?"1 basin (GBIF)":"",bmInfo.invasiveWatch?"Invasive watch":"",bmInfo.sensitive?"Sensitive":""].filter(Boolean).join("; "):"";
      row.push(bmInfo&&includeReferences?bmInfo.primaryUrl:"",bmInfo?bmInfo.records:"",bmInfo?bmInfo.basins:"",bmFlags);
    }
    rows.push(row);
  }
  return rows.map(row=>row.map(safeCsv).join(",")).join("\r\n")+"\r\n";
}

export function basinMapLocalitiesCsv(hits,records,{title=""}={}){
  const seen=new Set();
  const rows=[["species","locality","lat","lon","date","id","reference","notes"]];
  for(const hit of hits||[]){
    if(hit.uncertain||!hit.ids?.length)continue;
    const r=records?.[hit.ids[0]];
    if(!r||r.rank!=="species")continue;
    const key=String(r.col_id||r.id||r.name||"");
    if(!key||seen.has(key))continue;
    seen.add(key);
    const matching=(hits||[]).filter(h=>!h.uncertain&&h.ids?.[0]===hit.ids[0]);
    const pages=[...new Set(matching.map(h=>h.page).filter(Boolean))].sort((a,b)=>a-b);
    const ref=pages.length?(title?title+" ":"")+"(p. "+pages.join(", ")+")":title;
    const accepted=String(r.accepted_name||r.name||"").trim();
    const written=[...new Set(matching.map(h=>String(h.source_written||h.written||"").trim()).filter(w=>w&&w!==accepted))];
    rows.push([
      accepted,
      "",
      "",
      "",
      "",
      r.col_id?"col:"+r.col_id:"",
      ref,
      written.join(" | "),
    ]);
  }
  return rows.map(row=>row.map(safeCsv).join(",")).join("\r\n")+"\r\n";
}
