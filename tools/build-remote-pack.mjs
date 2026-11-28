// Build static JSON files for a separately authorized publisher.
// This tool does not upload anything or contact any service.
import {readFile,mkdir,writeFile,rename,unlink} from "node:fs/promises";
import {resolve,dirname,basename} from "node:path";
import {parseArgs} from "node:util";
import {createHash,randomUUID} from "node:crypto";
import {parseReferencePack} from "../pack-schema.mjs";
import {remoteManifestURL,validateRemoteManifest,remoteUpdateDecision} from "../pack-remote.mjs";
const fail=message=>{throw Error(message);};
async function main(){
  const {values:v}=parseArgs({options:{
    input:{type:"string"},output:{type:"string"},"base-url":{type:"string"},publisher:{type:"string"},"publisher-url":{type:"string"},
    sequence:{type:"string"},manifest:{type:"string"},"confirm-publish-rights":{type:"boolean"},help:{type:"boolean"}
  }});
  if(v.help){
    console.log("node tools/build-remote-pack.mjs --input PACK.json --output DIR --base-url https://HOST/packs/ --publisher NAME --publisher-url https://HOST --sequence 1 [--manifest pack-manifest.json] --confirm-publish-rights");
    return;
  }
  if(!v["confirm-publish-rights"]||!v.input||!v.output||!v["base-url"]||!v.publisher||!v["publisher-url"]||!v.sequence)fail("Required arguments missing. Use --help. Confirm approved redistribution rights first.");
  const source=JSON.parse(await readFile(new URL("../data/fish.json",import.meta.url),"utf8"));
  const bytes=await readFile(resolve(v.input)),pack=parseReferencePack(new TextDecoder("utf-8",{fatal:true}).decode(bytes),source);
  // Fail closed on the known private review pack and explicit restricted
  // license language. This is not a legal review or a grant of rights.
  if(/private\s+local\s+review|no public redistribution|no endorsement or redistribution grant|no redistribution|not for redistribution|confidential|all rights reserved/i.test(pack.license+" "+pack.attribution))
    fail("This pack declares restricted/local-review rights. Use a separately authorized release with updated source attribution and license.");
  const filename=v.manifest??pack.pack_id+"-manifest.json";
  if(basename(filename)!==filename||!/^[-A-Za-z0-9_.]+\.json$/.test(filename))fail("Manifest filename must be a simple JSON filename.");
  const base=new URL(v["base-url"]);if(!base.href.endsWith("/")||base.search||base.hash)fail("Base URL must be an HTTPS directory ending in /.");
  const manifestURL=remoteManifestURL(new URL(filename,base).href);
  const sha256=createHash("sha256").update(bytes).digest("hex"),sequence=Number(v.sequence);
  const payloadName=pack.pack_id+"-"+sequence+"-"+sha256.slice(0,16)+".json";
  const {records,...metadata}=pack;
  const manifest=validateRemoteManifest({manifest_version:1,publisher:{name:v.publisher,url:v["publisher-url"]},
    sequence,pack:metadata,byte_count:bytes.length,sha256,download_url:new URL(payloadName,base).href},manifestURL,{release:source.release,dataset:String(source.dataset)});
  const out=resolve(v.output),target=resolve(out,filename);
  await mkdir(out,{recursive:true});
  let existing;
  try{existing=await readFile(target,"utf8");}catch(e){if(e.code!=="ENOENT")throw e;}
  if(existing){
    const previous=validateRemoteManifest(JSON.parse(existing),manifestURL,{release:source.release,dataset:String(source.dataset)});
    if(previous.pack.pack_id!==pack.pack_id)fail("Existing manifest belongs to a different pack.");
    remoteUpdateDecision({pack_id:pack.pack_id,remote:{manifest_url:manifestURL,manifest:previous}},manifestURL,manifest);
  }
  const payload=resolve(out,payloadName);
  try{await writeFile(payload,bytes,{flag:"wx"});}catch(e){if(e.code!=="EEXIST"||!(await readFile(payload)).equals(bytes))throw e;}
  const temp=target+"."+randomUUID()+".tmp";
  try{await writeFile(temp,JSON.stringify(manifest,null,2)+"\n",{flag:"wx"});await rename(temp,target);}
  finally{await unlink(temp).catch(()=>{});}
  console.log(JSON.stringify({manifest:target,payload,manifest_url:manifestURL,sha256,bytes:bytes.length},null,2));
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
