// Three-letter species codes on webpages and PDFs. A code is only taken
// from text in capitals (BER, never Ber or ber) and only when it sits right
// next to a matched scientific name: "BER / Aphyosemion (Scr.) bertholdi",
// "BER = …", "BER: …", or "Scriptaphyosemion bertholdi (BER)". A code next
// to a different taxon is recorded as a conflict for review; nothing is
// guessed and bare capitals elsewhere are ignored.
const CODE=/(?<![\p{L}\p{N}])([A-Z]{3})(?![\p{L}\p{N}])/gu;
const BEFORE_NAME=/^[ \t]*(?:[/|=:–—-][ \t]*){0,2}$/u;   // code, then name
const AFTER_NAME=/^[ \t]*(?:[([/|,–—-][ \t]*)?$/u;        // name, then code
export function annotateCodes(blocks,results,records,index){
  if(typeof index?.speciesCode!=="function"||!index.hasSpeciesCodes?.())return 0;
  let count=0;
  for(let b=0;b<blocks.length;b++){
    const text=blocks[b],hits=results[b];
    if(typeof text!=="string"||!hits?.length)continue;
    for(const m of text.matchAll(CODE)){
      const entries=index.speciesCode(m[1]);
      // A shared code is a separate review mention, even beside a confirmed
      // name. Never let one adjacent spelling silently select a provider row.
      if(entries.length!==1)continue;
      const start=m.index,end=start+3;
      let best=null,distance=Infinity;
      for(const hit of hits){
        const gap=hit.start>=end?text.slice(end,hit.start):hit.end<=start?text.slice(hit.end,start):null;
        if(gap===null||gap.length>=distance)continue;
        if((hit.start>=end?BEFORE_NAME:AFTER_NAME).test(gap)){best=hit;distance=gap.length;}
      }
      if(!best||best.code||best.code_conflict)continue;
      const colIds=new Set(entries.map(e=>e.col_id).filter(Boolean));
      // A code beside a name with several candidate species does not choose
      // between them: it is shown ("ELO ?") and the hover lists each species.
      if(best.uncertain){
        if(best.ids.some(id=>colIds.has(records?.[id]?.col_id))||entries.some(e=>!e.col_id&&sharesEpithet(e.name,best,records))){best.code=m[1];best.code_start=start;count++;}
        continue;
      }
      const linked=best.ids.length&&best.ids.every(id=>colIds.has(records?.[id]?.col_id));
      // AKA records not yet linked to CoL (newer genera such as Matilebias):
      // confirm by epithet, since the genus may legitimately differ.
      const named=!linked&&entries.some(e=>!e.col_id&&sharesEpithet(e.name,best,records));
      if(linked||named){best.code=m[1];best.code_start=start;count++;}
      else best.code_conflict=m[1];
    }
  }
  return count;
}
const epithets=name=>String(name||"").toLowerCase().replace(/\([^)]*\)/g," ").split(/[^a-z]+/).slice(1).filter(w=>w.length>3);
const sameEpithet=(a,b)=>a===b||(a.length>5&&b.length>5&&a.slice(0,-2)===b.slice(0,-2)); // Latin gender endings
function sharesEpithet(recordName,hit,records){
  const mine=epithets(recordName);
  const theirs=[hit.inferred_name,hit.written,...hit.ids.map(id=>records?.[id]?.accepted_name??records?.[id]?.name)].flatMap(epithets);
  return mine.some(a=>theirs.some(b=>sameEpithet(a,b)));
}
// Badge text prefix shared by the live page, PDF reader and exports.
export function codePrefix(hit){
  if(hit?.code_only)return "";  // the code itself is the matched text
  return hit?.code?hit.code+" · ":hit?.code_conflict?hit.code_conflict+"? · ":"";
}
// With the codes switch on, a code in capitals also matches on its own, as
// in Scheel's letters ("CHR/PET 1958", "CHR and COG resemble…"). Skipped:
// codes inside a matched name or already used beside one, and codes in
// all-caps headings or shouted text (two or more capitalised words of four
// or more letters nearby). A code for several species stays for review.
const SHOUT=/\b[A-Z]{4,}\b/g;
export function addStandaloneCodes(blocks,results,records,index,resolve){
  if(typeof index?.speciesCode!=="function"||!index.hasSpeciesCodes?.()||typeof resolve!=="function")return 0;
  let count=0;
  for(let b=0;b<blocks.length;b++){
    const text=blocks[b];if(typeof text!=="string")continue;
    const hits=results[b]||(results[b]=[]);
    const taken=new Set(hits.filter(h=>h.code_start!=null).map(h=>h.code_start));
    const added=[];
    for(const m of text.matchAll(CODE)){
      const start=m.index,end=start+3;
      if(taken.has(start)||hits.some(h=>h.start<end&&h.end>start))continue;
      const around=text.slice(Math.max(0,start-60),end+60);
      if((around.match(SHOUT)||[]).length>=2)continue;
      const entries=index.speciesCode(m[1]);if(!entries.length)continue;
      // Identity here is the provider record, not the accepted CoL ID:
      // distinct community names can deliberately share one CoL taxon.
      if(entries.length>1){
        const ids=[];
        for(const e of entries){
          const resolved=e.col_id?resolve(e.col_name):null;
          const core=resolved?.record?.col_id===e.col_id?resolved.record:null;
          const id="code-review:"+e.pack_id+":"+e.record_id;
          records[id]={...core,id,name:e.name,accepted_name:core?.accepted_name??core?.name??e.name,
            rank:"species",col_id:core?.col_id??null,col:core?.col??e.url,is_fish:true,
            lineage:core?.lineage??[{id,name:e.name,rank:"species"}],
            review_candidate:true,provider_only:!core,preferred_provider:"col",
            pack_references:[{...e,shared_col:Boolean(e.shared_col)}]};
          ids.push(id);
        }
        added.push({start,end,written:m[1],ids,form:"alternative",uncertain:true,code:m[1],
          code_start:start,code_only:true,ambiguous_code:true,match_method:"species-code",
          review_reason:"Code "+m[1]+" matches more than one species"});
        count++;continue;
      }
      const found=new Map();
      for(const e of entries)for(const name of e.col_id?[e.col_name]:[e.name]){
        const r=resolve(name);if(r)found.set(r.id,r.record);
      }
      if(!found.size)continue;
      const ids=[...found.keys()];
      for(const [id,record] of found)records[id]??=record;
      added.push({start,end,written:m[1],ids,form:"alternative",uncertain:ids.length>1,code:m[1],code_start:start,code_only:true,
        match_method:"species-code",...(ids.length>1?{review_reason:"Code "+m[1]+" matches more than one species"}:{})});
      count++;
    }
    if(added.length){hits.push(...added);hits.sort((a,c)=>a.start-c.start);}
  }
  return count;
}
