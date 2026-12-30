// Popup-only index. Nothing in the passive document matcher calls this module.
import {resolveSubgenus,latinEndingForms} from "./subgenus-matcher.mjs";
import {ENV_BITS, environmentText, effectiveEnvironment} from "./reference-filters.mjs";
import {buildTaxonExternalLinks} from "./taxon-external-links.mjs";
import {REVIEWED_SPELLINGS,REVIEWED_COMBINATIONS} from "./spelling-variants.mjs";

export const LOOKUP_SETTING = "quickLookupEnabled";
export const LOOKUP_LIMIT = 24;
const ranks = ["order","family","genus","species"];
const letter = /[\p{L}\p{M}]/u;
const rawKey = name => String(name??"").normalize("NFC").trim().toLowerCase().replace(/\s+/g," ");
export function normalizeLookupName(name, expand = false) {
  let value = rawKey(name).replace(/æ/g,"ae").replace(/œ/g,"oe").replace(/ß/g,"ss").replace(/đ/g,"d");
  if(expand) value = value.replace(/ä/g,"ae").replace(/ö/g,"oe").replace(/ü/g,"ue");
  return value.normalize("NFD").replace(/\p{M}/gu,"");
}
export function singularizeToken(word) {
  const w = String(word || "");
  if (w.length < 4) return w;
  if (/(?:ss|us|is|sh|ch)$/.test(w)) return w;
  if (w.endsWith("ies") && w.length >= 5) return w.slice(0, -3) + "y";
  if (w.endsWith("fishes")) return w.slice(0, -2);
  if (/(?:ches|shes|xes|zes|sses)$/.test(w)) return w.slice(0, -2);
  if (w.endsWith("s")) return w.slice(0, -1);
  return w;
}
const punctToSpaces = value => rawKey(value).replace(/['’]s\b/g, "s").replace(/['’]/g, "").replace(/[-–—/,()]+/g, " ").replace(/\s+/g, " ").trim();
const keys = (value, includeCommon = false) => {
  const folded=normalizeLookupName(value), expanded=normalizeLookupName(value,true);
  // Literature sometimes uses an expanded umlaut rather than the diacritic.
  // Keep the literal key first; folded matches always retain their provenance.
  const compact=expanded.replace(/([aou])e/g,"$1");
  const out=[folded,expanded,compact];
  if(includeCommon){
    const spaced=normalizeLookupName(punctToSpaces(value));
    if(spaced)out.push(spaced);
    if(/[-–—]/.test(String(value||""))){
      const joined=normalizeLookupName(String(value)).replace(/[-–—]/g,"");
      if(joined)out.push(joined);
    }
    const parts=(spaced||folded).split(/[\s.]+/).filter(Boolean);
    if(parts.length){
      const sing=parts.map(singularizeToken).join(" ");
      if(sing&&sing!==folded)out.push(sing);
    }
  }
  return [...new Set(out)];
};
const tokenized = value => value.split(/[\s.'’\-–—]+/).filter(Boolean);
const endingForms=latinEndingForms;
export function fuzzyLimit(word) {return word.length<5?0:word.length<8?1:2;}
// Bounded optimal-string-alignment Damerau-Levenshtein: a neighboring swap
// is one edit. Length and first-character guards bound the expensive pass.
export function spellingDistance(a,b,limit) {
  if(Math.abs(a.length-b.length)>limit || (a.length>=8 && a[0]!==b[0]))return limit+1;
  let older=null,prev=Array.from({length:b.length+1},(_,i)=>i);
  for(let i=1;i<=a.length;i++){
    const row=new Array(b.length+1).fill(limit+1);row[0]=i;
    let min=row[0];
    for(let j=Math.max(1,i-limit);j<=Math.min(b.length,i+limit);j++){
      row[j]=Math.min(prev[j]+1,row[j-1]+1,prev[j-1]+(a[i-1]===b[j-1]?0:1));
      if(i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1])row[j]=Math.min(row[j],older[j-2]+1);
      min=Math.min(min,row[j]);
    }
    if(min>limit)return limit+1;
    older=prev;prev=row;
  }
  return prev[b.length];
}

export function selectionLookupText(value) {
  const text=String(value??"").trim();
  return text.length<=60 && !/[\r\n]/.test(text) && letter.test(text) ? text : "";
}

// The raw bundled rows are retained only while lookup is open. Additional
// crosswalks are attached to small result records on demand.
export function createLookupIndex(source, vernaculars = null, aquariumAliases = null, waterRanges = null) {
  const taxa=source.taxa;
  const fields=source.references?.fields||[];
  const refRows=new Map((source.references?.rows||[]).map(row=>[row[0],row]));
  const rowName=id=>Array.isArray(taxa[id])?taxa[id][0]:taxa[id]?.accepted_name;
  const rowRank=id=>Array.isArray(taxa[id])?ranks[taxa[id][1]]:taxa[id]?.rank;
  const rowParent=id=>Array.isArray(taxa[id])?taxa[id][2]:taxa[id]?.parent_id;
  const rowFlags=id=>(Array.isArray(taxa[id])?taxa[id][3]:taxa[id]?.flags)||0;
  const entries=[], buckets=new Map(), words=new Map(), exactNames=new Map(), foldedExactNames=new Map();
  const acceptedIds=new Set(), historicalGenera=new Map(), formerInGenus=new Map(), vernacularIds=new Set();
  const exactList=key=>{const value=exactNames.get(key);return value===undefined?[]:typeof value==="number"?[value]:value;};
  const foldedList=key=>{const value=foldedExactNames.get(key);return value===undefined?[]:typeof value==="number"?[value]:value;};
  const genusOf=id=>{for(let cursor=id;cursor>=0;cursor=rowParent(cursor))if(rowRank(cursor)==="genus")return cursor;return -1;};
  function add(name,id,kind="synonym",known="",priority=0){
    if(typeof name!=="string"||!taxa[id])return;
    const lower=rawKey(name), variants=keys(name,kind==="vernacular");
    const exact=exactList(lower);
    const existingIdx=exact.find(i=>entries[i].id===id);
    if(existingIdx===undefined){
      const index=entries.length;
      entries.push({name,id,kind,known,priority:Number(priority)||0,lower,variants:variants.length===1?variants[0]:variants});
      exactNames.set(lower,exact.length?[...exact,index]:index);
      const indexed=new Set();
      for(const key of variants){
        const fk=foldedList(key);
        foldedExactNames.set(key,fk.length?[...fk,index]:index);
        for(const token of tokenized(key)){
          if(token.length<3)continue;
          const prefix=token.slice(0,3);
          if(!indexed.has(prefix)){indexed.add(prefix);if(!buckets.has(prefix))buckets.set(prefix,[]);buckets.get(prefix).push(index);}
          if(!words.has(token))words.set(token,[]);
          const ids=words.get(token);if(ids.at(-1)!==index)ids.push(index);
        }
      }
    }else if((Number(priority)||0)>(entries[existingIdx].priority||0)){
      entries[existingIdx].priority=Number(priority)||0;
    }
  }
  taxa.forEach((_,id)=>{const name=rowName(id);add(name,id,"accepted");if(rowRank(id)==="genus"&&!(rowFlags(id)&1))acceptedIds.add(name);});
  for(const [name,id,status] of source.aliases||[]){
    add(name,id,status||"synonym");
    if(rowRank(id)==="genus"&&!acceptedIds.has(name)&&!(rowFlags(id)&1)){
      if(!historicalGenera.has(name))historicalGenera.set(name,new Set());
      historicalGenera.get(name).add(id);
    }
  }
  for(const [name,id] of source.aliases||[]){
    if(rowRank(id)!=="species"||(rowFlags(id)&1))continue;
    const aliasGenus=name.split(" ")[0]||"";
    const acceptedName=rowName(id)||"", acceptedGenus=acceptedName.split(" ")[0]||"";
    if(aliasGenus&&acceptedGenus&&aliasGenus.toLowerCase()!==acceptedGenus.toLowerCase()&&/^[A-Z][a-zA-Z-]+$/.test(aliasGenus)){
      const gKey=aliasGenus.toLowerCase();
      if(!formerInGenus.has(gKey))formerInGenus.set(gKey,new Map());
      const bucket=formerInGenus.get(gKey);
      if(!bucket.has(id))bucket.set(id,{historicalName:name,acceptedId:id,acceptedName});
    }
    const group=historicalGenera.get(aliasGenus);if(!group)continue;
    const genus=genusOf(id);if(genus>=0&&!(rowFlags(genus)&1))group.add(genus);
  }
  for(const [name,ids] of historicalGenera)if(ids.size>1)for(const id of ids)add(name,id,"former_genus");
  for(const [name,known] of REVIEWED_SPELLINGS){
    if(exactNames.has(rawKey(name)))continue;
    const ids=[...new Set(exactList(rawKey(known)).map(i=>entries[i].id).filter(id=>rowRank(id)==="species"&&!(rowFlags(id)&1)))];
    if(ids.length===1)add(name,ids[0],"spelling_variant",known);
  }
  for(const [written,accepted] of REVIEWED_COMBINATIONS){
    const ids=[...new Set(exactList(rawKey(accepted)).map(i=>entries[i].id).filter(id=>rowRank(id)==="species"&&!(rowFlags(id)&1)))];
    if(ids.length===1&&!exactNames.has(rawKey(written)))add(written,ids[0],"reader_verified_combination");
  }
  for(const pair of vernaculars?.names||[]){
    if(Array.isArray(pair)&&typeof pair[0]==="number"&&typeof pair[1]==="string"){add(pair[1],pair[0],"vernacular","",Number(pair[2])||0);vernacularIds.add(pair[0]);}
  }
  for(const pair of aquariumAliases?.names||[]){
    if(Array.isArray(pair)&&typeof pair[0]==="number"&&typeof pair[1]==="string"){add(pair[1],pair[0],"vernacular","",Number(pair[2])||1);vernacularIds.add(pair[0]);}
  }
  acceptedIds.clear();historicalGenera.clear();
  const variantsOf=entry=>typeof entry.variants==="string"?[entry.variants]:entry.variants;
  const historicalById=new Map();
  for(const entry of entries){
    if(entry.kind!=="spelling_variant")continue;
    const genus=entry.known.split(" ")[0],epithet=rowName(entry.id).split(" ")[1];
    const candidate=genus+" "+epithet;
    if(candidate!==rowName(entry.id)&&exactList(rawKey(candidate)).some(i=>entries[i].id===entry.id))historicalById.set(entry.name,candidate);
  }
  for(const [prefix,list] of buckets)buckets.set(prefix,Uint32Array.from(list));
  // Reuse prefix postings for exact word resolution; no network lookups.
  for(const [word,list] of words)words.set(word,Uint32Array.from(list));
  const fuzzyWords=[...words.keys()];
  const children=new Map();
  for(let id=0;id<taxa.length;id++){
    if(rowRank(id)!=="species")continue;
    for(let parent=rowParent(id);parent>=0;parent=rowParent(parent)){
      if(!children.has(parent))children.set(parent,[]);
      children.get(parent).push(id);
    }
  }
  function ref(id,key){const index=fields.indexOf(key);return index>=0?refRows.get(id)?.[index+1]:undefined;}
  function allowed(id,filters,group) {
    const rank=rowRank(id);
    if(group!=null&&(rank!=="species"||!within(id,group)))return false;
    if(filters.rank&&filters.rank!=="all"&&rank!==filters.rank)return false;
    if(filters.habitat&&filters.habitat!=="all"){
      const env=effectiveEnvironment({
        accepted_name:rowName(id),
        rank,
        flags:rowFlags(id),
        environment:ref(id,"environment"),
      });
      if(rank!=="species"||!(env&ENV_BITS[filters.habitat]))return false;
    }
    if(filters.threatened&&(rank!=="species"||!["VU","EN","CR"].includes(ref(id,"iucn_category"))))return false;
    return true;
  }
  function within(id,group){for(let cursor=rowParent(id);cursor>=0;cursor=rowParent(cursor))if(cursor===group)return true;return false;}
  function recordFor(id) {
    const raw=taxa[id];if(!raw)return null;
    const record=Array.isArray(raw)?{accepted_name:raw[0],rank:ranks[raw[1]],parent_id:raw[2],flags:raw[3],col_id:source.links?.[id]?.[0],is_fish:true}:{...raw};
    const refs=refRows.get(id);fields.forEach((key,i)=>{if(refs?.[i+1]!=null)record[key]=refs[i+1];});
    if(source.sources?.fishbase)record.fishbase_checked=true;
    const lineage=[];for(let cursor=id;cursor>=0;cursor=rowParent(cursor))lineage.unshift({id:cursor,name:rowName(cursor),rank:rowRank(cursor)});
    const water_range=waterRanges?.ranges?.[String(id)]||null;
    const effEnv=effectiveEnvironment(record,lineage);
    return {...record,...(effEnv!=null?{environment:effEnv}:{}),id,name:record.accepted_name,lineage,provisional:Boolean(rowFlags(id)&1),extinct:Boolean(rowFlags(id)&2),
      environment_text:environmentText(effEnv),iucn_version:source.sources?.iucn?.version||"",external_links:buildTaxonExternalLinks(record),
      ...(water_range?{water_range}:{})};
  }
  function candidates(queryKeys) {
    const ids=new Set();
    for(const key of queryKeys){
      const tokens=tokenized(key).filter(t=>t.length>=3);
      for(const token of tokens){for(const i of buckets.get(token.slice(0,3))||[])ids.add(i);}
      for(const i of exactList(rawKey(key)))ids.add(i);
      for(const i of foldedList(rawKey(key)))ids.add(i);
    }
    return ids;
  }
  function classification(entry,q,qkeys){
    const accepted=entry.kind==="accepted",exact=entry.lower===q;
    if(exact)return {tier:accepted?1:2,normal:false};
    let best;
    for(const key of variantsOf(entry))for(const query of qkeys){
      const tokens=tokenized(key), wanted=tokenized(query);
      const same=key===query;
      const full=key.startsWith(query);
      const abbreviated=wanted.length===2&&tokens.length===2&&wanted[0].length>=1&&tokens[0].startsWith(wanted[0])&&tokens[1].startsWith(wanted[1]);
      const allTokens=wanted.length>=2&&wanted.every(w=>tokens.some(t=>t.startsWith(w)));
      const tokenMatch=wanted.length===1&&tokens.some(t=>t.startsWith(wanted[0]));
      if(same||full||abbreviated||allTokens||tokenMatch){
        const tier=same?(accepted?1:2):full?(accepted?3:4):5;
        const literal=entry.lower.startsWith(q)||tokenized(entry.lower).some(t=>t.startsWith(q))||
          (wanted.length===2&&tokenized(entry.lower).length===2&&tokenized(entry.lower).every((t,i)=>t.startsWith(tokenized(q)[i]||"")));
        const candidate={tier,normal:!literal,exactToken:tokens.includes(query)};
        if(!best||tier<best.tier||(tier===best.tier&&best.normal&&!candidate.normal))best=candidate;
      }
    }
    return best;
  }
  const lookupGenusNames=new Map();
  for(const entry of entries)if(rowRank(entry.id)==="genus"&&!lookupGenusNames.has(entry.lower))lookupGenusNames.set(entry.lower,entry.name);
  const exactSpecies=name=>[...new Set(exactList(rawKey(name)).map(i=>entries[i].id).filter(id=>rowRank(id)==="species"))];
  const genusFamilies=genus=>new Set(exactList(rawKey(genus)).filter(i=>rowRank(entries[i].id)==="genus").map(i=>{
    for(let id=entries[i].id;id>=0;id=rowParent(id))if(rowRank(id)==="family")return id;
    return -1;
  }).filter(id=>id>=0));
  const sortNames=new Intl.Collator("en",{sensitivity:"base"});
  function search(query,{filters={},group=null,mentions=new Map(),limit=LOOKUP_LIMIT,offset=0}={}) {
    const originalQuery=String(query??"").trim();
    // Outer parentheses and an explicitly repeated subspecies epithet
    // normalize to the indexed binomial; embedded parentheses are resolved
    // using both of the written genera rather than stripped indiscriminately.
    let q=rawKey(query);
    const lNumMatch=q.match(/^l[\s-]*0*(\d{1,3})$/);if(lNumMatch)q="l"+lNumMatch[1].padStart(3,"0");
    const outer=q.match(/^\(\s*([\p{L}\p{M}-]+\s+[\p{L}\p{M}-]+)\s*\)$/u);if(outer)q=outer[1];
    const repeat=q.match(/^([\p{L}\p{M}-]+) ([\p{L}\p{M}-]+) \2$/u);if(repeat)q=repeat[1]+" "+repeat[2];
    const sub=q.match(/^([\p{L}\p{M}-]+)(\.)?\s*\(\s*([\p{L}\p{M}-]+)\s*\)\s+([\p{L}\p{M}-]+)(?:\s+\4)?$/u);
    const qkeys=keys(q,true), usable=q.length>=3 && q.length<=100 && letter.test(q);
    const results=new Map(), exactMatches=new Set();
    const mentionedGenera=new Set();
    if(mentions&&typeof mentions.keys==="function"){
      for(const mid of mentions.keys()){const gId=genusOf(mid);if(gId>=0)mentionedGenera.add(gId);}
    }
    function addMatch(i,info){
      const entry=entries[i], id=entry.id;
      if(!allowed(id,filters,group))return;
      const next={...entry,...info};
      const existing=results.get(id);
      if(!existing||compare(next,existing)<0)results.set(id,next);
      if(info.tier<=2)exactMatches.add(id);
    }
    const mentionCount=id=>mentions.get(id)?.count||0;
    const limitedRecord=result=>q==="roloffia"&&rowName(result.id)==="Epiplatys";
    const kindOrder=k=>k==="accepted"?0:k==="vernacular"?2:1;
    function compare(a,b){
      const literalExact=result=>result.tier<=2&&!result.normal;
      return Number(limitedRecord(a))-Number(limitedRecord(b)) || Number(literalExact(b))-Number(literalExact(a)) || a.tier-b.tier ||
        (a.kind==="vernacular"&&b.kind==="vernacular"?((b.priority||0)-(a.priority||0)||((a.name||"").length-(b.name||"").length)):0) ||
        Number(Boolean(a.normal))-Number(Boolean(b.normal)) ||
        (a.distance??0)-(b.distance??0) || Number(Boolean(b.exactToken))-Number(Boolean(a.exactToken)) ||
        Number(Boolean(mentionCount(b.id)))-Number(Boolean(mentionCount(a.id))) ||
        Number(mentionedGenera.has(genusOf(b.id)))-Number(mentionedGenera.has(genusOf(a.id))) ||
        Number(vernacularIds.has(b.id))-Number(vernacularIds.has(a.id)) ||
        Number(Boolean(rowFlags(a.id)&1))-Number(Boolean(rowFlags(b.id)&1)) ||
        kindOrder(a.kind)-kindOrder(b.kind) ||
        sortNames.compare(rowName(a.id),rowName(b.id)) || a.id-b.id;
    }
    if(!q&&group!=null){
      for(const id of children.get(group)||[])if(allowed(id,filters,group))results.set(id,{id,name:rowName(id),kind:"accepted",tier:1});
    }else if(usable){
      if(sub){
        const parents=sub[2]?[...lookupGenusNames].filter(([k])=>k.startsWith(sub[1])||(sub[1]==="fp"&&k==="fundulopanchax")).map(([,name])=>name):
          [lookupGenusNames.get(sub[1])].filter(Boolean);
        const subgenus=lookupGenusNames.get(sub[3]);
        const resolved=subgenus&&resolveSubgenus({parents,subgenus,epithet:sub[4],find:exactSpecies,genusFamilies});
        if(resolved)for(const match of resolved.matches){
          const i=exactList(rawKey(match.name)).find(i=>entries[i].id===match.id);
          if(i!==undefined)addMatch(i,{tier:match.review?6:2,subgenus:true,reviewReason:resolved.reason||"",queryName:originalQuery});
        }
      }else for(const i of candidates(qkeys)){const match=classification(entries[i],q,qkeys);if(match)addMatch(i,match);}
      // Inflection suggestions and typo suggestions are intentionally last,
      // and are never interpreted as synonym evidence.
      if(!results.size&&!sub){
        for(const normalized of qkeys){
          const parts=tokenized(normalized),last=parts.at(-1)||"";
          if(parts.length>2)continue;
          for(const variant of endingForms(last)){
            for(const i of words.get(variant)||[]){
              const entry=entries[i];
              if(rowRank(entry.id)!=="species")continue;
              if(variantsOf(entry).some(key=>{const t=tokenized(key);return t.length===2&&t[1]===variant&&(parts.length===1||t[0].startsWith(parts[0]));}))addMatch(i,{tier:6,distance:0});
            }
          }
        }
      }
      if(!results.size&&!sub){
        // Try one mistyped token at a time; other tokens must match. Typo
        // checks are bounded by length and the per-token distance rule.
        for(const normalized of qkeys){
          const parts=tokenized(normalized);
          if(parts.length>2)continue;
          for(let target=0;target<parts.length;target++){
            const word=parts[target], cap=fuzzyLimit(word);
            if(!cap)continue;
            for(const candidate of fuzzyWords){
              if(Math.abs(word.length-candidate.length)>cap||(word.length>=8&&word[0]!==candidate[0]))continue;
              const distance=spellingDistance(word,candidate,cap);
              if(!distance||distance>cap)continue;
              if(word.endsWith("fish")&&candidate.endsWith("fish")&&word.length>4&&candidate.length>4){
                const stemA=word.slice(0,-4),stemCap=stemA.length<=5?1:fuzzyLimit(stemA);
                if(distance>stemCap)continue;
              }
              for(const i of words.get(candidate)){
                const entry=entries[i];
                if(parts.length===2&&!variantsOf(entry).some(key=>{const t=tokenized(key);return t.length===2&&t[target]===candidate&&t[1-target].startsWith(parts[1-target]);}))continue;
                addMatch(i,{tier:7,distance});
              }
            }
            if(word.length>=5&&word.endsWith("ie")){
              const yForm=word.slice(0,-2)+"y";
              for(const i of words.get(yForm)||[]){
                const entry=entries[i];
                if(parts.length===2&&!variantsOf(entry).some(key=>{const t=tokenized(key);return t.length===2&&t[target]===yForm&&t[1-target].startsWith(parts[1-target]);}))continue;
                addMatch(i,{tier:7,distance:1});
              }
            }
          }
        }
      }
    }
    // An exact homonym or historical split remains explicit even if one
    // candidate is the accepted spelling; never resolve it silently.
    const sorted=[...results.values()].sort(compare);
    const dedup=new Set(), unique=[];
    for(const result of sorted){
      const key=taxa[result.id]?.col_id||"record:"+result.id;
      if(dedup.has(key))continue;dedup.add(key);unique.push(result);
    }
    const suggestionCap=unique[0]?.tier===7?24:unique[0]?.tier===6?48:Infinity;
    const total=Math.min(unique.length,suggestionCap);
    const rows=unique.slice(offset,Math.min(offset+limit,total)).map(result=>{
      const record=recordFor(result.id), ids=exactList(result.lower);
      const ambiguous=ids.some(i=>entries[i].id!==result.id) || (exactMatches.size>1&&result.tier<=2);
      const historical=historicalById.get(result.name)||"";
      return {record,matchedName:result.name,kind:result.kind,tier:result.tier,normalized:!!result.normal,ambiguous,limitedRecord:limitedRecord(result),
        known:result.known||"",historical,distance:result.distance||0,subgenus:!!result.subgenus,reviewReason:result.reviewReason||"",queryName:result.queryName||""};
    });
    return {rows,total,offset,limited:offset+rows.length<total,suggestionsLimited:unique.length>total};
  }
  function formerlyPlacedInGenus(genusName) {
    const key = rawKey(genusName);
    const bucket = formerInGenus.get(key);
    if (!bucket || !bucket.size) return { total: 0, items: [] };
    const items = [...bucket.values()].sort((a, b) => sortNames.compare(a.historicalName, b.historicalName) || a.acceptedId - b.acceptedId);
    return { total: items.length, items };
  }
  function speciesCountFor(id) {
    return children.get(id)?.length || 0;
  }
  const synonymsById = new Map();
  for (const [name, tid] of source.aliases || []) {
    if (typeof name !== "string" || typeof tid !== "number") continue;
    if (name === rowName(tid)) continue;
    if (!synonymsById.has(tid)) synonymsById.set(tid, new Set());
    synonymsById.get(tid).add(name);
  }
  function synonymsFor(id) {
    const set = synonymsById.get(id);
    if (!set || !set.size) return [];
    return [...set].sort((a, b) => sortNames.compare(a, b));
  }
  return {search,recordFor,formerlyPlacedInGenus,speciesCountFor,synonymsFor,stats:{records:taxa.length,names:entries.length,buckets:buckets.size,
    prefixBytes:[...buckets.values()].reduce((n,a)=>n+a.byteLength,0)}};
}
