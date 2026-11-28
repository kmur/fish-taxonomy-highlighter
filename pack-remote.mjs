// Static, data-only reference pack distribution. No remotely executable code.
import {PACK_MAX_BYTES,PACK_MAX_RECORDS,PackError,matchesPackRelease,validatePackURL,validatePackOrigin,validateReferencePack} from "./pack-schema.mjs";
import {getPackStore,loadCorePackRelease,notifyPackChange,notifyRemoteStatus,remoteStamp,REMOTE_CHANGE} from "./reference-packs.mjs";

export const REMOTE_MANIFEST_LIMIT=16*1024;
export const SUGGESTED_MANIFEST="https://data.basinmap.org/packs/aka-kmi-manifest.json";
const DAY=86400000;
export const REMOTE_ALARM="fth-pack-update-daily";
const fail=code=>{throw new PackError(code);};
const clean=(v,max)=>typeof v==="string"&&v.length>0&&v.length<=max&&v===v.trim()&&!/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(v);
const token=(v,re,max)=>clean(v,max)&&re.test(v);
const keys=(o,expected)=>o&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===expected.length&&expected.every(k=>Object.hasOwn(o,k));
const packKeys=["schema_version","pack_id","title","version","updated_at","col_release","col_dataset","record_count","reference_origin","license","attribution"];
const manifestKeys=["manifest_version","publisher","sequence","pack","byte_count","sha256","download_url"];
const date=v=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
export function remoteManifestURL(raw){
  let u;
  try{
    if(!clean(raw,1024))throw Error();
    u=new URL(raw);
    if(validatePackURL(raw,u.origin)!==u.href||!u.pathname.endsWith(".json"))throw Error();
    // Reject noncanonical paths, encoded separators and traversal.
    if(raw!==u.href||!/^\/[A-Za-z0-9._/-]+\.json$/.test(u.pathname)||u.pathname.includes("//"))throw Error();
  }catch{fail("Enter a public HTTPS JSON manifest URL.");}
  return u.href;
}
export const remoteOriginPermission=url=>new URL(remoteManifestURL(url)).origin+"/*";
export function validateRemoteManifest(value,manifestURL,core){
  const url=new URL(remoteManifestURL(manifestURL));
  if(!keys(value,manifestKeys)||value.manifest_version!==1||
    !keys(value.publisher,["name","url"])||!clean(value.publisher.name,120)||
    !Number.isSafeInteger(value.sequence)||value.sequence<1||
    !Number.isSafeInteger(value.byte_count)||value.byte_count<1||value.byte_count>PACK_MAX_BYTES||
    !token(value.sha256,/^[a-f0-9]{64}$/,64)||!keys(value.pack,packKeys))fail("Invalid remote pack manifest.");
  try{
    if(!clean(value.publisher.url,1024))throw Error();
    const pub=new URL(value.publisher.url);
    if(value.publisher.url!==pub.origin&&validatePackURL(value.publisher.url,pub.origin)!==pub.href)throw Error();
    validatePackOrigin(pub.origin);
  }catch{fail("Invalid remote pack manifest.");}
  const p=value.pack;
  if(![1,2].includes(p.schema_version)||!token(p.pack_id,/^[a-z0-9][a-z0-9-]{0,63}$/,64)||
    ["col","gbif","fishbase","inat","iucn","catalogue-of-life"].includes(p.pack_id)||
    !clean(p.title,72)||!token(p.version,/^[A-Za-z0-9][A-Za-z0-9._-]{0,47}$/,48)||!date(p.updated_at)||
    !clean(p.col_release,64)||!token(p.col_dataset,/^[0-9]+$/,24)||
    !Number.isInteger(p.record_count)||p.record_count<1||p.record_count>PACK_MAX_RECORDS||
    !clean(p.license,300)||!clean(p.attribution,900))fail("Invalid remote pack manifest.");
  try{validatePackOrigin(p.reference_origin);}catch{fail("Invalid remote pack manifest.");}
  if(!matchesPackRelease(p,core))fail("Pack does not match this Catalogue of Life release.");
  const payload=new URL(remoteManifestURL(value.download_url)),directory=url.pathname.slice(0,url.pathname.lastIndexOf("/")+1);
  if(payload.origin!==url.origin||payload.href===url.href||!payload.pathname.startsWith(directory))fail("Remote pack URL must stay on the approved source.");
  return {manifest_version:1,publisher:{...value.publisher},sequence:value.sequence,pack:{...p},byte_count:value.byte_count,sha256:value.sha256,download_url:payload.href};
}
async function getBytes(url,limit,{request=globalThis.fetch,timeout=20000,manifest=false}={}){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeout);
  let reader;
  try{
    const response=await request(url,{method:"GET",credentials:"omit",redirect:"error",referrerPolicy:"no-referrer",cache:manifest?"no-cache":"force-cache",signal:controller.signal,headers:{Accept:"application/json"}});
    if(!response.ok||response.redirected||(response.url&&response.url!==url))fail("Remote pack download unavailable.");
    const type=response.headers?.get("content-type")??"";
    if(type&&!/^(application\/json|application\/octet-stream)(?:\s*;|$)/i.test(type))fail("Remote pack response is not JSON.");
    if(!response.body?.getReader)fail("Remote pack download unavailable.");
    reader=response.body.getReader();let length=0;const chunks=[];
    while(true){
      const {done,value}=await reader.read();if(done)break;
      length+=value.byteLength;if(length>limit){void reader.cancel().catch(()=>{});fail("Remote pack exceeds the size limit.");}
      chunks.push(value);
    }
    const data=new Uint8Array(length);let offset=0;for(const chunk of chunks){data.set(chunk,offset);offset+=chunk.byteLength;}
    return data;
  }catch(e){if(e instanceof PackError)throw e;fail("Remote pack download unavailable.");}
  finally{clearTimeout(timer);reader?.releaseLock();}
}
function parseJSON(bytes){
  try{return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));}
  catch{fail("Invalid remote pack JSON.");}
}
export async function fetchRemoteManifest(url,core,options={}){
  url=remoteManifestURL(url);
  const bytes=await getBytes(url,REMOTE_MANIFEST_LIMIT,{...options,manifest:true});
  return validateRemoteManifest(parseJSON(bytes),url,core);
}
export async function downloadRemotePayload(manifest,source,options={}){
  const bytes=await getBytes(manifest.download_url,manifest.byte_count,options);
  if(bytes.byteLength!==manifest.byte_count)fail("Remote pack byte count does not match.");
  const digest=[...new Uint8Array(await crypto.subtle.digest("SHA-256",bytes))].map(b=>b.toString(16).padStart(2,"0")).join("");
  if(digest!==manifest.sha256)fail("Remote pack checksum does not match.");
  const pack=validateReferencePack(parseJSON(bytes),source);
  if(packKeys.some(k=>pack[k]!==manifest.pack[k]))fail("Remote manifest and pack metadata do not match.");
  return pack;
}
// The first review establishes the publisher and exact source. No silent
// source/rights changes; changed identity or license requires a new review.
export function remoteUpdateDecision(meta,manifestURL,manifest,{automatic=false}={}){
  if(!meta?.remote)return "new";
  const old=meta.remote.manifest;
  if(meta.pack_id!==manifest.pack.pack_id)fail("Remote pack ID changed.");
  if(meta.remote.manifest_url!==manifestURL){if(automatic)fail("Remote source changed. Review manually.");return "new";}
  if(manifest.sequence<old.sequence)fail("Remote pack release is older than the installed version.");
  if(manifest.sequence===old.sequence){
    // A sequence is immutable: compare the actual fields, not JSON key order.
    if(old.sha256!==manifest.sha256||old.byte_count!==manifest.byte_count||old.download_url!==manifest.download_url||
      old.publisher.name!==manifest.publisher.name||old.publisher.url!==manifest.publisher.url||packKeys.some(k=>old.pack[k]!==manifest.pack[k]))
      fail("Remote manifest changed without a new release.");
    return "current";
  }
  if(old.pack.version===manifest.pack.version||old.sha256===manifest.sha256)fail("Remote manifest changed without a new release.");
  if(automatic&&(old.publisher.name!==manifest.publisher.name||old.publisher.url!==manifest.publisher.url||
    old.pack.reference_origin!==manifest.pack.reference_origin||old.pack.license!==manifest.pack.license))fail("Remote source or license changed. Review manually.");
  return "update";
}
export const nextRemoteCheck=({now=Date.now(),random=Math.random,retry=false}={})=>now+Math.round((retry?5+random()*2:28+random()*4)*DAY);
export function remoteState(url,manifest,auto,{now=Date.now(),random=Math.random}={}){
  return {manifest_url:remoteManifestURL(url),manifest,auto:Boolean(auto),last_checked_at:now,next_check_at:nextRemoteCheck({now,random}),status:"Remote pack is up to date."};
}
export async function checkRemoteCandidate(url,{store=getPackStore(),release=loadCorePackRelease,loadSource=defaultSource,request=globalThis.fetch,expectedId=null,canAccess=async()=>true}={}){
  url=remoteManifestURL(url);
  if(!await canAccess(url))fail("Download site access is not granted.");
  const core=await release(),manifest=await fetchRemoteManifest(url,core,{request});
  if(expectedId&&manifest.pack.pack_id!==expectedId)fail("Remote pack ID changed.");
  const meta=await store.getMetadata(manifest.pack.pack_id),decision=remoteUpdateDecision(meta,url,manifest);
  if(decision==="current")return {current:true,manifest,meta};
  if(!await canAccess(url))fail("Download site access is not granted.");
  const pack=await downloadRemotePayload(manifest,await loadSource(),{request});
  return {current:false,manifest,pack,meta};
}
async function defaultSource(){
  const response=await fetch(chrome.runtime.getURL("data/fish.json"));
  if(!response.ok)fail("Local taxonomy is unavailable.");
  return response.json();
}
export function dueRemotePacks(entries,now=Date.now()){
  return entries.filter(m=>m.enabled===true&&m.remote?.auto===true&&Number.isFinite(m.remote.next_check_at)&&m.remote.next_check_at<=now);
}
export async function runRemoteChecks({store=getPackStore(),release=loadCorePackRelease,loadSource=defaultSource,
  canAccess=url=>chrome.permissions.contains({origins:[remoteOriginPermission(url)]}),request=globalThis.fetch,
  notify=notifyPackChange,statusNotify=notifyRemoteStatus,now=Date.now(),random=Math.random}={}){
  if(!store.available)return [];
  const results=[];let core,source;
  for(const meta of dueRemotePacks(await store.list(),now)){
    const expected=remoteStamp(meta),url=meta.remote.manifest_url;
    let status,updated=false;
    try{
      // No permission prompt in background. Revocation and disabling are safe.
      if(!await canAccess(url))fail("Download site access is not granted.");
      core??=await release();
      if(!matchesPackRelease(meta,core))fail("Pack does not match this Catalogue of Life release.");
      const manifest=await fetchRemoteManifest(url,core,{request});
      const decision=remoteUpdateDecision(meta,url,manifest,{automatic:true});
      if(decision==="current"){
        status="Remote pack is up to date.";
        await store.setRemoteStatus(meta.pack_id,expected,{last_checked_at:now,next_check_at:nextRemoteCheck({now,random}),status},{requireActive:true});
      }else{
        const latest=await store.getMetadata(meta.pack_id);
        if(remoteStamp(latest)!==expected||!latest?.enabled||!latest.remote?.auto)fail("Installed pack changed. Review the file again.");
        if(!await canAccess(url))fail("Download site access is not granted.");
        source??=await loadSource();
        const pack=await downloadRemotePayload(manifest,source,{request});
        // Recheck permission and atomic local state after the download.
        if(!await canAccess(url))fail("Download site access is not granted.");
        await store.installRemote(pack,{...remoteState(url,manifest,true,{now,random}),status:"Remote pack updated."},expected,{requireActive:true});
        status="Remote pack updated.";updated=true;
        await notify().catch(()=>{});
      }
    }catch(e){
      status=e instanceof PackError?e.code:"Remote pack download unavailable.";
      await store.setRemoteStatus(meta.pack_id,expected,{last_checked_at:now,next_check_at:nextRemoteCheck({now,random,retry:true}),status},{requireActive:true}).catch(()=>{});
    }
    results.push({pack_id:meta.pack_id,updated,status});
    await statusNotify().catch(()=>{});
  }
  return results;
}
// Lazy optional alarm: no timer and no network until a user opts in.
// Daily wakeup merely checks locally stored due dates; requests are staggered.
export function installRemoteScheduler(api=globalThis.chrome,{store=getPackStore(),run=runRemoteChecks,random=Math.random}={}){
  let queue=Promise.resolve(),running=false,attached=null;
  const listener=alarm=>{
    if(alarm?.name!==REMOTE_ALARM||running)return;
    running=true;void (async()=>{
      try{if(await api.permissions.contains({permissions:["alarms"]}))await run();}
      catch(e){console.warn("Pack update check:",e.message);}
      finally{running=false;sync();}
    })();
  };
  async function reconcile(){
    const alarms=api?.alarms;
    if(!alarms||!await api.permissions.contains({permissions:["alarms"]}))return;
    if(attached!==alarms.onAlarm){alarms.onAlarm.addListener(listener);attached=alarms.onAlarm;}
    const active=store.available&&(await store.list()).some(m=>m.enabled&&m.remote?.auto);
    if(active){
      if(!await alarms.get(REMOTE_ALARM))await alarms.create(REMOTE_ALARM,{delayInMinutes:60+Math.floor(random()*300),periodInMinutes:1440});
    }else await alarms.clear(REMOTE_ALARM);
  }
  const sync=()=>{queue=queue.catch(()=>{}).then(reconcile).catch(e=>console.warn("Pack scheduling:",e.message));return queue;};
  // Register synchronously on worker start when optional API is accessible.
  if(api?.alarms?.onAlarm){api.alarms.onAlarm.addListener(listener);attached=api.alarms.onAlarm;}
  api?.runtime?.onInstalled?.addListener(sync);api?.runtime?.onStartup?.addListener(sync);
  api?.permissions?.onAdded?.addListener(sync);api?.permissions?.onRemoved?.addListener(sync);
  api?.storage?.onChanged?.addListener((changes,area)=>{if(area==="local"&&(changes[REMOTE_CHANGE]||changes.referencePackRevision))sync();});
  if(api?.alarms)void sync();
  return {sync};
}
