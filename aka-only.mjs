// Names that only an enabled reference pack knows: exact AKA record names
// with no counterpart in this Catalogue of Life edition (for example
// Aphyosemion ottogartneri). Only the record's own name is taken, written in
// full or with the genus initial ("A. ottogartneri"); no spelling variants
// and no historical names. A name the core already matched to a species is
// left alone; a genus-only or review match underneath is replaced.
const esc=s=>s.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
let cache={entries:null,patterns:null};
function patterns(entries){
  if(cache.entries===entries)return cache.patterns;
  const list=[];
  for(const entry of entries){
    const words=String(entry.name||"").trim().split(/\s+/u);
    if(words.length<2||!/^\p{Lu}\p{Ll}+$/u.test(words[0]))continue;
    const rest=words.slice(1).map(esc).join("\\s+");
    const re=new RegExp("(?<![\\p{L}\\p{M}.])(?:"+esc(words[0])+"|"+esc(words[0][0])+"\\.)\\s*"+rest+"(?![\\p{L}\\p{M}])","gu");
    list.push({entry,genus:words[0],needle:words[words.length-1].toLowerCase(),re});
  }
  cache={entries,patterns:list};
  return list;
}
export const providerOnlyId=entry=>"pack:"+entry.pack_id+":"+entry.record_id;
export function addProviderOnly(blocks,results,records,index){
  const entries=typeof index?.unlinked==="function"?index.unlinked():[];
  if(!entries.length||!Array.isArray(blocks))return 0;
  const list=patterns(entries);
  const genera=new Map();
  for(const r of Object.values(records||{}))if(r?.rank==="genus")genera.set(r.name,r);
  let count=0,recent=[];
  const remember=hits=>{for(const h of hits||[]){const r=records[h.ids?.[0]];const g=r&&String(r.name||"").split(" ")[0];
    if(g&&/^\p{Lu}/u.test(g)){recent=recent.filter(x=>x!==g);recent.push(g);if(recent.length>3)recent.shift();}}};
  for(let b=0;b<blocks.length;b++,remember(results[b-1])){
    const text=blocks[b];if(typeof text!=="string")continue;
    const lower=text.toLowerCase();let hits=results[b]||(results[b]=[]);
    for(const p of list){
      if(!lower.includes(p.needle))continue;
      for(const m of text.matchAll(p.re)){
        const start=m.index,end=start+m[0].length;
        const over=hits.filter(h=>h.start<end&&h.end>start);
        if(over.some(h=>!h.uncertain&&h.ids?.some(id=>{const r=records[id];return r&&r.rank!=="genus";})))continue;
        // An abbreviation needs its genus named just before (earlier in this
        // block, or among the last genera matched in preceding blocks), so
        // "A. dispar" is never guessed on its own.
        const abbreviated=!m[0].startsWith(p.genus);
        if(abbreviated&&!text.slice(0,start).includes(p.genus)&&!recent.includes(p.genus))continue;
        const genusRecord=genera.get(p.genus)||null;
        const id=providerOnlyId(p.entry);
        if(!records[id]){
          const {pack_id,record_id,name,url,title,version,reference_origin,attribution,license}=p.entry;
          const lineage=[...(genusRecord?.lineage||[]).filter(t=>t.rank!=="species"),{id,name,rank:"species"}];
          records[id]={id,name,accepted_name:name,rank:"species",col_id:null,col:url,is_fish:true,provider_only:true,
            parent_id:genusRecord?.id??null,lineage,
            pack_references:[{pack_id,record_id,col_id:null,col_name:null,name,url,title,version,reference_origin,shared_col:false,attribution,license,historical_names:[]}],
            preferred_provider:pack_id};
        }
        hits=results[b]=hits.filter(h=>!over.includes(h));
        hits.push({start,end,written:m[0],ids:[id],form:"accepted",uncertain:false,inferred_name:p.entry.name,
          ...(abbreviated?{context_genus:p.genus}:{} )});
        hits.sort((a,c)=>a.start-c.start);count++;
      }
    }
  }
  return count;
}
