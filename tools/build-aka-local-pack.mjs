/* Offline, local-review-only conversion of the reviewed AKA fallback lexicon.
 * Never fetches AKA, KMI, or a third-party code map. Source file and any
 * three-letter-code list must be supplied by an authorized user.
 */
import {readFileSync,writeFileSync,statSync} from "node:fs";
import {createHash} from "node:crypto";
import {validateReferencePack,parseReferencePack,SCIENTIFIC_PACK_NAME,SPECIES_CODE,COLLECTION_CODE} from "../pack-schema.mjs";

function usage(){
  console.error("Usage: node tools/build-aka-local-pack.mjs LEXICON.json NEW_PACK.json --local-review [--species-codes AUTHORIZED_CODES.json --codes-credit CREDIT]");
  process.exit(2);
}
const [input,output,...args]=process.argv.slice(2);
if(!input||!output||!args.includes("--local-review"))usage();
let codeFile,codeCredit;
for(let i=0;i<args.length;i++){
 if(args[i]==="--local-review")continue;
 if(args[i]==="--species-codes"&&!codeFile){codeFile=args[++i];continue;}
 if(args[i]==="--codes-credit"&&!codeCredit){codeCredit=args[++i];continue;}
 usage();
}
if(Boolean(codeFile)!==Boolean(codeCredit)||codeCredit?.length>300)usage();
try{
 const core=JSON.parse(readFileSync(new URL("../data/fish.json",import.meta.url),"utf8"));
 if(statSync(input).size>12*1024*1024)throw Error("Lexicon exceeds input limit.");
 const bytes=readFileSync(input),source=JSON.parse(bytes);
 if(source.format!=="aka-kmi-lexicon-v1"||source.source!=="aka-kmi-reviewed"||source.site!=="https://aka.org"||
   !source.reference_alias_source?.includes(core.release)||!Array.isArray(source.species)||!source.species.length)throw Error("Expected reviewed AKA lexicon with matching CoL release.");
 const hash=createHash("sha256").update(bytes).digest("hex");
 const map=new Map(),ids=new Map(),byCol=new Map();
 const add=(name,i)=>{if(typeof name!=="string")return;const found=map.get(name)||new Set();found.add(i);map.set(name,found);};
 for(const [i,t] of core.taxa.entries()){
   if(t.rank!=="species"||!t.is_fish||(t.flags&1)||!t.col_id)continue;
   if(byCol.has(t.col_id))byCol.set(t.col_id,null);else byCol.set(t.col_id,i);
   ids.set(i,t);add(t.accepted_name,i);
 }
 for(const alias of core.aliases){
   if(ids.has(alias[1])&&["synonym","basionym","homotypic synonym"].includes(alias[2]))add(alias[0],alias[1]);
 }
 const inKillifish=i=>{for(let p=i;p>=0;p=core.taxa[p].parent_id){const r=core.taxa[p];if(r.rank==="order")return r.accepted_name==="Cyprinodontiformes";}return false;};
 const match=name=>{
   const matches=map.get(name);
   if(matches?.size!==1)return null;
   const id=[...matches][0],r=ids.get(id);
   return r&&byCol.get(r.col_id)===id&&inKillifish(id)?id:null;
 };
 const codesByRecord=new Map();
 if(codeFile){
   if(statSync(codeFile).size>2*1024*1024)throw Error("Species code input exceeds limit.");
   const list=JSON.parse(readFileSync(codeFile,"utf8"));
   if(!Array.isArray(list))throw Error("Species-code input must be a reviewed array of {record_id,species_codes}.");
   for(const row of list){
     if(!row||Object.keys(row).length!==2||typeof row.record_id!=="string"||!Array.isArray(row.species_codes)||
       !row.species_codes.every(v=>typeof v==="string"&&SPECIES_CODE.test(v))||
       codesByRecord.has(row.record_id))throw Error("Invalid or duplicate authorized species-code record.");
     codesByRecord.set(row.record_id,[...new Set(row.species_codes)]);
   }
 }
 let aliasesDropped=0,locationFieldsOmitted=0;const linkedViaAlias=[];
 const records=source.species.map(s=>{
   if(!Number.isSafeInteger(s.id)||s.id<1||typeof s.name!=="string"||
     !/^\/aka-species\/[a-z0-9-]+\/$/.test(s.path)||!Array.isArray(s.aliases)||!Array.isArray(s.locations))
     throw Error("Unexpected reviewed lexicon species row.");
   // A profile titled with a misspelling ("Callopanchax sidebeorum") is
   // linked through its own AKA alternative names when exactly one of them
   // is a confirmed CoL species ("Callopanchax sidibeorum").
   let id=match(s.name);
   if(id===null){
     const viaAlias=[...new Set(s.aliases.filter(a=>typeof a==="string"&&SCIENTIFIC_PACK_NAME.test(a)).map(match).filter(x=>x!==null))];
     if(viaAlias.length===1){id=viaAlias[0];linkedViaAlias.push(s.name+" → "+ids.get(id).accepted_name);}
   }
   const r=id===null?null:ids.get(id),record_id="KMI:"+s.id;
   // Do not copy an unknown-provenance alias: independently corroborate
   // the precise name and same CoL concept in the openly licensed index.
   const historical_names=[...new Set(s.aliases.filter(a=>typeof a==="string"&&SCIENTIFIC_PACK_NAME.test(a)&&id!==null&&match(a)===id&&a!==s.name))].sort();
   aliasesDropped+=s.aliases.length-historical_names.length;
   // Only a literal entire-field, prefix+number code. No locality prose,
   // population names, coordinates, or inferred expedition prefixes.
   const collection_codes=[...new Set(s.locations.filter(v=>typeof v==="string"&&COLLECTION_CODE.test(v)))].sort();
   locationFieldsOmitted+=s.locations.length-collection_codes.length;
   const species_codes=codesByRecord.get(record_id)||[];codesByRecord.delete(record_id);
   return {record_id,col_id:r?.col_id??null,col_name:r?.accepted_name??null,name:s.name,url:"https://aka.org"+s.path,historical_names,species_codes,collection_codes};
 });
 if(codesByRecord.size)throw Error("Authorized code file contains unknown record IDs.");
 const pack=validateReferencePack({schema_version:2,pack_id:"aka-kmi-local-review",title:"AKA KMI (local review)",version:String(source.revision).replace(/[^A-Za-z0-9._-]/g,"-").slice(0,48),
  updated_at:String(source.generated_at).slice(0,10),col_release:core.release,col_dataset:String(core.dataset),
  attribution:"AKA KMI reviewed fallback lexicon (AKA Species Linker 1.1.0), source SHA-256 "+hash+
   ". Snapshot record IDs, supplied species profile paths and literal standalone codes. Historical aliases independently corroborated by Catalogue of Life "+core.release+" (doi:10.48580/dgzlf, CC BY 4.0)."+
   (codeCredit?" Authorized species-code source: "+codeCredit+".":" No authoritative three-letter-code list supplied; mixed-source code table excluded.")+
   " Local review only; no endorsement or redistribution grant asserted.",
  license:"AKA data: private local review, no public redistribution grant asserted. CoL crosswalk/confirmed aliases: CC BY 4.0.",reference_origin:"https://aka.org",record_count:records.length,records},core);
 const json=JSON.stringify(pack,null,2)+"\n";parseReferencePack(json,core);
 writeFileSync(output,json,{flag:"wx"});
 const mapped=records.filter(r=>r.col_id),counts=new Map();
 for(const r of mapped)counts.set(r.col_id,(counts.get(r.col_id)||0)+1);
 console.log(JSON.stringify({records:records.length,mapped:mapped.length,providerOnly:records.length-mapped.length,
  distinctCoL:counts.size,sharedCoLRecords:mapped.filter(r=>counts.get(r.col_id)>1).length,
  historical:records.reduce((n,r)=>n+r.historical_names.length,0),
  speciesCodes:records.reduce((n,r)=>n+r.species_codes.length,0),collectionCodes:records.reduce((n,r)=>n+r.collection_codes.length,0),
  aliasesOmitted:aliasesDropped,locationFieldsOmitted,linkedViaAlternativeName:linkedViaAlias,sourceSHA256:hash},null,2));
}catch(e){console.error(e.message,e.detail||"");process.exit(1);}
