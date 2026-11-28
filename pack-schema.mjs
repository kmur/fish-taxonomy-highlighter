// Pure declarative reference-pack validation. Core taxonomy is read-only.
export const PACK_SCHEMA = 2;
export const PACK_LOOKUP_OPTIONS = Object.freeze({historical:false,speciesCodes:false,collectionCodes:false});
export function normalizePackLookup(value){
  return Object.fromEntries(Object.keys(PACK_LOOKUP_OPTIONS).map(k=>[k,value?.[k]===true]));
}
export const SCIENTIFIC_PACK_NAME=/^[\p{Lu}][\p{L}\p{M}-]+ [\p{Ll}][\p{L}\p{M}-]+(?: [\p{Ll}][\p{L}\p{M}-]+)?$/u;
export const SPECIES_CODE=/^[A-Z]{3}$/;
export const COLLECTION_CODE=/^[A-Z]{2,8} (?:[0-9]{2}|[0-9]{4})[-/][0-9]{1,4}[A-Z]?$/;

export const PACK_MAX_BYTES = 4 * 1024 * 1024;
export const PACK_MAX_RECORDS = 12000;
export const PACK_MAX_INSTALLED = 8;
export const PACK_CHANGE = "referencePackRevision";

export class PackError extends Error {
  constructor(code, detail = "") {
    super(code); this.name = "PackError"; this.code = code; this.detail = String(detail).slice(0, 180);
  }
}
const fail=(code,detail)=>{throw new PackError(code,detail);};
const plain=v=>v!==null&&typeof v==="object"&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v));
const exact=(v,keys,where)=>{
  if(!plain(v)||Object.keys(v).length!==keys.length||keys.some(k=>!Object.hasOwn(v,k)))fail("Invalid pack schema.",where);
};
const clean=(v,max,where)=>{
  if(typeof v!=="string"||!v||v!==v.trim()||v.length>max||/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(v))fail("Invalid pack field.",where);
  return v;
};
const token=(v,re,max,where)=>{
  clean(v,max,where);if(!re.test(v))fail("Invalid pack field.",where);return v;
};
const date=v=>{
  token(v,/^\d{4}-\d{2}-\d{2}$/,10,"updated_at");
  const d=new Date(v+"T00:00:00Z");if(!Number.isFinite(d.valueOf())||d.toISOString().slice(0,10)!==v)fail("Invalid pack field.","updated_at");
  return v;
};
function checkedUrl(raw,expectedOrigin=null){
  clean(raw,600,"reference URL");
  let u;try{u=new URL(raw);}catch{fail("Invalid reference origin or URL.");}
  // Public HTTPS pages only. No arbitrary schemes, credentials, ports,
  // query strings, fragments, IP/localhost origins, or encoded controls.
  if(u.protocol!=="https:"||u.username||u.password||u.port||u.search||u.hash||
     !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/i.test(u.hostname)||
     /(?:^|\.)(?:localhost|local|internal|test|invalid|example|onion|lan)$/i.test(u.hostname)||
     /%(?:0[0-9a-f]|1[0-9a-f]|7f|5c)/i.test(raw)||raw.includes("\\"))fail("Invalid reference origin or URL.");
  if(expectedOrigin!==null&&u.origin!==expectedOrigin)fail("Reference URL is outside the approved origin.");
  return u;
}
export function validatePackOrigin(raw){
  const u=checkedUrl(raw);if(u.pathname!=="/"||raw!==u.origin)fail("Invalid reference origin or URL.");
  return u.origin;
}
export function validatePackURL(raw,origin){
  const u=checkedUrl(raw,validatePackOrigin(origin));
  if(u.pathname==="/")fail("Invalid reference origin or URL.");
  return u.href;
}
export function matchesPackRelease(pack,core){
  return Boolean(pack&&core&&pack.col_release===core.release&&pack.col_dataset===String(core.dataset));
}
const ownKeys=["schema_version","pack_id","title","version","updated_at","col_release","col_dataset","attribution","license","reference_origin","record_count","records"];
const rowKeys=["record_id","col_id","col_name","name","url"];
const extendedRowKeys=[...rowKeys,"historical_names","species_codes","collection_codes"];
function listOf(value,regex,maxLength,maxCount,field){
  if(!Array.isArray(value)||value.length>maxCount)fail("Invalid pack field.",field);
  const seen=new Set();
  return value.map(v=>{
    token(v,regex,maxLength,field);
    if(seen.has(v))fail("Duplicate pack lookup value.",field);
    seen.add(v);return v;
  });
}
export function validateReferencePack(raw,source){
  exact(raw,ownKeys,"pack");
  if(raw.schema_version!==1&&raw.schema_version!==PACK_SCHEMA)fail("Unsupported reference pack schema.");
  const schema_version=raw.schema_version,extended=schema_version===2;
  const pack_id=token(raw.pack_id,/^[a-z0-9][a-z0-9-]{0,63}$/,64,"pack_id");
  // These reserved IDs cannot impersonate the built-in reference providers.
  if(["col","gbif","fishbase","inat","iucn","catalogue-of-life"].includes(pack_id))fail("Invalid pack field.","pack_id");
  const title=clean(raw.title,72,"title"),version=token(raw.version,/^[A-Za-z0-9][A-Za-z0-9._-]{0,47}$/,48,"version"),
    updated_at=date(raw.updated_at),col_release=clean(raw.col_release,64,"col_release"),
    col_dataset=token(raw.col_dataset,/^[0-9]+$/,24,"col_dataset"),attribution=clean(raw.attribution,900,"attribution"),
    license=clean(raw.license,300,"license"),reference_origin=validatePackOrigin(raw.reference_origin);
  if(!matchesPackRelease({col_release,col_dataset},source)||!Array.isArray(source?.taxa))fail("Pack does not match this Catalogue of Life release.");
  if(!Number.isInteger(raw.record_count)||raw.record_count<1||raw.record_count>PACK_MAX_RECORDS||
    !Array.isArray(raw.records)||raw.records.length!==raw.record_count)fail("Invalid pack record count.");
  // Require a verified, non-provisional species and exact CoL ID + name.
  // Duplicate CoL IDs in the backbone are not stable crosswalk targets.
  const core=new Map();
  for(const r of source.taxa){
    if(!r||r.rank!=="species"||!r.is_fish||(r.flags&1)||!r.col_id)continue;
    if(core.has(r.col_id))core.set(r.col_id,null);else core.set(r.col_id,r.accepted_name);
  }
  const ids=new Set(),colIds=new Set();
  const records=raw.records.map((r,i)=>{
    exact(r,extended?extendedRowKeys:rowKeys,"record "+(i+1));
    const record_id=token(r.record_id,/^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/,96,"record_id"),
      name=clean(r.name,180,"name"),url=validatePackURL(r.url,reference_origin);
    const unmapped=extended&&r.col_id===null&&r.col_name===null;
    const col_id=unmapped?null:token(r.col_id,/^[A-Za-z0-9]{1,32}$/,32,"col_id"),
      col_name=unmapped?null:clean(r.col_name,180,"col_name");
    if(!unmapped&&(!core.has(col_id)||core.get(col_id)!==col_name))fail("A pack record does not match a confirmed CoL species.",record_id);
    // v1 requires one-to-one. v2 preserves distinct community records that
    // share an accepted ID; the UI shows all and may promote only a
    // separately disambiguated name or documented alias.
    if(ids.has(record_id)||(!extended&&colIds.has(col_id)))fail("Duplicate or ambiguous pack mapping.",record_id);
    ids.add(record_id);if(col_id)colIds.add(col_id);
    const result={record_id,col_id,col_name,name,url};
    if(extended){
      result.historical_names=listOf(r.historical_names,SCIENTIFIC_PACK_NAME,180,200,"historical_names");
      result.species_codes=listOf(r.species_codes,SPECIES_CODE,3,32,"species_codes");
      result.collection_codes=listOf(r.collection_codes,COLLECTION_CODE,32,400,"collection_codes");
    }
    return result;
  });
  return {schema_version,pack_id,title,version,updated_at,col_release,col_dataset,attribution,license,reference_origin,record_count:records.length,records};
}
export function parseReferencePack(text,source){
  if(typeof text!=="string"||new TextEncoder().encode(text).byteLength>PACK_MAX_BYTES)fail("Pack exceeds the size limit.");
  let raw;try{raw=JSON.parse(text);}catch{fail("Invalid JSON file.");}
  return validateReferencePack(raw,source);
}
export function packMetadata(pack,enabled=false){
  const {records,lookup_options,...metadata}=pack;
  const base={...metadata,enabled:Boolean(enabled)};
  if(pack.schema_version===2){
    base.lookup_options=normalizePackLookup(lookup_options);
    const mapped=records.filter(r=>r.col_id),counts=new Map();
    for(const r of mapped)counts.set(r.col_id,(counts.get(r.col_id)||0)+1);
    base.coverage={mapped:mapped.length,unmapped:records.length-mapped.length,distinct_col:counts.size,
      shared_col:mapped.filter(r=>counts.get(r.col_id)>1).length,
      historical:records.reduce((n,r)=>n+r.historical_names.length,0),
      species_codes:records.reduce((n,r)=>n+r.species_codes.length,0),
      collection_codes:records.reduce((n,r)=>n+r.collection_codes.length,0)};
  }
  return base;
}
export function buildPackIndex(packs=[],coreRelease,preferredProvider="col"){
  const unlinked=[],byId=new Map(),byTaxon=new Map(),byText=new Map(),bySpeciesCode=new Map(),byCollectionCode=new Map();
  const folded=v=>String(v||"").trim().replace(/\s+/gu," ").normalize("NFC").toLocaleLowerCase("en");
  const exactCode=v=>String(v||"").trim().replace(/\s+/gu," ");
  const add=(map,key,ref,kind)=>{
    if(!key)return;
    const rows=map.get(key)||new Map(),identity=ref.pack_id+"|"+ref.record_id;
    const prev=rows.get(identity);
    if(prev){if(!prev.match_types.includes(kind))prev.match_types.push(kind);}
    else rows.set(identity,{...ref,match_types:[kind]});
    map.set(key,rows);
  };
  for(const p of packs){
    if(!p||!matchesPackRelease(p,coreRelease)||!Array.isArray(p.records))continue;
    const meta=packMetadata(p,true);byId.set(p.pack_id,meta);
    const options=normalizePackLookup(p.lookup_options),counts=new Map();
    for(const row of p.records)if(row.col_id)counts.set(row.col_id,(counts.get(row.col_id)||0)+1);
    for(const row of p.records){
      if(!row||typeof row.record_id!=="string"||typeof row.name!=="string"||
        !(row.col_id&&typeof row.col_name==="string"||p.schema_version===2&&row.col_id===null&&row.col_name===null))continue;
      let url;try{url=validatePackURL(row.url,p.reference_origin);}catch{continue;}
      const entry={...row,url,pack_id:p.pack_id,title:p.title,version:p.version,attribution:p.attribution,license:p.license,
        reference_origin:p.reference_origin,shared_col:Boolean(row.col_id&&counts.get(row.col_id)>1)};
      if(row.col_id){
        const list=byTaxon.get(row.col_id)||[];list.push(entry);byTaxon.set(row.col_id,list);
      }else unlinked.push(entry);
      add(byText,folded(row.record_id),entry,"record_id");add(byText,folded(row.name),entry,"community_name");
      if(row.col_name)add(byText,folded(row.col_name),entry,"col_name");
      if(options.historical)for(const name of row.historical_names||[])add(byText,folded(name),entry,"historical");
      if(options.speciesCodes)for(const code of row.species_codes||[])add(bySpeciesCode,code,entry,"species_code");
      if(options.collectionCodes)for(const code of row.collection_codes||[])add(byCollectionCode,code,entry,"collection_code");
    }
  }
  const referencesFor=record=>{
    if(record?.rank!=="species"||record.provisional||!record.col_id)return [];
    const name=record.accepted_name??record.name;
    return (byTaxon.get(record.col_id)||[]).filter(ref=>ref.col_name===name);
  };
  function lookup(query,{limit=40,supplementalOnly=false}={}){
    const q=folded(query),code=exactCode(query);
    if(q.length<2||q.length>180)return {rows:[],total:0,hasCode:false};
    const merged=new Map();
    for(const group of [byText.get(q),SPECIES_CODE.test(code)?bySpeciesCode.get(code):null,COLLECTION_CODE.test(code)?byCollectionCode.get(code):null]){
      if(!group)continue;
      for(const ref of group.values()){
        const key=ref.pack_id+"|"+ref.record_id,prev=merged.get(key);
        if(prev)prev.match_types=[...new Set([...prev.match_types,...ref.match_types])];
        else merged.set(key,{...ref,match_types:[...ref.match_types]});
      }
    }
    const all=[...merged.values()].filter(ref=>!supplementalOnly||!ref.col_id||ref.shared_col||
      ref.name!==ref.col_name||ref.match_types.some(k=>["record_id","historical","species_code","collection_code"].includes(k)))
      .sort((a,b)=>a.name.localeCompare(b.name)||a.pack_id.localeCompare(b.pack_id)||a.record_id.localeCompare(b.record_id));
    return {rows:all.slice(0,Math.max(1,limit)),total:all.length,hasCode:all.some(r=>r.match_types.some(k=>k==="species_code"||k==="collection_code"))};
  }
  return {
    packs:[...byId.values()],
    preferredProvider:byId.has(preferredProvider)?preferredProvider:"col",
    decorate(record){
      if(!record||record.provider_only||record.review_candidate)return record;
      // Transport metadata only; never mutate the canonical taxonomy.
      const {pack_references,preferred_provider,...core}=record;
      const refs=referencesFor(core).map(({pack_id,record_id,col_id,col_name,name,url,title,version,reference_origin,shared_col,attribution,license,historical_names})=>({pack_id,record_id,col_id,col_name,name,url,title,version,reference_origin,shared_col,attribution,license,historical_names:historical_names||[]}));
      return refs.length?{...core,pack_references:refs,preferred_provider:byId.has(preferredProvider)?preferredProvider:"col"}:core;
    },
    referencesFor,
    // Exact uppercase species codes, only when a pack's code option is on.
    speciesCode(code){return SPECIES_CODE.test(code)?[...(bySpeciesCode.get(code)?.values()||[])]:[];},
    // Pack records with no CoL counterpart in this edition (AKA-only names).
    unlinked(){return unlinked;},
    hasSpeciesCodes(){return bySpeciesCode.size>0;},
    has(record,packId){return referencesFor(record).some(ref=>ref.pack_id===packId);},
    lookup,
    search(query,limit=20){return lookup(query,{limit}).rows;}
  };
}
export const emptyPackIndex=()=>buildPackIndex([]);
export function confirmedPackHit(hit,records,index,packId){
  return Boolean(hit&&!hit.uncertain&&hit.ids?.length===1&&index.has(records?.[hit.ids[0]],packId));
}
